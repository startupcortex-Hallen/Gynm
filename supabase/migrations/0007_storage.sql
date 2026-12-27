insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 3145728, array['image/jpeg','image/png','image/webp']),
  ('exercise-media', 'exercise-media', true, 26214400, array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm']),
  ('equipment-media', 'equipment-media', true, 26214400, array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm']),
  ('community-media', 'community-media', true, 10485760, array['image/jpeg','image/png','image/webp']),
  ('anatomy-assets', 'anatomy-assets', true, 31457280, array['model/gltf-binary','model/gltf+json','application/octet-stream','image/jpeg','image/png','image/webp']),
  ('progress-photos', 'progress-photos', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "vetor_public_media_read" on storage.objects;
create policy "vetor_public_media_read" on storage.objects for select to anon, authenticated using (
  bucket_id in ('avatars', 'exercise-media', 'equipment-media', 'community-media', 'anatomy-assets')
);

drop policy if exists "vetor_avatar_own_write" on storage.objects;
create policy "vetor_avatar_own_write" on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text and private.is_active_user()
);
drop policy if exists "vetor_avatar_own_update" on storage.objects;
create policy "vetor_avatar_own_update" on storage.objects for update to authenticated using (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
) with check (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists "vetor_avatar_own_delete" on storage.objects;
create policy "vetor_avatar_own_delete" on storage.objects for delete to authenticated using (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "vetor_catalog_media_write" on storage.objects;
create policy "vetor_catalog_media_write" on storage.objects for insert to authenticated with check (
  bucket_id in ('exercise-media', 'equipment-media', 'anatomy-assets') and private.can_manage_catalog()
);
drop policy if exists "vetor_catalog_media_update" on storage.objects;
create policy "vetor_catalog_media_update" on storage.objects for update to authenticated using (
  bucket_id in ('exercise-media', 'equipment-media', 'anatomy-assets') and private.can_manage_catalog()
) with check (
  bucket_id in ('exercise-media', 'equipment-media', 'anatomy-assets') and private.can_manage_catalog()
);
drop policy if exists "vetor_catalog_media_delete" on storage.objects;
create policy "vetor_catalog_media_delete" on storage.objects for delete to authenticated using (
  bucket_id in ('exercise-media', 'equipment-media', 'anatomy-assets') and private.can_manage_catalog()
);

drop policy if exists "vetor_community_media_write" on storage.objects;
create policy "vetor_community_media_write" on storage.objects for insert to authenticated with check (
  bucket_id = 'community-media' and private.community_enabled() and private.is_active_user()
  and (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists "vetor_community_media_delete" on storage.objects;
create policy "vetor_community_media_delete" on storage.objects for delete to authenticated using (
  bucket_id = 'community-media' and ((storage.foldername(name))[1] = auth.uid()::text or private.can_manage_community())
);

drop policy if exists "vetor_progress_photos_select" on storage.objects;
create policy "vetor_progress_photos_select" on storage.objects for select to authenticated using (
  bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists "vetor_progress_photos_insert" on storage.objects;
create policy "vetor_progress_photos_insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text and private.is_active_user()
);
drop policy if exists "vetor_progress_photos_update" on storage.objects;
create policy "vetor_progress_photos_update" on storage.objects for update to authenticated using (
  bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text
) with check (
  bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists "vetor_progress_photos_delete" on storage.objects;
create policy "vetor_progress_photos_delete" on storage.objects for delete to authenticated using (
  bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text
);
