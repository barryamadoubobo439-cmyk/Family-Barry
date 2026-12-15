-- Family Barry : détails des opérations financières et photos de profil.
-- Aucune donnée existante n'est modifiée ni supprimée : uniquement des colonnes facultatives,
-- un nouvel espace de stockage privé et ses règles d'accès.

-- ---------------------------------------------------------------- finances

-- member_id (déjà existant) = la personne qui a effectué le dépôt ou le retrait.
-- created_by (déjà existant) = la personne qui a enregistré l'opération.
alter table public.finance_entries
  add column if not exists beneficiary_id uuid references public.profiles(id) on delete set null,
  add column if not exists beneficiary_name text
    check (beneficiary_name is null or char_length(beneficiary_name) between 1 and 120),
  add column if not exists occurred_time time;

comment on column public.finance_entries.member_id is 'Membre qui a effectué le dépôt ou le retrait';
comment on column public.finance_entries.beneficiary_id is 'Membre qui a reçu ou dépensé l''argent';
comment on column public.finance_entries.beneficiary_name is 'Bénéficiaire hors famille (commerçant, école…)';
comment on column public.finance_entries.occurred_time is 'Heure de l''opération (facultative)';

-- ---------------------------------------------------------------- photos de profil

alter table public.profiles
  add column if not exists avatar_path text;
-- Le contrôle ne dépend pas de family_id : un membre qui change de famille garde un profil valide.
-- (La règle de stockage limite déjà la lecture aux fichiers de sa propre famille.)
alter table public.profiles drop constraint if exists profiles_avatar_path_check;
alter table public.profiles add constraint profiles_avatar_path_check
  check (avatar_path is null
         or (char_length(avatar_path) <= 300 and split_part(avatar_path, '/', 2) = id::text));

-- Chaque membre ne peut modifier que son propre profil (règle profiles_update existante) ;
-- on autorise en plus la colonne de la photo.
grant update (avatar_path) on public.profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Chemin : <family_id>/<user_id>/<fichier>. Visibles par la famille, modifiables par leur seul propriétaire.
create policy "avatar_select" on storage.objects for select to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = (select private.my_family_id())::text);
create policy "avatar_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = (select private.my_family_id())::text
              and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "avatar_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[2] = (select auth.uid())::text);
