-- =============================================================================
-- 0004 · Trips, leads, bookings
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Saved trips (signed-in users; guests keep drafts in localStorage)
-- ---------------------------------------------------------------------------
create table public.trips (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title               text not null check (char_length(title) between 1 and 120),
  inputs              jsonb not null check (jsonb_typeof(inputs) = 'object'),  -- zod TripInputs
  plan                jsonb not null check (jsonb_typeof(plan) = 'object'),    -- zod TripPlan v1
  plan_version        smallint not null default 1,
  poi_ids             uuid[] not null default '{}',     -- derived from plan by trigger
  generated_by        text check (generated_by in ('ai', 'greedy', 'manual', 'template')),
  source_template_id  uuid references public.itinerary_templates (id) on delete set null,
  share_id            text unique check (share_id ~ '^[A-Za-z0-9_-]{16}$'),  -- set by trigger
  is_shared           boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  -- guard against runaway payloads (TripPlan for 21 days is far below this)
  constraint trips_plan_size check (pg_column_size(plan) <= 262144),
  constraint trips_inputs_size check (pg_column_size(inputs) <= 16384)
);
create index trips_owner_idx on public.trips (owner_id, updated_at desc);
create index trips_poi_ids_idx on public.trips using gin (poi_ids);

-- Derive poi_ids from plan.days[].items[].poi_id and manage share_id.
-- share_id is a 16-char URL-safe token (~90 random bits from gen_random_uuid),
-- generated when sharing is turned on and cleared when it is turned off so old
-- links stop working.
create or replace function private.trips_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select coalesce(array_agg(distinct (item ->> 'poi_id')::uuid), '{}')
    into new.poi_ids
  from jsonb_array_elements(case when jsonb_typeof(new.plan -> 'days') = 'array'
                                 then new.plan -> 'days' else '[]'::jsonb end) as d(day),
       jsonb_array_elements(case when jsonb_typeof(d.day -> 'items') = 'array'
                                 then d.day -> 'items' else '[]'::jsonb end) as i(item)
  where item ->> 'poi_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

  if new.is_shared and new.share_id is null then
    new.share_id := substr(translate(encode(uuid_send(gen_random_uuid()), 'base64'), '+/=', '-_'), 1, 16);
  elsif not new.is_shared then
    new.share_id := null;
  end if;
  return new;
end;
$$;
create trigger trips_before_write before insert or update on public.trips
  for each row execute function private.trips_before_write();
create trigger trips_updated_at before update on public.trips
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Leads (PII; admin-only through RLS; inserted by a server action after
-- Turnstile + rate limiting, using the service role)
-- ---------------------------------------------------------------------------
create table public.leads (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references auth.users (id) on delete set null,
  name             text not null check (char_length(name) between 1 and 100),
  email            extensions.citext not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone            text check (char_length(phone) <= 30),
  whatsapp_opt_in  boolean not null default false,
  travel_start     date,
  travel_month     date check (travel_month is null or extract(day from travel_month) = 1),
  days             smallint check (days between 1 and 60),
  adults           smallint not null default 2 check (adults between 1 and 30),
  children         smallint not null default 0 check (children between 0 and 30),
  traveller_type   public.traveller_type,
  budget_level     public.budget_level,
  budget_inr       integer check (budget_inr >= 0),
  message          text check (char_length(message) <= 2000),
  trip_id          uuid references public.trips (id) on delete set null,
  trip_snapshot    jsonb,                 -- frozen copy of the itinerary at quote time
  source           public.lead_source not null,
  source_path      text check (char_length(source_path) <= 500),
  utm              jsonb,
  status           public.lead_status not null default 'new',
  assigned_to      uuid references auth.users (id) on delete set null,
  consent_version  text not null check (char_length(consent_version) between 1 and 40),
  consent_at       timestamptz not null default now(),
  ip_hash          text,
  anonymised_at    timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index leads_status_idx on public.leads (status, created_at desc);
create index leads_email_idx on public.leads (email);
create index leads_user_idx on public.leads (user_id);
create trigger leads_updated_at before update on public.leads
  for each row execute function private.set_updated_at();

create table public.lead_activities (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references public.leads (id) on delete cascade,
  actor_id     uuid references auth.users (id) on delete set null,
  kind         text not null check (kind in ('status_change', 'note', 'email', 'whatsapp', 'call')),
  from_status  public.lead_status,
  to_status    public.lead_status,
  note         text check (char_length(note) <= 4000),
  created_at   timestamptz not null default now()
);
create index lead_activities_lead_idx on public.lead_activities (lead_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Bookings (stub for the future provider layer)
-- ---------------------------------------------------------------------------
create table public.bookings (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid references auth.users (id) on delete set null,
  lead_id       uuid references public.leads (id) on delete set null,
  provider      text not null check (char_length(provider) between 2 and 40),
  provider_ref  text check (char_length(provider_ref) <= 120),
  status        text not null check (status in ('pending', 'confirmed', 'cancelled', 'completed')),
  service_date  date,
  amount_inr    integer check (amount_inr >= 0),
  currency      char(3) not null default 'INR',
  payload       jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index bookings_user_idx on public.bookings (user_id);
create index bookings_lead_idx on public.bookings (lead_id);
create trigger bookings_updated_at before update on public.bookings
  for each row execute function private.set_updated_at();
