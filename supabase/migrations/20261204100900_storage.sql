-- =============================================================================
-- 0010 · Storage buckets and policies
-- =============================================================================
--   media-public  public   editors upload editorial images (no SVG: XSS risk)
--   ugc-pending   private  signed-in users upload into "<their uid>/..." only;
--                          moderators read through signed URLs
--   ugc-public    public   service role only: approved photos, re-encoded with
--                          EXIF/GPS stripped (server pipeline)
-- Public buckets serve files by URL without RLS; the policies below govern
-- the Storage API (upload, list, delete, signed URLs).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('media-public', 'media-public', true, 10485760,
   array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('ugc-pending', 'ugc-pending', false, 8388608,
   array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']),
  ('ugc-public', 'ugc-public', true, 10485760,
   array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- media-public: editors manage everything.
create policy "media-public: editors manage" on storage.objects for all to authenticated
  using (bucket_id = 'media-public' and (select private.has_any_role('{editor}')))
  with check (bucket_id = 'media-public' and (select private.has_any_role('{editor}')));

-- ugc-pending: users write only inside their own top-level folder.
create policy "ugc-pending: upload own folder" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'ugc-pending'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and lower(storage.extension(name)) in ('jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'));

create policy "ugc-pending: read own or moderate" on storage.objects for select to authenticated
  using (
    bucket_id = 'ugc-pending'
    and ((storage.foldername(name))[1] = (select auth.uid())::text
         or (select private.has_any_role('{moderator}'))));

create policy "ugc-pending: delete own" on storage.objects for delete to authenticated
  using (
    bucket_id = 'ugc-pending'
    and ((storage.foldername(name))[1] = (select auth.uid())::text
         or (select private.has_any_role('{moderator}'))));

-- ugc-public: no policies -> only the service role (bypasses RLS) can write.
