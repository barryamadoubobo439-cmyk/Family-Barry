-- Application Android native : appareils inscrits aux appels (Firebase Cloud Messaging)
-- et refus d'un appel depuis l'écran d'appel du téléphone.

-- 1. Appareils Android (jeton Firebase) de chaque membre.
create table if not exists public.native_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token text not null unique check (char_length(token) between 20 and 4096),
  platform text not null default 'android' check (platform in ('android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists native_push_tokens_user_idx on public.native_push_tokens (user_id);
alter table public.native_push_tokens enable row level security;

drop policy if exists native_tokens_own on public.native_push_tokens;
create policy native_tokens_own on public.native_push_tokens
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Enregistre le jeton de ce téléphone pour l'utilisateur connecté (reprend un téléphone partagé).
create or replace function public.save_native_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if coalesce(p_token, '') = '' or char_length(p_token) not between 20 and 4096 then
    raise exception 'invalid token' using errcode = '22023';
  end if;
  insert into public.native_push_tokens (user_id, token)
  values (uid, p_token)
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
end;
$$;
revoke execute on function public.save_native_token(text) from public, anon;
grant execute on function public.save_native_token(text) to authenticated;

-- Jetons des destinataires, limités à la famille de l'utilisateur connecté.
-- Un jeton seul ne permet pas d'envoyer de notification : il faut aussi le compte de service
-- Firebase, qui reste sur le serveur Family Barry.
create or replace function public.native_targets(p_user_ids uuid[])
returns table (id uuid, user_id uuid, token text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.user_id, t.token
  from public.native_push_tokens t
  join public.profiles p on p.id = t.user_id
  where t.user_id = any(p_user_ids)
    and p.family_id = (select private.my_family_id())
$$;
revoke execute on function public.native_targets(uuid[]) from public, anon;
grant execute on function public.native_targets(uuid[]) to authenticated;

-- Suppression d'un jeton périmé (Firebase a répondu UNREGISTERED), dans sa famille.
create or replace function public.native_forget(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.native_push_tokens t
  using public.profiles p
  where t.id = p_id and p.id = t.user_id and p.family_id = (select private.my_family_id())
$$;
revoke execute on function public.native_forget(uuid) from public, anon;
grant execute on function public.native_forget(uuid) to authenticated;

-- 2. Refus depuis l'écran d'appel du téléphone, sans session : un jeton aléatoire propre à chaque
--    appel, envoyé uniquement au téléphone du destinataire dans la notification d'appel.
alter table public.calls add column if not exists decline_token uuid not null default gen_random_uuid();

create or replace function public.decline_call_with_token(p_call uuid, p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  update public.calls
     set status = 'declined'
   where id = p_call and decline_token = p_token and status = 'ringing';
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke execute on function public.decline_call_with_token(uuid, uuid) from public;
grant execute on function public.decline_call_with_token(uuid, uuid) to anon, authenticated;
