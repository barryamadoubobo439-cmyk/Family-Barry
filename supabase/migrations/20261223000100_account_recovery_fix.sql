-- Correctif : le nouvel appareil qui déclenche le délai de sécurité reste lui-même retirable.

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
  if v_others > 0 then
    perform private.start_cooldown(new.user_id, 'new_device');
    -- Le délai commence à la création de ce nouvel appareil (avant sa validation) : seuls les appareils
    -- plus anciens sont protégés, le nouveau reste retirable (erreur de manipulation).
    update public.security_state set cooldown_started_at = least(cooldown_started_at, new.created_at)
     where user_id = new.user_id;
  end if;
  perform private.security_alert(new.user_id, 'factor_added', jsonb_build_object('name', new.friendly_name));
  return new;
end $$;

-- my_access_state indique si le compte a une double authentification active (sans lire la session côté app).
do $do$
declare v_def text;
begin
  select pg_get_functiondef('public.my_access_state()'::regprocedure) into v_def;
  if position('mfa_enabled' in v_def) = 0 then
    v_def := replace(v_def, $$'strong_session', private.is_strong_session(),$$,
                     $$'strong_session', private.is_strong_session(),
    'mfa_enabled', private.has_verified_factor(uid),$$);
    if position('mfa_enabled' in v_def) = 0 then raise exception 'patch failed'; end if;
    execute v_def;
  end if;
end $do$;
