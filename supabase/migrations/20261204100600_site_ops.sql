-- =============================================================================
-- 0007 · Site operations: settings, redirects, partners, audit, email log
-- =============================================================================

-- Non-secret runtime settings (env vars give defaults; rows here override).
-- Secrets are never stored here.
create table public.site_settings (
  key         text primary key check (key ~ '^[a-z][a-z0-9_]{1,63}$'),
  value       jsonb not null,
  is_public   boolean not null default false,
  updated_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now()
);
create trigger site_settings_updated_at before update on public.site_settings
  for each row execute function private.set_updated_at();

-- 301s. match_prefix = true makes one row cover every descendant path too,
-- e.g. /andaman/havelock -> /andaman/swaraj-dweep also redirects
-- /andaman/havelock/radhanagar-beach. Chains are collapsed by the slug trigger.
create table public.redirects (
  id            uuid primary key default gen_random_uuid(),
  from_path     text not null unique check (from_path ~ '^/[^?#]*$' and char_length(from_path) <= 500),
  to_path       text not null check (to_path ~ '^/' and char_length(to_path) <= 500),
  status_code   smallint not null default 301 check (status_code in (301, 302, 308)),
  match_prefix  boolean not null default false,
  auto_created  boolean not null default false,  -- true = created by the slug-change trigger
  hits          integer not null default 0,
  last_hit_at   timestamptz,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  constraint redirects_not_self check (from_path <> to_path)
);
create index redirects_to_path_idx on public.redirects (to_path);

-- Trust badges: licences, associations, partners, awards (details TODO-VERIFY).
create table public.partners (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('licence', 'association', 'partner', 'award')),
  name             text not null check (char_length(name) between 2 and 120),
  registration_no  text check (char_length(registration_no) <= 80),
  logo_media_id    uuid references public.media (id) on delete set null,
  url              text,
  position         smallint not null default 0,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create trigger partners_updated_at before update on public.partners
  for each row execute function private.set_updated_at();

-- Append-only audit trail (UPDATE/DELETE blocked by trigger below).
create table public.audit_log (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  actor_id     uuid,                    -- no FK: the trail must survive account deletion
  action       text not null,
  entity_type  text not null,
  entity_id    text,
  diff         jsonb
);
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id, created_at desc);

create or replace function private.block_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = 'insufficient_privilege';
end;
$$;
create trigger audit_log_block_mutations before update or delete on public.audit_log
  for each row execute function private.block_audit_mutation();
create trigger audit_log_block_truncate before truncate on public.audit_log
  for each statement execute function private.block_audit_mutation();

-- Outbound email log (recipient stored hashed only).
create table public.email_log (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  template      text not null,
  to_hash       text not null,
  related_type  text,
  related_id    uuid,
  provider_id   text,
  status        text not null,
  error         text
);
create index email_log_created_idx on public.email_log (created_at desc);
