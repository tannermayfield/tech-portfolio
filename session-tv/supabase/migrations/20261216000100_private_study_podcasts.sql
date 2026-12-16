insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-podcasts', 'study-podcasts', false, 10485760, array['audio/mpeg'])
on conflict (id) do nothing;

create policy "Users can read their study podcasts"
on storage.objects for select to authenticated
using (bucket_id = 'study-podcasts' and (storage.foldername(name))[1] = (select auth.uid()::text));

create policy "Users can save their study podcasts"
on storage.objects for insert to authenticated
with check (bucket_id = 'study-podcasts' and name ~ ('^' || (select auth.uid()::text) || '/[0-9a-f]{64}\.mp3$'));

create policy "Users can replace their study podcasts"
on storage.objects for update to authenticated
using (bucket_id = 'study-podcasts' and (storage.foldername(name))[1] = (select auth.uid()::text))
with check (bucket_id = 'study-podcasts' and name ~ ('^' || (select auth.uid()::text) || '/[0-9a-f]{64}\.mp3$'));
