-- Family Barry : schéma initial
-- Chaque utilisateur appartient au plus à une famille. Toutes les données
-- d'une famille ne sont visibles que par ses membres (Row Level Security).

-- Fonctions internes, non exposées par l'API.
create schema if not exists private;

-- ---------------------------------------------------------------- tables

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  invite_code text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  family_id uuid references public.families(id) on delete set null,
  role text not null default 'member' check (role in ('admin', 'member')),
  created_at timestamptz not null default now()
);
create index profiles_family_id_idx on public.profiles(family_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  assigned_to uuid references public.profiles(id) on delete set null,
  due_date date,
  done boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index tasks_family_id_idx on public.tasks(family_id);
create index tasks_assigned_to_idx on public.tasks(assigned_to);
create index tasks_created_by_idx on public.tasks(created_by);

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  quantity text check (char_length(quantity) <= 40),
  bought boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index shopping_items_family_id_idx on public.shopping_items(family_id);
create index shopping_items_created_by_idx on public.shopping_items(created_by);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  starts_at timestamptz not null,
  location text check (char_length(location) <= 200),
  description text check (char_length(description) <= 2000),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index events_family_id_starts_at_idx on public.events(family_id, starts_at);
create index events_created_by_idx on public.events(created_by);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null default auth.uid(),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_family_id_created_at_idx on public.messages(family_id, created_at desc);
create index messages_author_id_idx on public.messages(author_id);

-- ---------------------------------------------------------------- helpers

create or replace function private.my_family_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select family_id from public.profiles where id = (select auth.uid())
$$;

create or replace function private.new_invite_code()
returns text
language plpgsql
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.families where invite_code = code);
  end loop;
  return code;
end;
$$;

grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on function private.my_family_id() to authenticated;

-- Profil créé automatiquement à l'inscription.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1), ''), 60)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------- RPC

create or replace function public.create_family(family_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  fid uuid;
begin
  if uid is null then raise exception 'Non connecté'; end if;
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

create or replace function public.join_family(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  fid uuid;
begin
  if uid is null then raise exception 'Non connecté'; end if;
  if (select family_id from public.profiles where id = uid) is not null then
    raise exception 'Vous faites déjà partie d''une famille';
  end if;
  select id into fid from public.families where invite_code = upper(trim(code));
  if fid is null then raise exception 'Code d''invitation invalide'; end if;
  update public.profiles set family_id = fid, role = 'member' where id = uid;
  return fid;
end;
$$;

create or replace function public.leave_family()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  fid uuid;
begin
  if uid is null then raise exception 'Non connecté'; end if;
  select family_id into fid from public.profiles where id = uid;
  if fid is null then return; end if;
  update public.profiles set family_id = null, role = 'member' where id = uid;
  -- Si plus aucun membre, la famille et ses données sont supprimées.
  if not exists (select 1 from public.profiles where family_id = fid) then
    delete from public.families where id = fid;
  -- Sinon, s'il ne reste aucun admin, le plus ancien membre le devient.
  elsif not exists (select 1 from public.profiles where family_id = fid and role = 'admin') then
    update public.profiles set role = 'admin'
    where id = (select id from public.profiles where family_id = fid order by created_at limit 1);
  end if;
end;
$$;

create or replace function public.regenerate_invite_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  fid uuid;
  new_code text;
begin
  select family_id into fid from public.profiles where id = uid and role = 'admin';
  if fid is null then raise exception 'Réservé aux administrateurs de la famille'; end if;
  new_code := private.new_invite_code();
  update public.families set invite_code = new_code where id = fid;
  return new_code;
end;
$$;

revoke execute on function public.create_family(text), public.join_family(text),
  public.leave_family(), public.regenerate_invite_code() from public, anon;
grant execute on function public.create_family(text), public.join_family(text),
  public.leave_family(), public.regenerate_invite_code() to authenticated;

-- ---------------------------------------------------------------- RLS

alter table public.families enable row level security;
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.shopping_items enable row level security;
alter table public.events enable row level security;
alter table public.messages enable row level security;

-- Familles : lecture par les membres, renommage par un admin.
create policy "families_select" on public.families for select to authenticated
  using (id = (select private.my_family_id()));
create policy "families_update" on public.families for update to authenticated
  using (id = (select private.my_family_id())
         and exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin'))
  with check (id = (select private.my_family_id()));
revoke insert, update, delete on public.families from anon, authenticated;
grant update (name) on public.families to authenticated;

-- Profils : chacun voit les membres de sa famille et modifie uniquement son nom.
create policy "profiles_select" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or family_id = (select private.my_family_id()));
create policy "profiles_update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name) on public.profiles to authenticated;

-- Données familiales : accès complet pour les membres de la famille.
do $$
declare t text;
begin
  foreach t in array array['tasks', 'shopping_items', 'events', 'messages'] loop
    execute format('create policy %I on public.%I for select to authenticated using (family_id = (select private.my_family_id()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (family_id = (select private.my_family_id()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (family_id = (select private.my_family_id())) with check (family_id = (select private.my_family_id()))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (family_id = (select private.my_family_id()))', t || '_delete', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Messages : seul l'auteur peut modifier ou supprimer son message.
drop policy "messages_update" on public.messages;
drop policy "messages_delete" on public.messages;
create policy "messages_update" on public.messages for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()) and family_id = (select private.my_family_id()));
create policy "messages_delete" on public.messages for delete to authenticated
  using (author_id = (select auth.uid()) and family_id = (select private.my_family_id()));
-- Un message est toujours signé par son auteur réel.
drop policy "messages_insert" on public.messages;
create policy "messages_insert" on public.messages for insert to authenticated
  with check (family_id = (select private.my_family_id()) and author_id = (select auth.uid()));

revoke all on public.families, public.profiles from anon;
