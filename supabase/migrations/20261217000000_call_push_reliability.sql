-- Fiabilité des appels et des notifications push.
--
-- 1. Envoi des notifications sans la clé « secret » de Supabase : le serveur lit les abonnements
--    des destinataires (membres de la famille uniquement) via push_targets.
-- 2. Heures d'appel fixées par le serveur (les horloges des téléphones peuvent être décalées).
-- 3. Appels restés « sonne » (appelant parti) : passés en « manqué ».

-- Abonnements push des destinataires, limités aux membres de la famille de l'utilisateur connecté.
-- Un abonnement seul ne permet pas d'envoyer de notification : il faut aussi la clé privée VAPID,
-- qui reste sur le serveur Family Barry.
create or replace function public.push_targets(p_user_ids uuid[])
returns table (id uuid, user_id uuid, endpoint text, p256dh text, auth text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.user_id, s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s
  join public.profiles p on p.id = s.user_id
  where s.user_id = any(p_user_ids)
    and p.family_id = (select private.my_family_id())
$$;
revoke execute on function public.push_targets(uuid[]) from public, anon;
grant execute on function public.push_targets(uuid[]) to authenticated;

-- Suppression d'un abonnement expiré (le service push a répondu 404/410), dans sa famille.
create or replace function public.push_forget(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions s
  using public.profiles p
  where s.id = p_id and p.id = s.user_id and p.family_id = (select private.my_family_id())
$$;
revoke execute on function public.push_forget(uuid) from public, anon;
grant execute on function public.push_forget(uuid) to authenticated;

-- Enregistre l'abonnement de cet appareil pour l'utilisateur connecté, en reprenant l'appareil
-- s'il était abonné pour un autre compte (téléphone partagé).
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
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
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') = '' or char_length(p_p256dh) > 200
     or coalesce(p_auth, '') = '' or char_length(p_auth) > 100 then
    raise exception 'invalid subscription' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end
$$;
revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

-- Heures de décrochage et de fin fixées par le serveur.
create or replace function private.calls_set_times()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'active' and old.status = 'ringing' then
    new.answered_at := now();
  elsif new.status is distinct from old.status
        and new.status in ('ended', 'missed', 'declined', 'cancelled') then
    new.ended_at := now();
  end if;
  return new;
end
$$;
drop trigger if exists calls_set_times on public.calls;
create trigger calls_set_times before update on public.calls
  for each row execute function private.calls_set_times();

-- Appel entrant en cours pour l'utilisateur, avec son âge calculé par le serveur.
create or replace function public.my_ringing_call()
returns table (id uuid, caller_id uuid, callee_id uuid, kind text, status text, created_at timestamptz, age_ms integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.caller_id, c.callee_id, c.kind, c.status, c.created_at,
         (extract(epoch from now() - c.created_at) * 1000)::integer
  from public.calls c
  where c.callee_id = (select auth.uid())
    and c.status = 'ringing'
    and c.created_at > now() - interval '45 seconds'
  order by c.created_at desc
  limit 1
$$;
revoke execute on function public.my_ringing_call() from public, anon;
grant execute on function public.my_ringing_call() to authenticated;

-- Appels de la famille restés « sonne » plus d'une minute : manqués (l'appelant a fermé l'application).
create or replace function public.expire_stale_calls()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  update public.calls
    set status = 'missed'
    where status = 'ringing'
      and created_at < now() - interval '60 seconds'
      and family_id = (select private.my_family_id());
  get diagnostics n = row_count;
  return n;
end
$$;
revoke execute on function public.expire_stale_calls() from public, anon;
grant execute on function public.expire_stale_calls() to authenticated;
