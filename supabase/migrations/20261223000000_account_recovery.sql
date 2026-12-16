-- =====================================================================
-- Récupération du compte sans dépendre d'un seul appareil
-- =====================================================================
--  * codes de secours à usage unique (empreinte bcrypt, jamais relisibles) ;
--  * récupération = mot de passe + code de secours : retire les appareils liés, ferme les autres sessions ;
--  * délai de sécurité de 72 h après une récupération ou l'ajout d'un appareil : impossible pendant ce délai
--    de retirer les appareils plus anciens, de régénérer les codes, et (fondateur) de transférer le statut
--    ou de supprimer un compte ;
--  * le dernier appareil ne peut pas être retiré (la double authentification ne peut pas être désactivée) ;
--  * double authentification appliquée par la base : un compte qui l'a activée n'accède aux données de sa
--    famille qu'avec une session vérifiée (aal2) ;
--  * alertes de sécurité sur tous les appareils du compte (notification) et dans le journal ;
--  * « Ce n'était pas moi » : ferme toutes les autres sessions, annule tout transfert, prolonge le délai.
-- Rien n'est supprimé dans les données existantes.

create extension if not exists pg_net;

create table public.recovery_codes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  revoked_at timestamptz
);
create index recovery_codes_active_idx on public.recovery_codes (user_id) where used_at is null and revoked_at is null;

create table public.security_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  cooldown_started_at timestamptz,
  cooldown_until timestamptz,
  cooldown_reason text,
  updated_at timestamptz not null default now()
);

alter table public.recovery_codes enable row level security;
alter table public.security_state enable row level security;
revoke all on public.recovery_codes, public.security_state from anon, authenticated;

-- ---------------------------------------------------------------- aides

create or replace function private.has_verified_factor(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.mfa_factors where user_id = p_user and status = 'verified')
$$;

create or replace function private.cooldown_active(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.security_state where user_id = p_user and cooldown_until > now())
$$;

create or replace function private.start_cooldown(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.security_state (user_id, cooldown_started_at, cooldown_until, cooldown_reason)
  values (p_user, now(), now() + interval '72 hours', p_reason)
  on conflict (user_id) do update set
    -- Un délai déjà en cours garde son début : les appareils ajoutés pendant ce délai restent retirables.
    cooldown_started_at = case when public.security_state.cooldown_until > now()
                               then public.security_state.cooldown_started_at else now() end,
    cooldown_until = now() + interval '72 hours',
    cooldown_reason = p_reason,
    updated_at = now();
end $$;

-- Journal + notification sur les appareils du compte (envoyée après validation de la transaction).
create or replace function private.security_alert(p_user uuid, p_kind text, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_secret text;
begin
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'security.' || p_kind, 'user', p_user::text,
          coalesce(p_details, '{}'));
  begin
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'security_alert_secret';
    if v_secret is not null then
      perform net.http_post(
        url := 'https://family-barry-kohl.vercel.app/api/security/alert',
        body := jsonb_build_object('user_id', p_user, 'kind', p_kind, 'details', coalesce(p_details, '{}')),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-alert-secret', v_secret),
        timeout_milliseconds := 5000
      );
    end if;
  exception when others then
    null; -- une alerte impossible à envoyer ne doit jamais bloquer la sécurité elle-même
  end;
end $$;

-- ---------------------------------------------------------------- double authentification appliquée par la base

-- Un compte qui a activé la double authentification n'accède à sa famille qu'avec une session vérifiée.
create or replace function private.my_family_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.family_id from public.profiles p
   where p.id = (select auth.uid())
     and not private.account_blocked(p.id)
     and not private.family_blocked(p.family_id)
     and (private.is_strong_session() or not private.has_verified_factor(p.id))
$$;

-- ---------------------------------------------------------------- garde sur les appareils (auth.mfa_factors)

create or replace function private.factor_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_others int;
  v_state public.security_state;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'verified' or coalesce(current_setting('app.account_recovery', true), '') = 'on' then
      return old;
    end if;
    -- Le compte lui-même est supprimé (cascade) : rien à protéger.
    if not exists (select 1 from auth.users where id = old.user_id) then return old; end if;
    select count(*) into v_others from auth.mfa_factors
     where user_id = old.user_id and status = 'verified' and id <> old.id;
    if v_others = 0 then
      raise exception 'last_factor' using errcode = '42501',
        hint = 'Ajoutez un autre appareil avant de retirer le dernier.';
    end if;
    select * into v_state from public.security_state where user_id = old.user_id;
    if v_state.cooldown_until > now() and old.created_at < v_state.cooldown_started_at then
      raise exception 'security_cooldown' using errcode = '42501';
    end if;
    perform private.security_alert(old.user_id, 'factor_removed', jsonb_build_object('name', old.friendly_name));
    return old;
  end if;

  if new.status <> 'verified' or (tg_op = 'UPDATE' and old.status = 'verified') then return new; end if;
  select count(*) into v_others from auth.mfa_factors
   where user_id = new.user_id and status = 'verified' and id <> new.id;
  -- Premier appareil : rien à protéger encore. Appareil supplémentaire : délai de sécurité.
  if v_others > 0 then perform private.start_cooldown(new.user_id, 'new_device'); end if;
  perform private.security_alert(new.user_id, 'factor_added', jsonb_build_object('name', new.friendly_name));
  return new;
end $$;

create trigger zz_family_barry_factor_guard_del before delete on auth.mfa_factors
  for each row execute function private.factor_guard();
create trigger zz_family_barry_factor_guard_add after insert or update of status on auth.mfa_factors
  for each row execute function private.factor_guard();

-- ---------------------------------------------------------------- codes de secours

create or replace function public.security_generate_recovery_codes() returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_codes text[] := '{}';
  v_code text;
  v_bytes bytea;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not private.has_verified_factor(uid) then raise exception 'mfa_not_enabled'; end if;
  if not private.is_strong_session() then raise exception 'mfa_required'; end if;
  -- Remplacer des codes existants pendant le délai de sécurité : refusé (protège vos codes papier).
  if private.cooldown_active(uid) and exists (
       select 1 from public.recovery_codes where user_id = uid and used_at is null and revoked_at is null) then
    raise exception 'security_cooldown';
  end if;
  update public.recovery_codes set revoked_at = now() where user_id = uid and used_at is null and revoked_at is null;
  for i in 1..10 loop
    v_bytes := extensions.gen_random_bytes(10);
    v_code := '';
    for j in 0..9 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, j) % length(v_alphabet)) + 1, 1);
    end loop;
    insert into public.recovery_codes (user_id, code_hash) values (uid, extensions.crypt(v_code, extensions.gen_salt('bf', 10)));
    v_codes := v_codes || (substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5));
  end loop;
  perform private.security_alert(uid, 'recovery_codes_generated', '{}');
  return v_codes;
end $$;

-- Récupération : session ouverte avec le mot de passe (aal1) + un code de secours.
create or replace function public.security_recover_with_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_state public.security_state;
  v_norm text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_row record;
  v_match bigint;
  v_failed int;
  v_remaining int;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  insert into public.security_state (user_id) values (uid) on conflict (user_id) do nothing;
  select * into v_state from public.security_state where user_id = uid for update;
  if v_state.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'recovery_locked', 'locked_until', v_state.locked_until);
  end if;

  if length(v_norm) = 10 then
    for v_row in select id, code_hash from public.recovery_codes
                  where user_id = uid and used_at is null and revoked_at is null loop
      if extensions.crypt(v_norm, v_row.code_hash) = v_row.code_hash then
        v_match := v_row.id;
        exit;
      end if;
    end loop;
  end if;

  if v_match is null then
    v_failed := v_state.failed_attempts + 1;
    if v_failed >= 5 then
      update public.security_state set failed_attempts = 0, locked_until = now() + interval '1 hour', updated_at = now()
       where user_id = uid;
      perform private.security_alert(uid, 'recovery_locked', '{}');
      return jsonb_build_object('ok', false, 'error', 'recovery_locked', 'locked_until', now() + interval '1 hour');
    end if;
    update public.security_state set failed_attempts = v_failed, updated_at = now() where user_id = uid;
    return jsonb_build_object('ok', false, 'error', 'invalid_code', 'attempts_left', 5 - v_failed);
  end if;

  update public.recovery_codes set used_at = now() where id = v_match;
  perform set_config('app.account_recovery', 'on', true);
  delete from auth.mfa_factors where user_id = uid;
  delete from auth.sessions where user_id = uid and id::text <> coalesce((select auth.jwt()) ->> 'session_id', '');
  perform set_config('app.account_recovery', 'off', true);
  update public.founder_transfers set status = 'cancelled', decided_at = now()
   where status = 'pending' and (from_user = uid or to_user = uid);
  update public.security_state set failed_attempts = 0, locked_until = null where user_id = uid;
  perform private.start_cooldown(uid, 'recovery');
  select count(*) into v_remaining from public.recovery_codes where user_id = uid and used_at is null and revoked_at is null;
  perform private.security_alert(uid, 'recovery_code_used', jsonb_build_object('codes_left', v_remaining));
  return jsonb_build_object('ok', true, 'codes_left', v_remaining);
end $$;

-- « Ce n'était pas moi » : ne fait que restreindre (sans danger même entre de mauvaises mains).
create or replace function public.security_lockdown() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  delete from auth.sessions where user_id = uid and id::text <> coalesce((select auth.jwt()) ->> 'session_id', '');
  update public.founder_transfers set status = 'cancelled', decided_at = now()
   where status = 'pending' and (from_user = uid or to_user = uid);
  perform private.start_cooldown(uid, 'lockdown');
  perform private.security_alert(uid, 'lockdown', '{}');
end $$;

create or replace function public.security_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_state public.security_state;
begin
  if uid is null then return null; end if;
  select * into v_state from public.security_state where user_id = uid;
  return jsonb_build_object(
    'factors', (select count(*) from auth.mfa_factors where user_id = uid and status = 'verified'),
    'codes_left', (select count(*) from public.recovery_codes where user_id = uid and used_at is null and revoked_at is null),
    'codes_generated_at', (select max(created_at) from public.recovery_codes where user_id = uid and revoked_at is null),
    'cooldown_started_at', case when v_state.cooldown_until > now() then v_state.cooldown_started_at end,
    'cooldown_until', case when v_state.cooldown_until > now() then v_state.cooldown_until end,
    'cooldown_reason', case when v_state.cooldown_until > now() then v_state.cooldown_reason end,
    'locked_until', case when v_state.locked_until > now() then v_state.locked_until end,
    'strong_session', private.is_strong_session(),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'kind', replace(a.action, 'security.', ''),
                                                          'details', a.details) order by a.at desc), '[]')
                 from (select * from public.audit_log
                        where target_type = 'user' and target_id = uid::text and action like 'security.%'
                          and at > now() - interval '30 days'
                        order by at desc limit 15) a)
  );
end $$;

-- Destinataires d'une alerte : appareils du compte concerné, pour la route /api/security/alert (secret partagé).
create or replace function public.security_alert_targets(p_secret text, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'security_alert_secret';
  if v_secret is null or p_secret is null or p_secret <> v_secret then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'web', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]')
              from public.push_subscriptions where user_id = p_user),
    'native', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'token', token)), '[]')
                 from public.native_push_tokens where user_id = p_user)
  );
end $$;

-- Dernier recours, réservé au propriétaire du projet (éditeur SQL du tableau de bord Supabase) :
-- jamais exposé à l'application. Ouvre aussi le délai de sécurité et envoie une alerte.
create or replace function private.emergency_reset_mfa(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'not_found'; end if;
  perform set_config('app.account_recovery', 'on', true);
  delete from auth.mfa_factors where user_id = v_user;
  delete from auth.sessions where user_id = v_user;
  perform set_config('app.account_recovery', 'off', true);
  update public.founder_transfers set status = 'cancelled', decided_at = now()
   where status = 'pending' and (from_user = v_user or to_user = v_user);
  perform private.start_cooldown(v_user, 'emergency_reset');
  perform private.security_alert(v_user, 'emergency_reset', '{}');
  return 'Appareils retirés. Reconnectez-vous avec le mot de passe puis liez un nouvel appareil.';
end $$;

-- ---------------------------------------------------------------- délai de sécurité sur les actions du fondateur

do $$
declare
  fn text;
  d text;
begin
  foreach fn in array array['public.founder_transfer_start(uuid)', 'public.founder_delete_account(uuid, text, text)'] loop
    d := pg_get_functiondef(fn::regprocedure);
    if position('security_cooldown' in d) = 0 then
      execute replace(d, 'perform private.require_founder();',
        'perform private.require_founder();' || chr(10) ||
        '  if private.cooldown_active(auth.uid()) then raise exception ''security_cooldown''; end if;');
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- droits

revoke all on function private.has_verified_factor(uuid), private.cooldown_active(uuid), private.start_cooldown(uuid, text),
  private.security_alert(uuid, text, jsonb), private.factor_guard(), private.emergency_reset_mfa(text) from public, anon, authenticated;
revoke all on function public.security_generate_recovery_codes(), public.security_recover_with_code(text),
  public.security_lockdown(), public.security_status() from public, anon;
grant execute on function public.security_generate_recovery_codes(), public.security_recover_with_code(text),
  public.security_lockdown(), public.security_status() to authenticated;
revoke all on function public.security_alert_targets(text, uuid) from public;
grant execute on function public.security_alert_targets(text, uuid) to anon, authenticated;
