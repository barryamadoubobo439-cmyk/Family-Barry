-- =============================================================================
-- Family Barry : appels de groupe (Cloudflare RealtimeKit) et compteur de quota
-- =============================================================================
-- Les appels à deux restent en WebRTC direct (aucune minute RealtimeKit consommée).
-- Les appels de groupe passent par RealtimeKit, facturé en « minutes-participants » :
-- chaque participant connecté compte pour une minute par minute d'appel.
--
-- Le registre `group_call_attendance` enregistre chaque connexion (de la demande
-- de jeton jusqu'au départ). Il sert de compteur, en se trompant toujours dans le
-- sens prudent (il compte un peu plus que Cloudflare, jamais moins).
--
-- Les écritures passent uniquement par des fonctions SECURITY DEFINER qui vérifient
-- l'appartenance à la famille ; aucune politique d'écriture directe n'est ouverte.
-- =============================================================================

-- --- Tables ------------------------------------------------------------------

create table public.group_calls (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('audio', 'video')),
  max_participants int not null check (max_participants between 2 and 100),
  rtk_meeting_id text,
  status text not null default 'active' check (status in ('active', 'ended')),
  ended_reason text,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index group_calls_family_idx on public.group_calls (family_id, created_at desc);
create index group_calls_active_idx on public.group_calls (status) where status = 'active';

create table public.group_call_invites (
  call_id uuid not null references public.group_calls (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (call_id, user_id)
);
create index group_call_invites_user_idx on public.group_call_invites (user_id, created_at desc);

create table public.group_call_attendance (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.group_calls (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('audio', 'video')),
  rtk_participant_id text,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  left_at timestamptz,
  left_reason text
);
create index group_call_attendance_open_idx on public.group_call_attendance (call_id) where left_at is null;
create index group_call_attendance_month_idx on public.group_call_attendance (joined_at);

-- Alertes de quota déjà envoyées (une seule fois par mois, par type et par niveau).
create table public.rtk_alerts (
  month date not null,
  pool text not null check (pool in ('audio', 'video')),
  level text not null check (level in ('warning', 'limit')),
  sent_at timestamptz not null default now(),
  primary key (month, pool, level)
);

-- Dernier relevé de consommation donné par l'API Cloudflare (tous types confondus).
create table public.rtk_cloudflare_usage (
  month date primary key,
  total_minutes numeric not null default 0,
  fetched_at timestamptz not null default now()
);

alter table public.group_calls enable row level security;
alter table public.group_call_invites enable row level security;
alter table public.group_call_attendance enable row level security;
alter table public.rtk_alerts enable row level security;
alter table public.rtk_cloudflare_usage enable row level security;

-- Lecture : membres de la famille uniquement. Aucune écriture directe.
create policy group_calls_select on public.group_calls
  for select to authenticated using (family_id = (select private.my_family_id()));
create policy group_call_invites_select on public.group_call_invites
  for select to authenticated using (family_id = (select private.my_family_id()));
create policy group_call_attendance_select on public.group_call_attendance
  for select to authenticated using (family_id = (select private.my_family_id()));
create policy rtk_cloudflare_usage_select on public.rtk_cloudflare_usage
  for select to authenticated using ((select private.is_family_admin()));

revoke insert, update, delete on public.group_calls, public.group_call_invites,
  public.group_call_attendance, public.rtk_alerts, public.rtk_cloudflare_usage from anon, authenticated;

-- Invitations et appels en temps réel (sonnerie des appels de groupe).
alter publication supabase_realtime add table public.group_call_invites;
alter publication supabase_realtime add table public.group_calls;

-- --- Constantes --------------------------------------------------------------

-- Une connexion sans signe de vie depuis ce délai est considérée comme partie.
create or replace function private.gc_stale_interval() returns interval
language sql immutable as $$ select interval '75 seconds' $$;

-- Durée maximale d'un appel de groupe (protection contre les appels oubliés).
create or replace function private.gc_max_duration(p_kind text) returns interval
language sql immutable as $$
  select case when p_kind = 'video' then interval '90 minutes' else interval '180 minutes' end
$$;

-- --- Fonctions ---------------------------------------------------------------

-- Crée un appel de groupe et ses invitations. Renvoie l'identifiant de l'appel.
create or replace function public.gc_create(p_kind text, p_max int, p_invitees uuid[])
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.my_family_id();
  v_id uuid;
  v_count int;
begin
  if v_family is null then raise exception 'not_in_family'; end if;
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

-- Associe la réunion Cloudflare à l'appel (par son créateur, une seule fois).
create or replace function public.gc_set_meeting(p_call uuid, p_meeting text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.group_calls
     set rtk_meeting_id = p_meeting
   where id = p_call and created_by = auth.uid() and rtk_meeting_id is null;
  if not found then raise exception 'not_allowed'; end if;
end $$;

-- Réserve une place dans l'appel (avant la création du participant Cloudflare).
-- Ferme les éventuelles connexions précédentes de la même personne et renvoie
-- leurs identifiants Cloudflare pour qu'elles soient expulsées.
create or replace function public.gc_reserve_attendance(p_call uuid)
returns table (attendance_id uuid, previous_participants text[], meeting_id text, kind text)
language plpgsql security definer set search_path = '' as $$
declare
  v_call public.group_calls;
  v_others int;
  v_prev text[];
  v_id uuid;
begin
  select * into v_call from public.group_calls where id = p_call for update;
  if not found or v_call.family_id is distinct from private.my_family_id() then
    raise exception 'not_found';
  end if;
  if v_call.status <> 'active' or v_call.rtk_meeting_id is null then raise exception 'call_ended'; end if;
  if v_call.created_by <> auth.uid() and not exists (
    select 1 from public.group_call_invites where call_id = p_call and user_id = auth.uid()
  ) then
    raise exception 'not_invited';
  end if;

  select count(distinct a.user_id) into v_others
    from public.group_call_attendance a
   where a.call_id = p_call and a.left_at is null and a.user_id <> auth.uid();
  if v_others + 1 > v_call.max_participants then raise exception 'call_full'; end if;

  with closed as (
    update public.group_call_attendance
       set left_at = now(), left_reason = 'rejoined'
     where call_id = p_call and user_id = auth.uid() and left_at is null
    returning rtk_participant_id
  )
  select coalesce(array_agg(rtk_participant_id) filter (where rtk_participant_id is not null), '{}')
    into v_prev from closed;

  insert into public.group_call_attendance (call_id, family_id, user_id, kind)
  values (p_call, v_call.family_id, auth.uid(), v_call.kind)
  returning id into v_id;

  return query select v_id, v_prev, v_call.rtk_meeting_id, v_call.kind;
end $$;

-- Enregistre l'identifiant du participant Cloudflare de sa propre connexion.
create or replace function public.gc_attach_participant(p_attendance uuid, p_participant text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.group_call_attendance
     set rtk_participant_id = p_participant, last_seen_at = now()
   where id = p_attendance and user_id = auth.uid() and rtk_participant_id is null and left_at is null;
  if not found then raise exception 'not_allowed'; end if;
end $$;

-- Signe de vie de sa propre connexion. Renvoie 'active' ou 'ended'.
create or replace function public.gc_heartbeat(p_attendance uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
begin
  update public.group_call_attendance a
     set last_seen_at = now()
   where a.id = p_attendance and a.user_id = auth.uid() and a.left_at is null;
  if not found then return 'ended'; end if;
  select c.status into v_status
    from public.group_calls c
    join public.group_call_attendance a on a.call_id = c.id
   where a.id = p_attendance;
  return coalesce(v_status, 'ended');
end $$;

-- Termine sa propre connexion. Renvoie la réunion et le participant à expulser.
create or replace function public.gc_close_attendance(p_attendance uuid, p_reason text)
returns table (meeting_id text, participant_id text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with closed as (
    update public.group_call_attendance a
       set left_at = now(), left_reason = left(coalesce(p_reason, 'left'), 40)
     where a.id = p_attendance and a.user_id = auth.uid() and a.left_at is null
    returning a.call_id, a.rtk_participant_id
  )
  select c.rtk_meeting_id, closed.rtk_participant_id
    from closed join public.group_calls c on c.id = closed.call_id;
end $$;

-- Termine l'appel pour tout le monde (créateur ou administrateur de la famille).
create or replace function public.gc_end_call(p_call uuid, p_reason text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_meeting text;
begin
  update public.group_calls c
     set status = 'ended', ended_at = now(), ended_reason = left(coalesce(p_reason, 'ended'), 40)
   where c.id = p_call and c.status = 'active'
     and c.family_id = private.my_family_id()
     and (c.created_by = auth.uid() or private.is_family_admin())
  returning c.rtk_meeting_id into v_meeting;
  if not found then return null; end if;
  update public.group_call_attendance
     set left_at = now(), left_reason = 'call_ended'
   where call_id = p_call and left_at is null;
  return v_meeting;
end $$;

-- Ménage automatique (appelé par le serveur à chaque activité et par une tâche planifiée) :
--  1. ferme les connexions sans signe de vie ;
--  2. termine les appels trop longs ;
--  3. termine les appels où plus personne n'est connecté.
-- Renvoie ce qu'il faut expulser ou désactiver côté Cloudflare.
create or replace function public.gc_sweep()
returns table (action text, meeting_id text, participant_id text)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'not_allowed';
  end if;

  return query
  with stale as (
    update public.group_call_attendance a
       set left_at = now(), left_reason = 'stale'
     where a.left_at is null and a.last_seen_at < now() - private.gc_stale_interval()
    returning a.call_id, a.rtk_participant_id
  ),
  too_long as (
    update public.group_calls c
       set status = 'ended', ended_at = now(), ended_reason = 'max_duration'
     where c.status = 'active' and c.created_at < now() - private.gc_max_duration(c.kind)
    returning c.id, c.rtk_meeting_id
  ),
  too_long_att as (
    update public.group_call_attendance a
       set left_at = now(), left_reason = 'call_ended'
     where a.left_at is null and a.call_id in (select id from too_long)
    returning a.call_id
  ),
  empty as (
    update public.group_calls c
       set status = 'ended', ended_at = now(), ended_reason = 'empty'
     where c.status = 'active'
       and c.created_at < now() - interval '90 seconds'
       and c.id not in (select id from too_long)
       and not exists (
         select 1 from public.group_call_attendance a
          -- (les CTE voient tous le même instantané : on ignore ici les connexions
          --  que « stale » vient de fermer en ne gardant que celles encore vivantes)
          where a.call_id = c.id and a.left_at is null
            and a.last_seen_at >= now() - private.gc_stale_interval()
       )
    returning c.id, c.rtk_meeting_id
  )
  select 'kick'::text, c.rtk_meeting_id, s.rtk_participant_id
    from stale s join public.group_calls c on c.id = s.call_id
   where s.rtk_participant_id is not null and c.rtk_meeting_id is not null
  union all
  select 'deactivate'::text, t.rtk_meeting_id, null from too_long t where t.rtk_meeting_id is not null
  union all
  select 'deactivate'::text, e.rtk_meeting_id, null from empty e where e.rtk_meeting_id is not null;
end $$;

-- Consommation du mois (toutes familles confondues : le quota Cloudflare est global).
-- Les connexions encore ouvertes comptent jusqu'à maintenant.
create or replace function public.rtk_usage(p_month_start timestamptz)
returns table (audio_seconds numeric, video_seconds numeric, audio_open int, video_open int)
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select p_month_start as s, (p_month_start + interval '1 month') as e
  ),
  rows as (
    select a.kind,
           greatest(0, extract(epoch from (
             least(coalesce(a.left_at, now()), b.e) - greatest(a.joined_at, b.s)
           ))) as secs,
           (a.left_at is null) as open
      from public.group_call_attendance a, bounds b
     where a.joined_at < b.e and coalesce(a.left_at, now()) > b.s
  )
  select coalesce(sum(secs) filter (where kind = 'audio'), 0),
         coalesce(sum(secs) filter (where kind = 'video'), 0),
         (count(*) filter (where kind = 'audio' and open))::int,
         (count(*) filter (where kind = 'video' and open))::int
    from rows
$$;

-- Marque une alerte comme envoyée. Renvoie true si elle ne l'avait pas encore été.
create or replace function public.rtk_alert_once(p_month date, p_pool text, p_level text)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  insert into public.rtk_alerts (month, pool, level) values (p_month, p_pool, p_level)
  on conflict do nothing;
  return found;
end $$;

-- Enregistre le relevé Cloudflare (administrateurs ; la valeur ne peut que monter).
create or replace function public.rtk_set_cloudflare_usage(p_month date, p_minutes numeric)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_family_admin() then raise exception 'not_allowed'; end if;
  insert into public.rtk_cloudflare_usage (month, total_minutes, fetched_at)
  values (p_month, greatest(p_minutes, 0), now())
  on conflict (month) do update
    set total_minutes = greatest(public.rtk_cloudflare_usage.total_minutes, excluded.total_minutes),
        fetched_at = now();
end $$;

-- Lecture du relevé Cloudflare pour le calcul du quota (tous les membres).
create or replace function public.rtk_cloudflare_total(p_month date)
returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select total_minutes from public.rtk_cloudflare_usage where month = p_month), 0)
$$;

revoke all on function public.gc_create(text, int, uuid[]) from public, anon;
revoke all on function public.gc_set_meeting(uuid, text) from public, anon;
revoke all on function public.gc_reserve_attendance(uuid) from public, anon;
revoke all on function public.gc_attach_participant(uuid, text) from public, anon;
revoke all on function public.gc_heartbeat(uuid) from public, anon;
revoke all on function public.gc_close_attendance(uuid, text) from public, anon;
revoke all on function public.gc_end_call(uuid, text) from public, anon;
revoke all on function public.gc_sweep() from public, anon;
revoke all on function public.rtk_usage(timestamptz) from public, anon;
revoke all on function public.rtk_alert_once(date, text, text) from public, anon;
revoke all on function public.rtk_set_cloudflare_usage(date, numeric) from public, anon;
revoke all on function public.rtk_cloudflare_total(date) from public, anon;

grant execute on function public.gc_create(text, int, uuid[]) to authenticated;
grant execute on function public.gc_set_meeting(uuid, text) to authenticated;
grant execute on function public.gc_reserve_attendance(uuid) to authenticated;
grant execute on function public.gc_attach_participant(uuid, text) to authenticated;
grant execute on function public.gc_heartbeat(uuid) to authenticated;
grant execute on function public.gc_close_attendance(uuid, text) to authenticated;
grant execute on function public.gc_end_call(uuid, text) to authenticated;
grant execute on function public.gc_sweep() to authenticated, service_role;
grant execute on function public.rtk_usage(timestamptz) to authenticated, service_role;
grant execute on function public.rtk_alert_once(date, text, text) to authenticated;
grant execute on function public.rtk_set_cloudflare_usage(date, numeric) to authenticated;
grant execute on function public.rtk_cloudflare_total(date) to authenticated, service_role;

-- Coupe les appels de groupe en cours d'un type pour la famille de l'appelant
-- (utilisé par le serveur quand le quota est atteint). Renvoie les réunions à désactiver.
create or replace function public.gc_quota_stop(p_kind text)
returns table (meeting_id text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with ended as (
    update public.group_calls c
       set status = 'ended', ended_at = now(), ended_reason = 'quota'
     where c.status = 'active' and c.kind = p_kind and c.family_id = private.my_family_id()
    returning c.id, c.rtk_meeting_id
  ), closed as (
    update public.group_call_attendance a
       set left_at = now(), left_reason = 'quota'
     where a.left_at is null and a.call_id in (select id from ended)
    returning a.id
  )
  select e.rtk_meeting_id from ended e where e.rtk_meeting_id is not null;
end $$;
revoke all on function public.gc_quota_stop(text) from public, anon;
grant execute on function public.gc_quota_stop(text) to authenticated;
