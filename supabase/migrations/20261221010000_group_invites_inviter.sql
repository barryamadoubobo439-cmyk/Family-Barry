-- Réunions : qui a invité (l'organisateur ou un participant en cours de réunion).
-- Ajout simple d'une colonne ; aucune donnée existante n'est modifiée.
alter table public.group_call_invites
  add column if not exists invited_by uuid references public.profiles (id) on delete set null default auth.uid();
