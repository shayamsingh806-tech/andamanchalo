-- =============================================================================
-- Phase 7: privacy retention (the daily maintenance job)
--
-- public.run_privacy_maintenance() applies the retention periods stated in
-- the privacy policy (/privacy-policy, "How long do we keep it?"):
--   * hashed IP addresses and browser types: 90 days
--     (reviews, stories, content reports, leads, AI request log);
--   * rate-limit counters: 1 day;
--   * search records: 13 months;
--   * enquiries (leads): anonymised N months after they arrive, where N is
--     site_settings.privacy.lead_retention_months (null = keep).
-- It is called by /api/jobs/maintenance (Vercel Cron) with the service role
-- and returns how many rows each step changed. Safe to run repeatedly.
--
-- Purging a hash is not an edit: the updated_at and story re-embedding
-- triggers are narrowed so it doesn't bump "last updated" dates (sitemaps)
-- or queue pointless embedding jobs.
-- =============================================================================

-- Only real changes bump updated_at on reviews, stories and leads.
drop trigger reviews_updated_at on public.reviews;
create trigger reviews_updated_at before update on public.reviews
  for each row
  when ((to_jsonb(old) - '{ip_hash,ua_hash}'::text[]) is distinct from (to_jsonb(new) - '{ip_hash,ua_hash}'::text[]))
  execute function private.set_updated_at();

drop trigger stories_updated_at on public.stories;
create trigger stories_updated_at before update on public.stories
  for each row
  when ((to_jsonb(old) - '{ip_hash,ua_hash}'::text[]) is distinct from (to_jsonb(new) - '{ip_hash,ua_hash}'::text[]))
  execute function private.set_updated_at();

drop trigger leads_updated_at on public.leads;
create trigger leads_updated_at before update on public.leads
  for each row
  when ((to_jsonb(old) - '{ip_hash}'::text[]) is distinct from (to_jsonb(new) - '{ip_hash}'::text[]))
  execute function private.set_updated_at();

-- A story is re-embedded only when something other than its hashes changes.
drop trigger stories_enqueue_embedding on public.stories;
create trigger stories_enqueue_embedding after insert or delete on public.stories
  for each row execute function private.content_enqueue_embedding('story');
create trigger stories_enqueue_embedding_update after update on public.stories
  for each row
  when ((to_jsonb(old) - '{ip_hash,ua_hash,updated_at}'::text[]) is distinct from (to_jsonb(new) - '{ip_hash,ua_hash,updated_at}'::text[]))
  execute function private.content_enqueue_embedding('story');

create or replace function public.run_privacy_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash_cutoff constant timestamptz := now() - interval '90 days';
  v_months integer;
  v_report jsonb := '{}'::jsonb;
  v_count integer;
begin
  update public.reviews set ip_hash = null, ua_hash = null
   where created_at < v_hash_cutoff and (ip_hash is not null or ua_hash is not null);
  get diagnostics v_count = row_count;
  v_report := v_report || jsonb_build_object('review_hashes', v_count);

  update public.stories set ip_hash = null, ua_hash = null
   where created_at < v_hash_cutoff and (ip_hash is not null or ua_hash is not null);
  get diagnostics v_count = row_count;
  v_report := v_report || jsonb_build_object('story_hashes', v_count);

  update public.content_reports set ip_hash = null
   where created_at < v_hash_cutoff and ip_hash is not null;
  get diagnostics v_count = row_count;
  v_report := v_report || jsonb_build_object('report_hashes', v_count);

  update public.leads set ip_hash = null
   where created_at < v_hash_cutoff and ip_hash is not null;
  get diagnostics v_count = row_count;
  v_report := v_report || jsonb_build_object('lead_hashes', v_count);

  update public.ai_requests set ip_hash = null
   where created_at < v_hash_cutoff and ip_hash is not null;
  get diagnostics v_count = row_count;
  v_report := v_report || jsonb_build_object('ai_request_hashes', v_count);

  delete from public.rate_limits where window_start < now() - interval '1 day';
  get diagnostics v_count = row_count;
  v_report := v_report || jsonb_build_object('rate_limits_deleted', v_count);

  delete from public.search_logs where created_at < now() - interval '13 months';
  get diagnostics v_count = row_count;
  v_report := v_report || jsonb_build_object('search_logs_deleted', v_count);

  -- Enquiries: keep what the business needs to count (dates, group size,
  -- budget, source, status, the trip plan) and drop who sent them.
  select case
           when jsonb_typeof(value -> 'lead_retention_months') = 'number'
            and (value ->> 'lead_retention_months')::numeric between 1 and 120
           then (value ->> 'lead_retention_months')::integer
         end
    into v_months
    from public.site_settings where key = 'privacy';
  if v_months is not null then
    update public.leads
       set name = 'Anonymised',
           email = 'anonymised-' || left(id::text, 8) || '@example.invalid',
           phone = null,
           whatsapp_opt_in = false,
           message = null,
           user_id = null,
           ip_hash = null,
           anonymised_at = now()
     where anonymised_at is null
       and created_at < now() - make_interval(months => v_months);
    get diagnostics v_count = row_count;
    v_report := v_report || jsonb_build_object('leads_anonymised', v_count, 'lead_retention_months', v_months);
  else
    v_report := v_report || jsonb_build_object('leads_anonymised', 0, 'lead_retention_months', null);
  end if;

  return v_report;
end;
$$;

comment on function public.run_privacy_maintenance() is
  'Daily retention job (privacy policy): purges 90-day-old IP/UA hashes, 1-day-old rate limits, 13-month-old search logs, and anonymises leads after site_settings.privacy.lead_retention_months. Service role only.';

revoke execute on function public.run_privacy_maintenance() from public, anon, authenticated;
grant execute on function public.run_privacy_maintenance() to service_role;
