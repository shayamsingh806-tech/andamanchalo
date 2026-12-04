-- =============================================================================
-- 0013 · Phase 3: hybrid search
-- =============================================================================
-- search_documents rows are built in TypeScript (lib/search/document.ts) from
-- the same verified text the pages show, and written by the service-role
-- worker (/api/jobs/search-index). This migration adds:
--   * place_ids/kind on search_documents (filters and result labels);
--   * search_candidates(): keyword, fuzzy-title and vector candidate lists with
--     their ranks, filtered in SQL and fused in TypeScript (lib/search/rrf.ts);
--   * search_suggest(): instant autocomplete from titles and alternate names;
--   * popular_searches(): anonymised top queries (service role only);
--   * worker helpers: finish_embedding_job(), documents_missing_embeddings(),
--     replace_search_chunks(), and stuck-job recovery in claim_embedding_jobs();
--   * re-indexing when a page's blocks, FAQs, tags, places or days change.

-- ---------------------------------------------------------------------------
-- Extra columns
-- ---------------------------------------------------------------------------
alter table public.search_documents
  add column kind      text,                          -- 'place', 'attraction', 'activity', guide category...
  add column place_ids uuid[] not null default '{}';  -- every place the page covers (place filter)
create index search_documents_place_ids_idx on public.search_documents using gin (place_ids);

-- ---------------------------------------------------------------------------
-- Candidate retrieval
-- ---------------------------------------------------------------------------
-- Returns every document that appears in at least one ranked list, with its
-- 1-based rank in each list (null = not in that list):
--   keyword_rank  full-text match. The query's words are OR-ed, so a long
--                 natural-language query still finds pages that contain only
--                 some of them; ts_rank rewards pages that contain more.
--   fuzzy_rank    trigram similarity to the title, for short, misspelt
--                 queries ("havlock").
--   vector_rank   nearest chunks by cosine distance (only when an embedding
--                 is passed; capped by p_max_distance so nonsense queries
--                 don't return "nearest" but unrelated pages).
-- Filters follow "empty means any": a page with no months, traveller types,
-- budget or length is not excluded by those filters. The category filter only
-- applies to attractions and activities, the place filter to every type.
create or replace function public.search_candidates(
  p_query          text,
  p_embedding      extensions.vector(1024) default null,
  p_types          public.search_entity[] default null,
  p_place_ids      uuid[] default null,
  p_category       text default null,
  p_month          smallint default null,
  p_budget_max_inr integer default null,
  p_days           smallint default null,
  p_traveller      public.traveller_type default null,
  p_max_distance   double precision default 0.6
)
returns table (
  id                uuid,
  entity_type       public.search_entity,
  entity_id         uuid,
  url               text,
  title             text,
  summary           text,
  kind              text,
  category          text,
  destination_id    uuid,
  place_ids         uuid[],
  months            smallint[],
  traveller_types   public.traveller_type[],
  budget_min_inr    integer,
  budget_max_inr    integer,
  duration_days     smallint,
  duration_minutes  integer,
  image_path        text,
  rating_avg        numeric,
  keyword_rank      integer,
  fuzzy_rank        integer,
  vector_rank       integer
)
language sql
stable
set search_path = ''
as $$
  with params as (
    select left(btrim(coalesce(p_query, '')), 200) as q
  ),
  terms as (
    -- plainto_tsquery gives 'a' & 'b'; swap to OR. Its text form quotes every
    -- lexeme, so the replace can't touch a lexeme. Empty (all stop words) -> null.
    select nullif(replace(plainto_tsquery('public.app_en'::regconfig, params.q)::text, ' & ', ' | '), '')::tsquery as tsq
      from params
  ),
  filtered as (
    select d.*
      from public.search_documents d
     where (p_types is null or d.entity_type = any (p_types))
       and (p_place_ids is null or d.place_ids && p_place_ids)
       and (p_category is null or d.entity_type <> 'poi' or d.category = p_category)
       and (p_month is null or cardinality(d.months) = 0 or p_month = any (d.months))
       and (p_budget_max_inr is null or d.budget_min_inr is null or d.budget_min_inr <= p_budget_max_inr)
       and (p_days is null or d.duration_days is null or d.duration_days <= p_days)
       and (p_traveller is null or cardinality(d.traveller_types) = 0 or p_traveller = any (d.traveller_types))
  ),
  keyword as (
    select f.id, row_number() over (order by ts_rank(f.tsv, t.tsq, 1) desc, f.id) as r
      from filtered f, terms t
     where t.tsq is not null and f.tsv @@ t.tsq
     order by r
     limit 60
  ),
  fuzzy as (
    select f.id, row_number() over (order by extensions.word_similarity(p.q, f.title) desc, f.id) as r
      from filtered f, params p
     where char_length(p.q) between 3 and 60
       and extensions.word_similarity(p.q, f.title) >= 0.45
     order by r
     limit 20
  ),
  nearest as (
    select c.document_id, c.embedding operator(extensions.<=>) p_embedding as dist
      from public.search_chunks c
     where p_embedding is not null
     order by c.embedding operator(extensions.<=>) p_embedding
     limit 200
  ),
  semantic as (
    select f.id, row_number() over (order by min(n.dist), f.id) as r
      from nearest n
      join filtered f on f.id = n.document_id
     where n.dist <= p_max_distance
     group by f.id
     order by r
     limit 60
  ),
  ranked as (
    select u.id, min(u.kr) as kr, min(u.fr) as fr, min(u.vr) as vr
      from (
        select keyword.id, keyword.r as kr, null::bigint as fr, null::bigint as vr from keyword
        union all
        select fuzzy.id, null, fuzzy.r, null from fuzzy
        union all
        select semantic.id, null, null, semantic.r from semantic
      ) u
     group by u.id
  )
  select d.id, d.entity_type, d.entity_id, d.url, d.title, d.summary, d.kind, d.category,
         d.destination_id, d.place_ids, d.months, d.traveller_types, d.budget_min_inr, d.budget_max_inr,
         d.duration_days, d.duration_minutes, d.image_path, d.rating_avg,
         r.kr::integer, r.fr::integer, r.vr::integer
    from ranked r
    join public.search_documents d on d.id = r.id;
$$;

-- ---------------------------------------------------------------------------
-- Autocomplete (no AI): title prefix, word start, alternate name, or a close
-- trigram match for typos. Titles that start with the query come first.
-- ---------------------------------------------------------------------------
create or replace function public.search_suggest(p_query text, p_limit integer default 8)
returns table (title text, url text, entity_type public.search_entity, kind text)
language sql
stable
set search_path = ''
as $$
  with q as (
    select lower(btrim(left(coalesce(p_query, ''), 60))) as q
  ),
  pattern as (
    -- Escape LIKE wildcards so "100%" or "a_b" match literally.
    select q.q, replace(replace(replace(q.q, '\', '\\'), '%', '\%'), '_', '\_') as esc from q
  )
  select d.title, d.url, d.entity_type, d.kind
    from public.search_documents d, pattern p
   where char_length(p.q) >= 2
     and (lower(d.title) like p.esc || '%'
          or lower(d.title) like '% ' || p.esc || '%'
          or exists (select 1 from unnest(d.tags) t where lower(t) like p.esc || '%'
                                                      or lower(t) like '% ' || p.esc || '%')
          or extensions.word_similarity(p.q, d.title) >= 0.5)
   order by (lower(d.title) like p.esc || '%') desc,
            extensions.word_similarity(p.q, d.title) desc,
            d.title
   limit least(greatest(coalesce(p_limit, 8), 1), 10);
$$;

-- ---------------------------------------------------------------------------
-- Popular searches: queries that found something, typed in at least
-- p_min_sessions different (daily-salted) sessions, never below 3, so a
-- one-off query can't be read back by anyone. Placeholders left by the PII
-- scrubber ([email], [phone], ...) are excluded. Service role only.
-- ---------------------------------------------------------------------------
create or replace function public.popular_searches(p_days integer default 30, p_limit integer default 8,
                                                   p_min_sessions integer default 3)
returns table (query text, searches bigint)
language sql
stable
set search_path = ''
as $$
  select l.normalized_query, count(*)
    from public.search_logs l
   where l.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90))
     and l.result_count > 0
     and char_length(l.normalized_query) between 3 and 80
     and l.normalized_query !~ '\[(email|phone|link|number)\]'
   group by l.normalized_query
  having count(distinct l.session_hash) >= greatest(coalesce(p_min_sessions, 3), 3)
   order by count(*) desc, l.normalized_query
   limit least(greatest(coalesce(p_limit, 8), 1), 20);
$$;

-- ---------------------------------------------------------------------------
-- Worker helpers (service role only)
-- ---------------------------------------------------------------------------

-- Same as before, plus: a job left in 'processing' for 15 minutes (worker
-- crashed or timed out) is claimed again.
create or replace function public.claim_embedding_jobs(p_batch integer default 20)
returns setof public.embedding_jobs
language sql
security definer
set search_path = ''
as $$
  update public.embedding_jobs j
     set status = 'processing', attempts = j.attempts + 1
   where j.id in (select id from public.embedding_jobs
                  where (status = 'pending' and run_after <= now())
                     or (status = 'processing' and updated_at < now() - interval '15 minutes')
                  order by run_after, id
                  limit least(greatest(p_batch, 1), 100)
                  for update skip locked)
  returning j.*;
$$;

-- Done, or retry with exponential backoff (2, 4, 8, 16 min), failed after 5
-- attempts. If a newer job for the same page is already queued, that one
-- redoes the work and this one is closed.
create or replace function public.finish_embedding_job(p_id bigint, p_error text default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_job public.embedding_jobs;
begin
  select * into v_job from public.embedding_jobs where id = p_id for update;
  if not found or v_job.status <> 'processing' then
    return;
  end if;
  if p_error is null then
    update public.embedding_jobs set status = 'done', last_error = null where id = p_id;
    return;
  end if;
  if v_job.attempts >= 5 then
    update public.embedding_jobs set status = 'failed', last_error = left(p_error, 1000) where id = p_id;
    return;
  end if;
  begin
    update public.embedding_jobs
       set status = 'pending', last_error = left(p_error, 1000),
           run_after = now() + make_interval(mins => power(2, v_job.attempts)::integer)
     where id = p_id;
  exception when unique_violation then
    update public.embedding_jobs set status = 'done', last_error = left(p_error, 1000) where id = p_id;
  end;
end;
$$;

-- Documents with no chunks for the current embedding model: new or changed
-- pages, or every page after switching models.
create or replace function public.documents_missing_embeddings(p_model text, p_limit integer default 20)
returns table (id uuid, title text, body_text text, content_hash text)
language sql
stable
set search_path = ''
as $$
  select d.id, d.title, d.body_text, d.content_hash
    from public.search_documents d
   where not exists (select 1 from public.search_chunks c
                      where c.document_id = d.id and c.embedding_model = p_model)
   order by d.indexed_at, d.id
   limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

-- Swap a document's chunks in one transaction. Skipped (returns 0) when the
-- document changed after the worker read it; the next run embeds the new text.
-- p_chunks: [{"index": 0, "content": "...", "embedding": [..1024 floats..]}, ...]
create or replace function public.replace_search_chunks(p_document_id uuid, p_content_hash text,
                                                        p_model text, p_chunks jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.search_documents
                  where id = p_document_id and content_hash = p_content_hash) then
    return 0;
  end if;
  delete from public.search_chunks where document_id = p_document_id;
  insert into public.search_chunks (document_id, chunk_index, content, embedding, embedding_model)
  select p_document_id, (c ->> 'index')::smallint, c ->> 'content',
         (c ->> 'embedding')::extensions.vector, p_model
    from jsonb_array_elements(p_chunks) c;
  return jsonb_array_length(p_chunks);
end;
$$;

-- ---------------------------------------------------------------------------
-- Re-index a published page when its child rows change. TG_ARGV lists the
-- owner columns to look at (the first one set wins).
-- ---------------------------------------------------------------------------
create or replace function private.child_enqueue_embedding()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb[] := '{}';
  v_row jsonb;
  v_col text;
  v_id uuid;
  v_type public.search_entity;
  v_published boolean;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_rows := v_rows || to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_rows := v_rows || to_jsonb(new); end if;
  foreach v_row in array v_rows loop
    foreach v_col in array tg_argv loop
      v_id := (v_row ->> v_col)::uuid;
      continue when v_id is null;
      v_type := case v_col
                  when 'destination_id' then 'destination'
                  when 'poi_id' then 'poi'
                  when 'guide_id' then 'guide'
                  else 'itinerary_template'
                end;
      -- Parent gone (cascade delete) or not public: its own trigger handles it.
      execute format('select status = ''published'' from public.%I where id = $1',
                     case v_type when 'destination' then 'destinations' when 'poi' then 'pois'
                                 when 'guide' then 'guides' else 'itinerary_templates' end)
         into v_published using v_id;
      if v_published then
        perform private.enqueue_embedding(v_type, v_id, 'upsert');
      end if;
      exit;
    end loop;
  end loop;
  return null;
end;
$$;

create trigger content_blocks_enqueue_embedding after insert or update or delete on public.content_blocks
  for each row execute function private.child_enqueue_embedding('destination_id', 'poi_id', 'guide_id', 'itinerary_template_id');
create trigger faqs_enqueue_embedding after insert or update or delete on public.faqs
  for each row execute function private.child_enqueue_embedding('destination_id', 'poi_id', 'guide_id', 'itinerary_template_id');
create trigger destination_tags_enqueue_embedding after insert or update or delete on public.destination_tags
  for each row execute function private.child_enqueue_embedding('destination_id');
create trigger poi_tags_enqueue_embedding after insert or update or delete on public.poi_tags
  for each row execute function private.child_enqueue_embedding('poi_id');
create trigger guide_tags_enqueue_embedding after insert or update or delete on public.guide_tags
  for each row execute function private.child_enqueue_embedding('guide_id');
create trigger guide_destinations_enqueue_embedding after insert or update or delete on public.guide_destinations
  for each row execute function private.child_enqueue_embedding('guide_id');
create trigger itinerary_template_tags_enqueue_embedding after insert or update or delete on public.itinerary_template_tags
  for each row execute function private.child_enqueue_embedding('itinerary_template_id');
create trigger itinerary_template_items_enqueue_embedding after insert or update or delete on public.itinerary_template_items
  for each row execute function private.child_enqueue_embedding('template_id');

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function public.search_candidates(text, extensions.vector, public.search_entity[], uuid[], text,
  smallint, integer, smallint, public.traveller_type, double precision) from public;
revoke execute on function public.search_suggest(text, integer) from public;
revoke execute on function public.popular_searches(integer, integer, integer) from public, anon, authenticated;
revoke execute on function public.finish_embedding_job(bigint, text) from public, anon, authenticated;
revoke execute on function public.documents_missing_embeddings(text, integer) from public, anon, authenticated;
revoke execute on function public.replace_search_chunks(uuid, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.claim_embedding_jobs(integer) from public, anon, authenticated;

grant execute on function public.search_candidates(text, extensions.vector, public.search_entity[], uuid[], text,
  smallint, integer, smallint, public.traveller_type, double precision) to anon, authenticated, service_role;
grant execute on function public.search_suggest(text, integer) to anon, authenticated, service_role;
grant execute on function public.popular_searches(integer, integer, integer) to service_role;
grant execute on function public.finish_embedding_job(bigint, text) to service_role;
grant execute on function public.documents_missing_embeddings(text, integer) to service_role;
grant execute on function public.replace_search_chunks(uuid, text, text, jsonb) to service_role;
grant execute on function public.claim_embedding_jobs(integer) to service_role;
