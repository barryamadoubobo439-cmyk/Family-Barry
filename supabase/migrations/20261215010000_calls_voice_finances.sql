-- Family Barry v1 : appels audio/vidéo, messages vocaux, finances, notifications push.

-- ---------------------------------------------------------------- helpers

create or replace function private.is_family_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and family_id is not null
  )
$$;
revoke all on function private.is_family_admin() from public, anon;
grant execute on function private.is_family_admin() to authenticated;

-- ---------------------------------------------------------------- famille : monnaie

alter table public.families
  add column currency text not null default 'GNF' check (currency ~ '^[A-Z]{3}$');

-- ---------------------------------------------------------------- messages vocaux

alter table public.messages
  alter column body drop not null,
  drop constraint messages_body_check,
  add column audio_path text check (char_length(audio_path) <= 300),
  add column audio_duration_ms integer check (audio_duration_ms between 0 and 600000),
  add constraint messages_content_check check (
    (body is not null and char_length(body) between 1 and 2000)
    or (body is null and audio_path is not null)
  );

-- Le fichier audio doit être rangé dans le dossier de la famille.
drop policy "messages_insert" on public.messages;
create policy "messages_insert" on public.messages for insert to authenticated
  with check (
    family_id = (select private.my_family_id())
    and author_id = (select auth.uid())
    and (audio_path is null or audio_path like (select private.my_family_id())::text || '/%')
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice-messages', 'voice-messages', false, 10485760,
        array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a', 'audio/wav'])
on conflict (id) do nothing;

-- Chemin : <family_id>/<user_id>/<fichier>
create policy "voice_select" on storage.objects for select to authenticated
  using (bucket_id = 'voice-messages'
         and (storage.foldername(name))[1] = (select private.my_family_id())::text);
create policy "voice_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'voice-messages'
              and (storage.foldername(name))[1] = (select private.my_family_id())::text
              and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "voice_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'voice-messages'
         and (storage.foldername(name))[2] = (select auth.uid())::text);

-- ---------------------------------------------------------------- appels

create table public.calls (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  caller_id uuid references public.profiles(id) on delete set null default auth.uid(),
  callee_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('audio', 'video')),
  status text not null default 'ringing'
    check (status in ('ringing', 'active', 'ended', 'missed', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  check (caller_id is distinct from callee_id)
);
create index calls_family_id_created_at_idx on public.calls(family_id, created_at desc);
create index calls_caller_id_idx on public.calls(caller_id);
create index calls_callee_id_idx on public.calls(callee_id);

alter table public.calls enable row level security;

create policy "calls_select" on public.calls for select to authenticated
  using ((select auth.uid()) in (caller_id, callee_id));

create policy "calls_insert" on public.calls for insert to authenticated
  with check (
    family_id = (select private.my_family_id())
    and caller_id = (select auth.uid())
    and status = 'ringing'
    and exists (select 1 from public.profiles p
                where p.id = callee_id and p.family_id = (select private.my_family_id()))
  );

create policy "calls_update" on public.calls for update to authenticated
  using ((select auth.uid()) in (caller_id, callee_id))
  with check ((select auth.uid()) in (caller_id, callee_id));

revoke all on public.calls from anon;
revoke update on public.calls from authenticated;
grant update (status, answered_at, ended_at) on public.calls to authenticated;

alter publication supabase_realtime add table public.calls;

-- Canal de signalisation privé « call:<id> », réservé aux deux participants.
create policy "call_signaling_select" on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and exists (select 1 from public.calls c
                where 'call:' || c.id::text = (select realtime.topic())
                  and (select auth.uid()) in (c.caller_id, c.callee_id))
  );
create policy "call_signaling_insert" on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and exists (select 1 from public.calls c
                where 'call:' || c.id::text = (select realtime.topic())
                  and (select auth.uid()) in (c.caller_id, c.callee_id)
                  and c.status in ('ringing', 'active'))
  );

-- ---------------------------------------------------------------- finances

create table public.contributions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  amount_per_member bigint not null check (amount_per_member > 0),
  due_date date,
  notes text check (char_length(notes) <= 1000),
  archived boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index contributions_family_id_idx on public.contributions(family_id);
create index contributions_created_by_idx on public.contributions(created_by);

create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  amount bigint not null check (amount > 0),
  category text not null check (char_length(category) between 1 and 60),
  label text check (char_length(label) <= 200),
  occurred_on date not null default current_date,
  member_id uuid references public.profiles(id) on delete set null,
  contribution_id uuid references public.contributions(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (contribution_id is null or (kind = 'income' and member_id is not null))
);
create index finance_entries_family_id_occurred_on_idx on public.finance_entries(family_id, occurred_on desc);
create index finance_entries_member_id_idx on public.finance_entries(member_id);
create index finance_entries_contribution_id_idx on public.finance_entries(contribution_id);
create index finance_entries_created_by_idx on public.finance_entries(created_by);

alter table public.contributions enable row level security;
alter table public.finance_entries enable row level security;

-- Tous les membres consultent ; seuls les administrateurs écrivent.
do $$
declare t text;
begin
  foreach t in array array['contributions', 'finance_entries'] loop
    execute format('create policy %I on public.%I for select to authenticated using (family_id = (select private.my_family_id()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (family_id = (select private.my_family_id()) and (select private.is_family_admin()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (family_id = (select private.my_family_id()) and (select private.is_family_admin())) with check (family_id = (select private.my_family_id()) and (select private.is_family_admin()))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (family_id = (select private.my_family_id()) and (select private.is_family_admin()))', t || '_delete', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Totaux de la famille (s'exécute avec les droits de l'utilisateur : RLS appliquée).
create or replace function public.finance_summary()
returns table (total_income bigint, total_expense bigint, balance bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(sum(amount) filter (where kind = 'income'), 0)::bigint,
    coalesce(sum(amount) filter (where kind = 'expense'), 0)::bigint,
    coalesce(sum(case when kind = 'income' then amount else -amount end), 0)::bigint
  from public.finance_entries
  where family_id = (select private.my_family_id())
$$;
revoke execute on function public.finance_summary() from public, anon;
grant execute on function public.finance_summary() to authenticated;

-- ---------------------------------------------------------------- notifications push

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_id_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
create policy "push_own" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.push_subscriptions from anon;
