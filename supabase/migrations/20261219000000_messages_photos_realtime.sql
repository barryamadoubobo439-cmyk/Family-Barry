-- Messagerie : photos, ondes sonores des messages vocaux, réception en direct.
-- Aucune donnée existante n'est modifiée ni supprimée.

-- ---------------------------------------------------------------- colonnes

alter table public.messages
  add column image_path text check (char_length(image_path) <= 300),
  add column image_width integer check (image_width between 1 and 10000),
  add column image_height integer check (image_height between 1 and 10000),
  add column audio_peaks smallint[] check (
    audio_peaks is null
    or (cardinality(audio_peaks) <= 128 and 0 <= all(audio_peaks) and 100 >= all(audio_peaks))
  );

-- Un message contient du texte, un message vocal ou une photo (avec ou sans légende).
alter table public.messages
  drop constraint messages_content_check,
  add constraint messages_content_check check (
    (body is not null and char_length(body) between 1 and 2000)
    or (body is null and (audio_path is not null or image_path is not null))
  );

-- Raison démontrée : comme pour les messages vocaux, une photo doit être rangée dans le
-- dossier de la famille de l'auteur (sinon un membre pourrait pointer vers un autre dossier).
drop policy "messages_insert" on public.messages;
create policy "messages_insert" on public.messages for insert to authenticated
  with check (
    family_id = (select private.my_family_id())
    and author_id = (select auth.uid())
    and (audio_path is null or audio_path like (select private.my_family_id())::text || '/%')
    and (image_path is null or image_path like (select private.my_family_id())::text || '/%')
  );

-- ---------------------------------------------------------------- stockage des photos (privé)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-photos', 'message-photos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Chemin : <family_id>/<user_id>/<fichier> (mêmes règles que les messages vocaux).
create policy "photo_select" on storage.objects for select to authenticated
  using (bucket_id = 'message-photos'
         and (storage.foldername(name))[1] = (select private.my_family_id())::text);
create policy "photo_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'message-photos'
              and (storage.foldername(name))[1] = (select private.my_family_id())::text
              and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "photo_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'message-photos'
         and (storage.foldername(name))[2] = (select auth.uid())::text);

-- ---------------------------------------------------------------- réception en direct

alter publication supabase_realtime add table public.messages;
