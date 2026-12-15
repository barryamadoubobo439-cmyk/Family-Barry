-- =============================================================================
-- Family Barry : réunions familiales (appels de groupe) en connexion directe.
-- =============================================================================
-- Les réunions n'utilisent plus Cloudflare RealtimeKit : chaque participant est relié
-- directement aux autres (WebRTC, comme les appels à deux), la signalisation passe par
-- un canal Supabase Realtime privé « meet:<id> ». Aucun coût à la minute.
--
-- Les tables existantes (group_calls, group_call_invites, group_call_attendance) sont
-- réutilisées telles quelles ; aucune donnée n'est supprimée.
-- =============================================================================

-- Rejoindre : tout membre de la famille peut rejoindre une réunion en cours
-- (l'invitation sert à faire sonner les téléphones). Plus besoin de réunion Cloudflare.
create or replace function public.gc_reserve_attendance(p_call uuid)
returns table (attendance_id uuid, previous_participants text[], meeting_id text, kind text)
language plpgsql security definer set search_path = '' as $$
declare
  v_call public.group_calls;
  v_others int;
  v_id uuid;
begin
  select * into v_call from public.group_calls where id = p_call for update;
  if not found or v_call.family_id is distinct from private.my_family_id() then
    raise exception 'not_found';
  end if;
  if v_call.status <> 'active' then raise exception 'call_ended'; end if;

  select count(distinct a.user_id) into v_others
    from public.group_call_attendance a
   where a.call_id = p_call and a.left_at is null and a.user_id <> auth.uid()
     and a.last_seen_at >= now() - private.gc_stale_interval();
  if v_others + 1 > v_call.max_participants then raise exception 'call_full'; end if;

  -- Une seule connexion par personne : l'ancienne (autre onglet, rechargement) est fermée.
  update public.group_call_attendance
     set left_at = now(), left_reason = 'rejoined'
   where call_id = p_call and user_id = auth.uid() and left_at is null;

  insert into public.group_call_attendance (call_id, family_id, user_id, kind)
  values (p_call, v_call.family_id, auth.uid(), v_call.kind)
  returning id into v_id;

  return query select v_id, '{}'::text[], v_call.rtk_meeting_id, v_call.kind;
end $$;

-- Invite d'autres membres pendant la réunion (fait sonner leur téléphone).
-- Réservé aux personnes connectées à la réunion. Renvoie les personnes réellement invitées.
create or replace function public.gc_invite(p_call uuid, p_users uuid[])
returns setof uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_call public.group_calls;
begin
  select * into v_call from public.group_calls where id = p_call;
  if not found or v_call.family_id is distinct from private.my_family_id() then
    raise exception 'not_found';
  end if;
  if v_call.status <> 'active' then raise exception 'call_ended'; end if;
  if not exists (
    select 1 from public.group_call_attendance a
     where a.call_id = p_call and a.user_id = auth.uid() and a.left_at is null
  ) then
    raise exception 'not_in_call';
  end if;

  -- Supprimer puis recréer : l'insertion déclenche la sonnerie en temps réel, même pour un rappel.
  delete from public.group_call_invites i
   where i.call_id = p_call and i.user_id = any (p_users);

  return query
  with ins as (
    insert into public.group_call_invites (call_id, user_id, family_id)
    select p_call, p.id, v_call.family_id
      from public.profiles p
     where p.id = any (p_users) and p.family_id = v_call.family_id and p.id <> auth.uid()
    returning group_call_invites.user_id
  )
  select ins.user_id from ins;
end $$;

revoke all on function public.gc_invite(uuid, uuid[]) from public, anon;
grant execute on function public.gc_invite(uuid, uuid[]) to authenticated;

-- Canal de signalisation privé « meet:<id> » : membres de la famille, réunion en cours.
create policy "meet_signaling_select" on realtime.messages for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and exists (select 1 from public.group_calls c
                where 'meet:' || c.id::text = (select realtime.topic())
                  and c.family_id = (select private.my_family_id())
                  and c.status = 'active')
  );
create policy "meet_signaling_insert" on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and exists (select 1 from public.group_calls c
                where 'meet:' || c.id::text = (select realtime.topic())
                  and c.family_id = (select private.my_family_id())
                  and c.status = 'active')
  );
