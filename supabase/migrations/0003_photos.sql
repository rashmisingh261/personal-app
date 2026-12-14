-- Private photo storage. Files live in the private "photos" bucket at  <owner uid>/<random>.jpg
-- and are attached to journal entries and trips through a photo_path column.
--   * the owner can always read / upload / delete their own files
--   * a household member can read a file only while a SHARED record references it
-- Free tier limits: 1 GB storage, so uploads are capped at 5 MB (and the app downsizes images first).

alter table public.journal_entries add column photo_path text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_.-]+$');
alter table public.trips add column photo_path text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_.-]+$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

create policy photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'photos' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from public.journal_entries j
                 where j.photo_path = name and j.visibility = 'shared' and j.household_id = public.current_household())
      or exists (select 1 from public.trips t
                 where t.photo_path = name and t.visibility = 'shared' and t.household_id = public.current_household())
    )
  );
