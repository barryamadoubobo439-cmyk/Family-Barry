-- Assistant IA Family Barry : journal des demandes (compteur mensuel, coût) et des opérations confirmées.

create table public.assistant_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null default auth.uid(),
  kind text not null check (kind in ('request', 'confirm')),
  transcript text check (char_length(transcript) <= 2000),
  action text check (char_length(action) <= 40),
  entry_id uuid,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cache_read_tokens integer not null default 0 check (cache_read_tokens >= 0),
  created_at timestamptz not null default now()
);
create index assistant_events_family_created_idx on public.assistant_events(family_id, created_at desc);
create index assistant_events_user_created_idx on public.assistant_events(user_id, created_at desc);

alter table public.assistant_events enable row level security;

-- Chacun n'ajoute que ses propres lignes, dans sa famille. Une confirmation exige d'être administrateur.
create policy assistant_events_insert on public.assistant_events for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and family_id = (select private.my_family_id())
    and (kind = 'request' or (select private.is_family_admin()))
  );
-- Seuls les administrateurs consultent le journal de la famille.
create policy assistant_events_select on public.assistant_events for select to authenticated
  using (family_id = (select private.my_family_id()) and (select private.is_family_admin()));
revoke all on public.assistant_events from anon;
revoke update, delete on public.assistant_events from authenticated;

-- Nombre de demandes de la famille et de l'utilisateur depuis p_since (lisible par tous les membres,
-- sans exposer le journal lui-même).
create or replace function public.assistant_usage(p_since timestamptz)
returns table (family_requests bigint, my_requests_last_minute bigint, input_tokens bigint, output_tokens bigint, cache_read_tokens bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(*) filter (where kind = 'request')::bigint,
    count(*) filter (where kind = 'request' and user_id = (select auth.uid()) and created_at > now() - interval '1 minute')::bigint,
    coalesce(sum(e.input_tokens), 0)::bigint,
    coalesce(sum(e.output_tokens), 0)::bigint,
    coalesce(sum(e.cache_read_tokens), 0)::bigint
  from public.assistant_events e
  where e.family_id = (select private.my_family_id())
    and e.created_at >= p_since
$$;
revoke execute on function public.assistant_usage(timestamptz) from public, anon;
grant execute on function public.assistant_usage(timestamptz) to authenticated;
