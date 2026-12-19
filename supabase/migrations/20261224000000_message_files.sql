-- Messagerie : envoi et téléchargement de fichiers (documents, PDF, tableurs, etc.).
-- Ajout seulement : aucune donnée existante n'est modifiée ni supprimée.

-- ---------------------------------------------------------------- colonnes

alter table public.messages
  add column file_path text check (char_length(file_path) <= 300),
  add column file_name text check (char_length(file_name) between 1 and 200),
  add column file_size integer check (file_size between 1 and 20971520),
  add column file_mime text check (char_length(file_mime) <= 150);

-- Un message contient du texte, un message vocal, une photo ou un fichier (avec ou sans légende).
alter table public.messages
  drop constraint messages_content_check,
  add constraint messages_content_check check (
    (body is not null and char_length(body) between 1 and 2000)
    or (body is null and (audio_path is not null or image_path is not null or file_path is not null))
  );

-- Raison démontrée : comme pour les photos et les vocaux, un fichier doit être rangé dans le
-- dossier de la famille de l'auteur. Les autres conditions sont reprises à l'identique.
drop policy "messages_insert" on public.messages;
create policy "messages_insert" on public.messages for insert to authenticated
  with check (
    family_id = (select private.my_family_id())
    and author_id = (select auth.uid())
    and (audio_path is null or audio_path like (select private.my_family_id())::text || '/%')
    and (image_path is null or image_path like (select private.my_family_id())::text || '/%')
    and (file_path is null or file_path like (select private.my_family_id())::text || '/%')
  );

-- ---------------------------------------------------------------- stockage des fichiers (privé)

-- Les fichiers sont toujours enregistrés comme « application/octet-stream » et téléchargés
-- (jamais affichés par le navigateur) : un fichier HTML ou SVG ne peut pas s'exécuter.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-files', 'message-files', false, 20971520, array['application/octet-stream'])
on conflict (id) do nothing;

-- Chemin : <family_id>/<user_id>/<fichier> (mêmes règles que les photos).
create policy "file_select" on storage.objects for select to authenticated
  using (bucket_id = 'message-files'
         and (storage.foldername(name))[1] = (select private.my_family_id())::text);
create policy "file_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'message-files'
              and (storage.foldername(name))[1] = (select private.my_family_id())::text
              and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "file_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'message-files'
         and (storage.foldername(name))[2] = (select auth.uid())::text);
