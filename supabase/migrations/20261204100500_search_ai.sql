-- =============================================================================
-- 0006 · Search index, embeddings queue, AI logs, rate limits
-- =============================================================================
-- Only published content is ever written to search_documents / search_chunks
-- (by the service-role indexer), so both tables are world-readable.

create table public.search_documents (
  id                uuid primary key default gen_random_uuid(),
  entity_type       public.search_entity not null,
  entity_id         uuid not null,
  url               text not null check (url ~ '^/'),
  title             text not null,
  summary           text,
  body_text         text,
  destination_id    uuid references public.destinations (id) on delete cascade,  -- filter: place
  region_id         uuid references public.destinations (id) on delete cascade,  -- filter: region
  category          text,
  months            smallint[] not null default '{}',
  traveller_types   public.traveller_type[] not null default '{}',
  budget_min_inr    integer,
  budget_max_inr    integer,
  duration_days     smallint,
  duration_minutes  integer,
  tags              text[] not null default '{}',
  lat               double precision check (lat between -90 and 90),
  lng               double precision check (lng between -180 and 180),
  rating_avg        numeric(3, 2),
  image_path        text,
  tsv               tsvector generated always as (
                      setweight(to_tsvector('public.app_en'::regconfig, coalesce(title, '')), 'A') ||
                      setweight(to_tsvector('public.app_en'::regconfig,
                                coalesce(summary, '') || ' ' || private.text_array_join(tags, ' ')), 'B') ||
                      setweight(to_tsvector('public.app_en'::regconfig, coalesce(body_text, '')), 'C')
                    ) stored,
  content_hash      text not null,       -- skip re-embedding unchanged content
  indexed_at        timestamptz not null default now(),
  unique (entity_type, entity_id)
);
create index search_documents_tsv_idx on public.search_documents using gin (tsv);
create index search_documents_title_trgm_idx on public.search_documents using gin (title extensions.gin_trgm_ops);
create index search_documents_entity_type_idx on public.search_documents (entity_type);
create index search_documents_destination_idx on public.search_documents (destination_id);
create index search_documents_region_idx on public.search_documents (region_id);
create index search_documents_months_idx on public.search_documents using gin (months);
create index search_documents_traveller_types_idx on public.search_documents using gin (traveller_types);
create index search_documents_tags_idx on public.search_documents using gin (tags);

create table public.search_chunks (
  id               uuid primary key default gen_random_uuid(),
  document_id      uuid not null references public.search_documents (id) on delete cascade,
  chunk_index      smallint not null check (chunk_index >= 0),
  content          text not null,
  embedding        extensions.vector(1024) not null,
  embedding_model  text not null,
  unique (document_id, chunk_index)
);
create index search_chunks_embedding_idx on public.search_chunks
  using hnsw (embedding extensions.vector_cosine_ops) with (m = 16, ef_construction = 64);

-- Queue fed by triggers on content tables (0009); drained by /api/jobs/embed.
create table public.embedding_jobs (
  id           bigint generated always as identity primary key,
  entity_type  public.search_entity not null,
  entity_id    uuid not null,
  action       text not null check (action in ('upsert', 'delete')),
  status       public.job_status not null default 'pending',
  attempts     smallint not null default 0,
  last_error   text,
  run_after    timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index embedding_jobs_pending_key on public.embedding_jobs (entity_type, entity_id) where status = 'pending';
create index embedding_jobs_claim_idx on public.embedding_jobs (status, run_after);
create trigger embedding_jobs_updated_at before update on public.embedding_jobs
  for each row execute function private.set_updated_at();

-- 7-day AI answer cache
create table public.search_cache (
  query_hash        text primary key,   -- sha256(normalized query + filters + prompt/model version)
  normalized_query  text not null,
  parsed_filters    jsonb,
  result_refs       jsonb not null,
  answer            jsonb,              -- {text, citations:[{n, url, title}]}
  model             text,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null
);
create index search_cache_expires_idx on public.search_cache (expires_at);

-- Anonymised search log: no user_id, no raw IP.
create table public.search_logs (
  id                   bigint generated always as identity primary key,
  created_at           timestamptz not null default now(),
  normalized_query     text not null check (char_length(normalized_query) <= 300),  -- PII scrubbed first
  parsed_filters       jsonb,
  result_count         integer not null check (result_count >= 0),
  zero_results         boolean generated always as (result_count = 0) stored,
  ai_status            text not null check (ai_status in ('ok', 'cached', 'timeout', 'error', 'rate_limited', 'disabled')),
  latency_ms           integer,
  session_hash         text,            -- daily-salted: cannot be linked across days
  clicked_entity_type  public.search_entity,
  clicked_entity_id    uuid
);
create index search_logs_created_idx on public.search_logs (created_at desc);
create index search_logs_zero_idx on public.search_logs (normalized_query, created_at) where zero_results;

-- Cost and reliability log for every model call.
create table public.ai_requests (
  id                 bigint generated always as identity primary key,
  created_at         timestamptz not null default now(),
  feature            public.ai_feature not null,
  provider           text not null,
  model              text not null,
  input_tokens       integer,
  output_tokens      integer,
  cache_read_tokens  integer,
  latency_ms         integer,
  status             text not null,
  error_code         text,
  stop_reason        text,
  user_id            uuid references auth.users (id) on delete set null,
  ip_hash            text
);
create index ai_requests_created_idx on public.ai_requests (created_at desc);
create index ai_requests_feature_idx on public.ai_requests (feature, created_at);

-- Postgres fallback rate limiter (used when Upstash is not configured).
create table public.rate_limits (
  key           text not null check (char_length(key) <= 200),
  window_start  timestamptz not null,
  count         integer not null default 0,
  primary key (key, window_start)
);
