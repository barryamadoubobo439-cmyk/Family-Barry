-- =====================================================================
-- Family Barry : compte FONDATEUR (super administrateur de la plateforme)
-- =====================================================================
-- Principes :
--  * un seul fondateur (table à une ligne), désigné ici : le compte qui a créé la plateforme ;
--  * chaque pouvoir du fondateur passe par une fonction de la base qui vérifie
--    (1) que l'appelant est le fondateur, (2) que sa session est en double authentification (aal2),
--    puis inscrit l'action dans un journal d'audit non modifiable ;
--  * suspensions appliquées dans la base : un compte ou une famille suspendu perd l'accès
--    à toutes les données familiales (private.my_family_id() renvoie null) et la connexion est bloquée ;
--  * le fondateur est protégé : aucune suspension, suppression ni changement de rôle par un autre compte ;
--  * aucune donnée existante n'est supprimée ou modifiée (sauf la désignation du fondateur).

-- ---------------------------------------------------------------- tables

create table public.platform_founder (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users (id) on delete restrict,
  since timestamptz not null default now()
);

create table public.account_moderation (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null check (status in ('suspended', 'banned')),
  reason text not null check (length(reason) between 3 and 500),
  until timestamptz,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.family_moderation (
  family_id uuid primary key references public.families (id) on delete cascade,
  status text not null check (status in ('suspended')),
  reason text not null check (length(reason) between 3 and 500),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'
);
create index audit_log_at_idx on public.audit_log (at desc);

create table public.platform_settings (
  key text primary key check (key in (
    'signups_open', 'family_creation_open', 'assistant_enabled', 'group_calls_enabled', 'announcement'
  )),
  value jsonb not null,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (key, value) values
  ('signups_open', 'true'),
  ('family_creation_open', 'true'),
  ('assistant_enabled', 'true'),
  ('group_calls_enabled', 'true'),
  ('announcement', '""');

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  family_id uuid references public.families (id) on delete set null,
  target_user uuid references public.profiles (id) on delete set null,
  category text not null check (category in ('abus', 'fraude', 'bug', 'compte', 'invitation', 'autre')),
  message text not null check (length(message) between 5 and 2000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'rejected')),
  founder_note text check (founder_note is null or length(founder_note) <= 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null
);
create index reports_status_idx on public.reports (status, created_at desc);

create table public.incidents (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  source text not null check (source in ('client', 'server')),
  message text not null,
  path text,
  digest text,
  user_id uuid,
  details jsonb not null default '{}'
);
create index incidents_at_idx on public.incidents (at desc);

create table public.founder_transfers (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '72 hours',
  decided_at timestamptz
);
create unique index founder_transfers_one_pending on public.founder_transfers ((true)) where status = 'pending';

-- Toutes les écritures passent par les fonctions ci-dessous (aucun accès direct).
alter table public.platform_founder enable row level security;
alter table public.account_moderation enable row level security;
alter table public.family_moderation enable row level security;
alter table public.audit_log enable row level security;
alter table public.platform_settings enable row level security;
alter table public.reports enable row level security;
alter table public.incidents enable row level security;
alter table public.founder_transfers enable row level security;

revoke all on public.platform_founder, public.account_moderation, public.family_moderation, public.audit_log,
  public.platform_settings, public.reports, public.incidents, public.founder_transfers from anon, authenticated;
grant select on public.platform_founder, public.account_moderation, public.platform_settings, public.reports,
  public.founder_transfers to authenticated;

-- ---------------------------------------------------------------- fonctions d'aide

create or replace function private.founder_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select user_id from public.platform_founder where singleton
$$;

create or replace function private.is_founder() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.uid()) = private.founder_id(), false)
$$;

-- Session en double authentification (facteur TOTP vérifié lors de cette connexion).
create or replace function private.is_strong_session() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
$$;

create or replace function private.require_founder() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_founder() then raise exception 'founder_only' using errcode = '42501'; end if;
  if not private.is_strong_session() then raise exception 'mfa_required' using errcode = '42501'; end if;
end $$;

create or replace function private.account_blocked(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.account_moderation m
     where m.user_id = p_user and (m.until is null or m.until > now())
  )
$$;

create or replace function private.family_blocked(p_family uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_family is not null and exists (select 1 from public.family_moderation m where m.family_id = p_family)
$$;

create or replace function private.setting(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from public.platform_settings where key = p_key
$$;

create or replace function private.audit(p_action text, p_type text, p_target text, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), p_action, p_type, p_target,
          coalesce(p_details, '{}'));
end $$;

-- Journal d'audit en ajout seul : aucune modification ni suppression, par personne.
create or replace function private.audit_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'audit_log_is_append_only';
end $$;
create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function private.audit_immutable();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function private.audit_immutable();

-- ---------------------------------------------------------------- accès aux données familiales

-- Point central de toutes les règles d'accès familiales : un compte ou une famille suspendu n'a plus accès.
create or replace function private.my_family_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.family_id from public.profiles p
   where p.id = (select auth.uid())
     and not private.account_blocked(p.id)
     and not private.family_blocked(p.family_id)
$$;

create or replace function private.is_family_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid()) and p.role = 'admin' and p.family_id is not null
       and p.family_id = private.my_family_id()
  )
$$;

-- ---------------------------------------------------------------- règles de lecture

create policy platform_founder_select on public.platform_founder for select to authenticated
  using (user_id = (select auth.uid()));
create policy account_moderation_select on public.account_moderation for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_founder()));
create policy platform_settings_select on public.platform_settings for select to authenticated using (true);
create policy reports_select on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select private.is_founder()));
create policy founder_transfers_select on public.founder_transfers for select to authenticated
  using (from_user = (select auth.uid()) or to_user = (select auth.uid()));

-- ---------------------------------------------------------------- protection du fondateur

create or replace function private.protect_founder_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- auth.uid() nul : opération d'exploitation (console du propriétaire du projet).
  if old.id = private.founder_id() and auth.uid() is not null and auth.uid() <> old.id then
    if tg_op = 'DELETE'
       or new.role is distinct from old.role
       or new.family_id is distinct from old.family_id then
      raise exception 'founder_protected' using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger profiles_protect_founder before update or delete on public.profiles
  for each row execute function private.protect_founder_profile();

create or replace function private.protect_founder_moderation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id = private.founder_id() then
    raise exception 'founder_protected' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger account_moderation_protect_founder before insert or update on public.account_moderation
  for each row execute function private.protect_founder_moderation();

-- ---------------------------------------------------------------- inscription, familles (paramètres et suspensions)

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((private.setting('signups_open'))::boolean, true) is false then
    raise exception 'signups_closed';
  end if;
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1), ''), 60)
  );
  return new;
end;
$$;

create or replace function public.create_family(family_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  fid uuid;
begin
  if uid is null then raise exception 'Non connecté'; end if;
  if private.account_blocked(uid) then raise exception 'Compte suspendu'; end if;
  if coalesce((private.setting('family_creation_open'))::boolean, true) is false and not private.is_founder() then
    raise exception 'La création de nouvelles familles est momentanément fermée';
  end if;
  if (select family_id from public.profiles where id = uid) is not null then
    raise exception 'Vous faites déjà partie d''une famille';
  end if;
  insert into public.families (name, invite_code, created_by)
  values (trim(family_name), private.new_invite_code(), uid)
  returning id into fid;
  update public.profiles set family_id = fid, role = 'admin' where id = uid;
  return fid;
end;
$$;

create or replace function public.join_family(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  fid uuid;
begin
  if uid is null then raise exception 'Non connecté'; end if;
  if private.account_blocked(uid) then raise exception 'Compte suspendu'; end if;
  if (select family_id from public.profiles where id = uid) is not null then
    raise exception 'Vous faites déjà partie d''une famille';
  end if;
  select id into fid from public.families where invite_code = upper(trim(code));
  if fid is null then raise exception 'Code d''invitation invalide'; end if;
  if private.family_blocked(fid) then raise exception 'Cette famille est suspendue'; end if;
  update public.profiles set family_id = fid, role = 'member' where id = uid;
  return fid;
end;
$$;

-- Un compte ou une famille suspendu ne peut pas quitter la famille pour contourner la suspension.
create or replace function public.leave_family() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  fid uuid;
begin
  if uid is null then raise exception 'Non connecté'; end if;
  select family_id into fid from public.profiles where id = uid;
  if fid is null then return; end if;
  if private.account_blocked(uid) or private.family_blocked(fid) then
    raise exception 'Action impossible pendant une suspension';
  end if;
  update public.profiles set family_id = null, role = 'member' where id = uid;
  if not exists (select 1 from public.profiles where family_id = fid) then
    delete from public.families where id = fid;
  elsif not exists (select 1 from public.profiles where family_id = fid and role = 'admin') then
    update public.profiles set role = 'admin'
    where id = (select id from public.profiles where family_id = fid order by created_at limit 1);
  end if;
end;
$$;

create or replace function public.regenerate_invite_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  fid uuid;
  new_code text;
begin
  if not private.is_family_admin() then raise exception 'Réservé aux administrateurs de la famille'; end if;
  fid := private.my_family_id();
  new_code := private.new_invite_code();
  update public.families set invite_code = new_code where id = fid;
  return new_code;
end;
$$;

create or replace function public.gc_create(p_kind text, p_max integer, p_invitees uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.my_family_id();
  v_id uuid;
  v_count int;
begin
  if v_family is null then raise exception 'not_in_family'; end if;
  if coalesce((private.setting('group_calls_enabled'))::boolean, true) is false then raise exception 'group_calls_disabled'; end if;
  if p_kind not in ('audio', 'video') then raise exception 'bad_kind'; end if;
  if p_invitees is null or cardinality(p_invitees) = 0 then raise exception 'no_invitees'; end if;
  if cardinality(p_invitees) + 1 > p_max then raise exception 'too_many_participants'; end if;

  select count(*) into v_count from public.profiles
   where id = any (p_invitees) and family_id = v_family and id <> auth.uid();
  if v_count <> cardinality(p_invitees) then raise exception 'invitee_not_in_family'; end if;

  insert into public.group_calls (family_id, created_by, kind, max_participants)
  values (v_family, auth.uid(), p_kind, p_max)
  returning id into v_id;

  insert into public.group_call_invites (call_id, user_id, family_id)
  select v_id, u, v_family from unnest(p_invitees) as u;

  return v_id;
end $$;

-- ---------------------------------------------------------------- état du compte (pour l'application)

create or replace function public.my_access_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_profile public.profiles;
  v_acc public.account_moderation;
  v_fam public.family_moderation;
begin
  if uid is null then return null; end if;
  select * into v_profile from public.profiles where id = uid;
  select * into v_acc from public.account_moderation where user_id = uid and (until is null or until > now());
  if v_profile.family_id is not null then
    select * into v_fam from public.family_moderation where family_id = v_profile.family_id;
  end if;
  return jsonb_build_object(
    'account', case when v_acc.user_id is null then null
               else jsonb_build_object('status', v_acc.status, 'reason', v_acc.reason, 'until', v_acc.until) end,
    'family', case when v_fam.family_id is null then null
              else jsonb_build_object('status', v_fam.status, 'reason', v_fam.reason) end,
    'is_founder', private.is_founder(),
    'strong_session', private.is_strong_session(),
    'announcement', coalesce(private.setting('announcement') #>> '{}', ''),
    'assistant_enabled', coalesce((private.setting('assistant_enabled'))::boolean, true),
    'pending_transfer', (
      select jsonb_build_object('id', t.id, 'from', (select display_name from public.profiles where id = t.from_user),
                                'expires_at', t.expires_at)
        from public.founder_transfers t
       where t.to_user = uid and t.status = 'pending' and t.expires_at > now()
    )
  );
end $$;

-- Ouverture des inscriptions (consultée avant connexion, sur la page d'inscription).
create or replace function public.signups_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((private.setting('signups_open'))::boolean, true)
$$;

-- ---------------------------------------------------------------- signalements et incidents

create or replace function public.submit_report(p_category text, p_message text, p_target uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_id uuid;
  v_family uuid;
begin
  if uid is null then raise exception 'Non connecté'; end if;
  if (select count(*) from public.reports where reporter_id = uid and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Trop de signalements envoyés. Réessayez plus tard.';
  end if;
  select family_id into v_family from public.profiles where id = uid;
  if p_target is not null and not exists (select 1 from public.profiles where id = p_target and family_id = v_family) then
    p_target := null;
  end if;
  insert into public.reports (reporter_id, family_id, target_user, category, message)
  values (uid, v_family, p_target, p_category, trim(p_message))
  returning id into v_id;
  return v_id;
end $$;

-- Erreurs de l'application : envoyées par l'écran d'erreur (client) ou le serveur. Volume plafonné.
create or replace function public.report_incident(p_source text, p_message text, p_path text default null,
                                                  p_digest text default null, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_source not in ('client', 'server') then return; end if;
  if (select count(*) from public.incidents where at > now() - interval '1 hour') >= 300 then return; end if;
  if auth.uid() is not null and (select count(*) from public.incidents
        where user_id = auth.uid() and at > now() - interval '1 hour') >= 30 then return; end if;
  insert into public.incidents (source, message, path, digest, user_id, details)
  values (p_source, left(coalesce(p_message, ''), 1000), left(p_path, 300), left(p_digest, 100), auth.uid(),
          case when octet_length(coalesce(p_details, '{}')::text) > 4000 then '{}'::jsonb else coalesce(p_details, '{}') end);
end $$;

-- ---------------------------------------------------------------- pouvoirs du fondateur

create or replace function public.founder_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_founder();
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'users_new_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'users_active_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'users_without_family', (select count(*) from public.profiles where family_id is null),
    'mfa_users', (select count(distinct user_id) from auth.mfa_factors where status = 'verified'),
    'families', (select count(*) from public.families),
    'families_active_7d', (select count(distinct family_id) from public.messages where created_at > now() - interval '7 days'),
    'messages_7d', (select count(*) from public.messages where created_at > now() - interval '7 days'),
    'messages_total', (select count(*) from public.messages),
    'calls_7d', (select count(*) from public.calls where created_at > now() - interval '7 days'),
    'meetings_7d', (select count(*) from public.group_calls where created_at > now() - interval '7 days'),
    'meetings_active', (select count(*) from public.group_calls where status = 'active'),
    'finance_entries', (select count(*) from public.finance_entries),
    'push_devices', (select count(*) from public.push_subscriptions) + (select count(*) from public.native_push_tokens),
    'accounts_suspended', (select count(*) from public.account_moderation where until is null or until > now()),
    'families_suspended', (select count(*) from public.family_moderation),
    'reports_open', (select count(*) from public.reports where status in ('open', 'in_progress')),
    'incidents_24h', (select count(*) from public.incidents where at > now() - interval '24 hours'),
    'storage', (select coalesce(jsonb_object_agg(bucket_id, jsonb_build_object('files', n, 'bytes', b)), '{}')
                  from (select bucket_id, count(*) n, coalesce(sum((metadata ->> 'size')::bigint), 0) b
                          from storage.objects group by bucket_id) s),
    'db_bytes', pg_database_size(current_database()),
    'signups_14d', (select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'n', (
                       select count(*) from auth.users u where u.created_at >= d and u.created_at < d + interval '1 day'))
                       order by d), '[]')
                      from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d)
  );
end $$;

create or replace function public.founder_users(p_search text default null, p_status text default null,
                                                p_limit int default 50, p_offset int default 0)
returns table (id uuid, email text, display_name text, family_id uuid, family_name text, role text,
               created_at timestamptz, last_sign_in_at timestamptz, confirmed boolean, mfa boolean,
               status text, is_founder boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_founder();
  return query
  select u.id, u.email::text, p.display_name, p.family_id, f.name, p.role, u.created_at, u.last_sign_in_at,
         u.email_confirmed_at is not null,
         exists (select 1 from auth.mfa_factors m where m.user_id = u.id and m.status = 'verified'),
         coalesce((select m.status from public.account_moderation m
                    where m.user_id = u.id and (m.until is null or m.until > now())), 'active'),
         u.id = private.founder_id()
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.families f on f.id = p.family_id
   where (p_search is null or p_search = ''
          or u.email ilike '%' || p_search || '%' or p.display_name ilike '%' || p_search || '%'
          or f.name ilike '%' || p_search || '%')
     and (p_status is null or p_status = '' or p_status = coalesce((select m.status from public.account_moderation m
                    where m.user_id = u.id and (m.until is null or m.until > now())), 'active'))
   order by u.created_at desc
   limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

create or replace function public.founder_user(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
begin
  perform private.require_founder();
  select jsonb_build_object(
    'id', u.id, 'email', u.email, 'provider', u.raw_app_meta_data ->> 'provider',
    'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at,
    'confirmed', u.email_confirmed_at is not null, 'banned_until', u.banned_until,
    'display_name', p.display_name, 'role', p.role, 'family_id', p.family_id, 'family_name', f.name,
    'avatar_path', p.avatar_path, 'is_founder', u.id = private.founder_id(),
    'mfa_factors', (select count(*) from auth.mfa_factors m where m.user_id = u.id and m.status = 'verified'),
    'sessions', (select count(*) from auth.sessions s where s.user_id = u.id),
    'moderation', (select to_jsonb(m) - 'user_id' from public.account_moderation m
                    where m.user_id = u.id and (m.until is null or m.until > now())),
    'activity', jsonb_build_object(
      'messages', (select count(*) from public.messages where author_id = u.id),
      'last_message_at', (select max(created_at) from public.messages where author_id = u.id),
      'calls', (select count(*) from public.calls where caller_id = u.id or callee_id = u.id),
      'meetings', (select count(distinct call_id) from public.group_call_attendance where user_id = u.id),
      'finance_recorded', (select count(*) from public.finance_entries where created_by = u.id),
      'devices', (select count(*) from public.push_subscriptions where user_id = u.id)
                 + (select count(*) from public.native_push_tokens where user_id = u.id)
    ),
    'reports_about', (select count(*) from public.reports where target_user = u.id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'action', a.action, 'details', a.details)
                                          order by a.at desc), '[]')
                  from (select * from public.audit_log where target_type = 'user' and target_id = u.id::text
                         order by at desc limit 20) a)
  ) into v
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.families f on f.id = p.family_id
  where u.id = p_user;
  if v is null then raise exception 'not_found'; end if;
  return v;
end $$;

-- Suspendre (temporaire), bannir (définitif) ou réactiver un compte.
create or replace function public.founder_set_account_status(p_user uuid, p_status text, p_reason text,
                                                             p_until timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_founder();
  if p_user = private.founder_id() then raise exception 'founder_protected'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'not_found'; end if;
  if p_status not in ('active', 'suspended', 'banned') then raise exception 'bad_status'; end if;
  if p_status <> 'active' and (p_reason is null or length(trim(p_reason)) < 3) then raise exception 'reason_required'; end if;
  if p_status = 'suspended' and p_until is not null and p_until <= now() then raise exception 'bad_until'; end if;

  if p_status = 'active' then
    delete from public.account_moderation where user_id = p_user;
    update auth.users set banned_until = null where id = p_user;
  else
    insert into public.account_moderation (user_id, status, reason, until, updated_by)
    values (p_user, p_status, trim(p_reason), case when p_status = 'banned' then null else p_until end, auth.uid())
    on conflict (user_id) do update set status = excluded.status, reason = excluded.reason, until = excluded.until,
                                        updated_by = excluded.updated_by, updated_at = now();
    -- Connexion bloquée et sessions fermées (le jeton en cours expire sous une heure ; l'accès aux données
    -- est déjà coupé par private.my_family_id()).
    update auth.users
       set banned_until = case when p_status = 'banned' or p_until is null then 'infinity'::timestamptz else p_until end
     where id = p_user;
    delete from auth.sessions where user_id = p_user;
    -- Sortie des réunions en cours.
    update public.group_call_attendance set left_at = now(), left_reason = 'suspended'
     where user_id = p_user and left_at is null;
  end if;
  perform private.audit('account.' || p_status, 'user', p_user::text,
    jsonb_build_object('reason', p_reason, 'until', p_until,
                       'email', (select email from auth.users where id = p_user)));
end $$;

-- Suppression définitive : uniquement un compte déjà suspendu ou banni, avec confirmation de son adresse e-mail.
-- Les messages et opérations restent dans la famille (auteur anonymisé).
create or replace function public.founder_delete_account(p_user uuid, p_confirm_email text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
  v_family uuid;
begin
  perform private.require_founder();
  if p_user = private.founder_id() then raise exception 'founder_protected'; end if;
  select email into v_email from auth.users where id = p_user;
  if v_email is null then raise exception 'not_found'; end if;
  if lower(trim(p_confirm_email)) <> lower(v_email) then raise exception 'email_mismatch'; end if;
  if not exists (select 1 from public.account_moderation where user_id = p_user) then
    raise exception 'suspend_first';
  end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'reason_required'; end if;

  select family_id into v_family from public.profiles where id = p_user;
  perform private.audit('account.deleted', 'user', p_user::text,
    jsonb_build_object('email', v_email, 'reason', p_reason, 'family_id', v_family));

  delete from auth.users where id = p_user;

  if v_family is not null then
    if not exists (select 1 from public.profiles where family_id = v_family) then
      null; -- famille vide : conservée (historique), visible par le fondateur.
    elsif not exists (select 1 from public.profiles where family_id = v_family and role = 'admin') then
      update public.profiles set role = 'admin'
       where id = (select id from public.profiles where family_id = v_family order by created_at limit 1);
    end if;
  end if;
end $$;

create or replace function public.founder_families(p_search text default null)
returns table (id uuid, name text, created_at timestamptz, created_by_name text, members bigint, admins text,
               last_activity timestamptz, status text, reports_open bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_founder();
  return query
  select f.id, f.name, f.created_at,
         (select display_name from public.profiles where id = f.created_by),
         (select count(*) from public.profiles p where p.family_id = f.id),
         (select string_agg(p.display_name, ', ' order by p.created_at) from public.profiles p
           where p.family_id = f.id and p.role = 'admin'),
         greatest((select max(created_at) from public.messages m where m.family_id = f.id),
                  (select max(created_at) from public.finance_entries e where e.family_id = f.id), f.created_at),
         coalesce((select m.status from public.family_moderation m where m.family_id = f.id), 'active'),
         (select count(*) from public.reports r where r.family_id = f.id and r.status in ('open', 'in_progress'))
    from public.families f
   where p_search is null or p_search = '' or f.name ilike '%' || p_search || '%'
   order by f.created_at desc;
end $$;

create or replace function public.founder_family(p_family uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
begin
  perform private.require_founder();
  select jsonb_build_object(
    'id', f.id, 'name', f.name, 'created_at', f.created_at, 'currency', f.currency, 'invite_code', f.invite_code,
    'created_by', (select display_name from public.profiles where id = f.created_by),
    'moderation', (select to_jsonb(m) - 'family_id' from public.family_moderation m where m.family_id = f.id),
    'members', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', p.id, 'display_name', p.display_name, 'role', p.role, 'joined_at', p.created_at,
                    'email', u.email, 'last_sign_in_at', u.last_sign_in_at, 'is_founder', p.id = private.founder_id(),
                    'status', coalesce((select m.status from public.account_moderation m
                                         where m.user_id = p.id and (m.until is null or m.until > now())), 'active'))
                    order by p.created_at), '[]')
                  from public.profiles p join auth.users u on u.id = p.id where p.family_id = f.id),
    'counts', jsonb_build_object(
      'messages', (select count(*) from public.messages where family_id = f.id),
      'messages_7d', (select count(*) from public.messages where family_id = f.id and created_at > now() - interval '7 days'),
      'events', (select count(*) from public.events where family_id = f.id),
      'tasks', (select count(*) from public.tasks where family_id = f.id),
      'finance_entries', (select count(*) from public.finance_entries where family_id = f.id),
      'calls', (select count(*) from public.calls where family_id = f.id),
      'meetings', (select count(*) from public.group_calls where family_id = f.id)
    ),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'action', a.action, 'details', a.details)
                                          order by a.at desc), '[]')
                  from (select * from public.audit_log where target_type = 'family' and target_id = f.id::text
                         order by at desc limit 20) a)
  ) into v
  from public.families f where f.id = p_family;
  if v is null then raise exception 'not_found'; end if;
  return v;
end $$;

create or replace function public.founder_set_family_status(p_family uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_founder();
  if not exists (select 1 from public.families where id = p_family) then raise exception 'not_found'; end if;
  if p_status = 'suspended' then
    if exists (select 1 from public.profiles where id = private.founder_id() and family_id = p_family) then
      raise exception 'founder_family';
    end if;
    if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'reason_required'; end if;
    insert into public.family_moderation (family_id, status, reason, updated_by)
    values (p_family, 'suspended', trim(p_reason), auth.uid())
    on conflict (family_id) do update set reason = excluded.reason, updated_by = excluded.updated_by, updated_at = now();
    update public.group_calls set status = 'ended', ended_at = now(), ended_reason = 'family_suspended'
     where family_id = p_family and status = 'active';
  elsif p_status = 'active' then
    delete from public.family_moderation where family_id = p_family;
  else
    raise exception 'bad_status';
  end if;
  perform private.audit('family.' || p_status, 'family', p_family::text,
    jsonb_build_object('reason', p_reason, 'name', (select name from public.families where id = p_family)));
end $$;

create or replace function public.founder_regenerate_invite(p_family uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
begin
  perform private.require_founder();
  v_code := private.new_invite_code();
  update public.families set invite_code = v_code where id = p_family;
  if not found then raise exception 'not_found'; end if;
  perform private.audit('family.invite_regenerated', 'family', p_family::text, '{}');
  return v_code;
end $$;

-- Intervention quand un administrateur de famille rencontre un problème (ex. plus d'administrateur actif).
create or replace function public.founder_set_member_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid;
begin
  perform private.require_founder();
  if p_role not in ('admin', 'member') then raise exception 'bad_role'; end if;
  if p_user = private.founder_id() and p_role <> 'admin' then raise exception 'founder_protected'; end if;
  select family_id into v_family from public.profiles where id = p_user;
  if v_family is null then raise exception 'not_in_family'; end if;
  if p_role = 'member' and not exists (
       select 1 from public.profiles where family_id = v_family and role = 'admin' and id <> p_user) then
    raise exception 'last_admin';
  end if;
  update public.profiles set role = p_role where id = p_user;
  perform private.audit('member.role_' || p_role, 'user', p_user::text, jsonb_build_object('family_id', v_family));
end $$;

create or replace function public.founder_remove_member(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid;
begin
  perform private.require_founder();
  if p_user = private.founder_id() then raise exception 'founder_protected'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'reason_required'; end if;
  select family_id into v_family from public.profiles where id = p_user;
  if v_family is null then raise exception 'not_in_family'; end if;
  update public.profiles set family_id = null, role = 'member' where id = p_user;
  if exists (select 1 from public.profiles where family_id = v_family)
     and not exists (select 1 from public.profiles where family_id = v_family and role = 'admin') then
    update public.profiles set role = 'admin'
     where id = (select id from public.profiles where family_id = v_family order by created_at limit 1);
  end if;
  perform private.audit('member.removed', 'user', p_user::text, jsonb_build_object('family_id', v_family, 'reason', p_reason));
  perform private.audit('member.removed', 'family', v_family::text, jsonb_build_object('user_id', p_user, 'reason', p_reason));
end $$;

create or replace function public.founder_reports(p_status text default null)
returns table (id uuid, created_at timestamptz, category text, message text, status text, founder_note text,
               reporter_id uuid, reporter_name text, family_id uuid, family_name text, target_user uuid,
               target_name text, resolved_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_founder();
  return query
  select r.id, r.created_at, r.category, r.message, r.status, r.founder_note,
         r.reporter_id, (select display_name from public.profiles where id = r.reporter_id),
         r.family_id, (select name from public.families where id = r.family_id),
         r.target_user, (select display_name from public.profiles where id = r.target_user), r.resolved_at
    from public.reports r
   where p_status is null or p_status = '' or r.status = p_status
      or (p_status = 'pending' and r.status in ('open', 'in_progress'))
   order by (r.status in ('open', 'in_progress')) desc, r.created_at desc
   limit 200;
end $$;

create or replace function public.founder_update_report(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_founder();
  if p_status not in ('open', 'in_progress', 'resolved', 'rejected') then raise exception 'bad_status'; end if;
  update public.reports
     set status = p_status, founder_note = nullif(trim(coalesce(p_note, '')), ''),
         resolved_at = case when p_status in ('resolved', 'rejected') then now() end,
         resolved_by = case when p_status in ('resolved', 'rejected') then auth.uid() end
   where id = p_id;
  if not found then raise exception 'not_found'; end if;
  perform private.audit('report.' || p_status, 'report', p_id::text, jsonb_build_object('note', p_note));
end $$;

create or replace function public.founder_incidents(p_limit int default 100)
returns setof public.incidents
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_founder();
  return query select * from public.incidents order by at desc limit least(greatest(p_limit, 1), 500);
end $$;

create or replace function public.founder_audit(p_limit int default 100, p_before bigint default null)
returns setof public.audit_log
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_founder();
  return query select * from public.audit_log where p_before is null or id < p_before
                order by id desc limit least(greatest(p_limit, 1), 500);
end $$;

create or replace function public.founder_set_setting(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
begin
  perform private.require_founder();
  if p_key in ('signups_open', 'family_creation_open', 'assistant_enabled', 'group_calls_enabled')
     and jsonb_typeof(p_value) <> 'boolean' then raise exception 'bad_value'; end if;
  if p_key = 'announcement' and (jsonb_typeof(p_value) <> 'string' or length(p_value #>> '{}') > 300) then
    raise exception 'bad_value';
  end if;
  select value into v_old from public.platform_settings where key = p_key;
  if not found then raise exception 'bad_key'; end if;
  update public.platform_settings set value = p_value, updated_by = auth.uid(), updated_at = now() where key = p_key;
  perform private.audit('setting.changed', 'setting', p_key, jsonb_build_object('from', v_old, 'to', p_value));
end $$;

-- Journalise la consultation de l'espace fondateur (traçabilité des accès aux données des utilisateurs).
create or replace function public.founder_log_view(p_what text, p_target text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_founder();
  perform private.audit('view.' || left(p_what, 40), 'view', left(p_target, 100), '{}');
end $$;

-- ---------------------------------------------------------------- transfert du statut de fondateur

-- Étape 1 (fondateur, double authentification) : désigne un successeur. Valable 72 h.
create or replace function public.founder_transfer_start(p_to uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_founder();
  if p_to = auth.uid() then raise exception 'self_transfer'; end if;
  if not exists (select 1 from auth.users where id = p_to and email_confirmed_at is not null) then
    raise exception 'not_found';
  end if;
  if private.account_blocked(p_to) then raise exception 'target_suspended'; end if;
  update public.founder_transfers set status = 'cancelled', decided_at = now() where status = 'pending';
  insert into public.founder_transfers (from_user, to_user) values (auth.uid(), p_to) returning id into v_id;
  perform private.audit('founder.transfer_started', 'user', p_to::text,
    jsonb_build_object('email', (select email from auth.users where id = p_to)));
  return v_id;
end $$;

create or replace function public.founder_transfer_cancel() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_founder();
  update public.founder_transfers set status = 'cancelled', decided_at = now() where status = 'pending';
  perform private.audit('founder.transfer_cancelled', 'founder', null, '{}');
end $$;

-- Étape 2 (successeur, avec sa propre double authentification) : accepte. Le transfert est immédiat et définitif.
create or replace function public.founder_transfer_accept(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.founder_transfers;
begin
  select * into v from public.founder_transfers where id = p_id for update;
  if not found or v.to_user <> auth.uid() then raise exception 'not_found'; end if;
  if v.status <> 'pending' then raise exception 'not_pending'; end if;
  if v.expires_at <= now() then
    update public.founder_transfers set status = 'expired', decided_at = now() where id = p_id;
    raise exception 'expired';
  end if;
  if v.from_user <> private.founder_id() then raise exception 'stale_transfer'; end if;
  if not private.is_strong_session() then raise exception 'mfa_required'; end if;
  if private.account_blocked(auth.uid()) then raise exception 'target_suspended'; end if;
  update public.platform_founder set user_id = auth.uid(), since = now() where singleton;
  update public.founder_transfers set status = 'accepted', decided_at = now() where id = p_id;
  perform private.audit('founder.transfer_accepted', 'user', auth.uid()::text,
    jsonb_build_object('previous_founder', v.from_user));
end $$;

-- ---------------------------------------------------------------- droits d'exécution

revoke all on function private.founder_id(), private.is_founder(), private.is_strong_session(), private.require_founder(),
  private.account_blocked(uuid), private.family_blocked(uuid), private.setting(text),
  private.audit(text, text, text, jsonb) from public, anon;
-- Utilisée dans les règles de lecture : exécutable par les comptes connectés (elle ne révèle que « suis-je le fondateur »).
grant execute on function private.is_founder() to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'my_access_state()', 'submit_report(text, text, uuid)',
    'founder_overview()', 'founder_users(text, text, int, int)', 'founder_user(uuid)',
    'founder_set_account_status(uuid, text, text, timestamptz)', 'founder_delete_account(uuid, text, text)',
    'founder_families(text)', 'founder_family(uuid)', 'founder_set_family_status(uuid, text, text)',
    'founder_regenerate_invite(uuid)', 'founder_set_member_role(uuid, text)', 'founder_remove_member(uuid, text)',
    'founder_reports(text)', 'founder_update_report(uuid, text, text)', 'founder_incidents(int)',
    'founder_audit(int, bigint)', 'founder_set_setting(text, jsonb)', 'founder_log_view(text, text)',
    'founder_transfer_start(uuid)', 'founder_transfer_cancel()', 'founder_transfer_accept(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.signups_open() from public;
grant execute on function public.signups_open() to anon, authenticated;
revoke all on function public.report_incident(text, text, text, text, jsonb) from public;
grant execute on function public.report_incident(text, text, text, text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------- désignation du fondateur

-- Le compte qui a créé la plateforme et la « Famille Barry » (identifié par son adresse, vérifié avant migration).
insert into public.platform_founder (user_id)
select id from auth.users where id = '97b700de-12b4-4d78-b5a5-81137cb149d5' and email = 'barryamadoubobo439@gmail.com';
do $$
begin
  if not exists (select 1 from public.platform_founder) then
    raise exception 'founder_account_not_found';
  end if;
end $$;
insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, details)
values (null, null, 'founder.designated', 'user', '97b700de-12b4-4d78-b5a5-81137cb149d5',
        '{"by": "migration 20261222000000_founder_platform"}');
