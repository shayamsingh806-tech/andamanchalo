-- =============================================================================
-- 0002 · Identity: profiles, private profile data, roles, badges
-- =============================================================================
-- Roles live in their own table, NOT on profiles: users may update their own
-- profile, so a role column there would let them promote themselves.

create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  username         extensions.citext not null unique
                     check (username::text ~ '^[a-z0-9_]{3,30}$'),
  display_name     text not null check (char_length(display_name) between 1 and 60),
  avatar_media_id  uuid,               -- FK added in 0003 (media table)
  bio              text check (char_length(bio) <= 500),
  home_city        text check (char_length(home_city) <= 80),
  country_code     char(2) check (country_code ~ '^[A-Z]{2}$'),
  trust_level      smallint not null default 0 check (trust_level between 0 and 10),
  is_banned        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on table public.profiles is 'Public traveller profile. Everything here may be shown publicly.';

create table public.profile_private (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  phone            text check (char_length(phone) <= 30),
  marketing_opt_in boolean not null default false,
  consent_version  text,
  consent_at       timestamptz,
  updated_at       timestamptz not null default now()
);
comment on table public.profile_private is 'Never public: only the owner and admins can read it.';

create table public.user_roles (
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       public.app_role not null,
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.user_badges (
  user_id    uuid not null references auth.users (id) on delete cascade,
  badge      text not null check (badge in ('top_contributor', 'verified_traveller', 'local_expert', 'early_member')),
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge)
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger profile_private_updated_at before update on public.profile_private
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Role check used by RLS policies. Admin passes every check.
-- SECURITY DEFINER so it can read user_roles regardless of the caller's RLS.
-- ---------------------------------------------------------------------------
create or replace function private.has_any_role(roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and (ur.role = 'admin' or ur.role = any (roles))
  );
$$;
revoke all on function private.has_any_role(public.app_role[]) from public;
grant execute on function private.has_any_role(public.app_role[]) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- New auth user -> profile + private row + base role.
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base_name text;
  shown_name text;
begin
  base_name := lower(regexp_replace(coalesce(split_part(new.email, '@', 1), ''), '[^a-zA-Z0-9_]', '', 'g'));
  if char_length(base_name) < 3 then
    base_name := 'traveller';
  end if;
  base_name := left(base_name, 20);

  shown_name := left(coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    initcap(base_name)
  ), 60);

  insert into public.profiles (id, username, display_name)
  values (new.id, base_name || '_' || substr(replace(new.id::text, '-', ''), 1, 8), shown_name);

  insert into public.profile_private (user_id) values (new.id);
  insert into public.user_roles (user_id, role) values (new.id, 'user');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
