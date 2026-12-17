-- ==========================================================================
-- Proof: database schema and access rules for Supabase.
-- Run once: Supabase dashboard > SQL Editor > New query > paste all > Run.
-- Safe to run again; it only creates what is missing and refreshes the rules.
--
-- Who sees what
--   * The first person in the workspace becomes its owner.
--   * Everyone else gets in by invitation (from inside Proof).
--   * A brand's campaigns, files, comments and activity are visible only to
--     that brand's team. Open brands can be joined by anyone in the
--     workspace; invite-only brands need a team admin (or the owner).
-- ==========================================================================

-- ---------- People ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  name text not null default '',
  role text not null default '',
  color text not null default '#0071e3',
  avatar text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_owners (
  user_id uuid primary key references auth.users on delete cascade
);

-- ---------- Brands and their teams ----------
create table if not exists public.brands (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  open boolean not null default true,
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.brand_members (
  brand_id text not null references public.brands on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (brand_id, user_id)
);

-- ---------- Work inside a brand ----------
create table if not exists public.campaigns (
  id text primary key,
  brand_id text not null references public.brands on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
create table if not exists public.assets (like public.campaigns including all);
create table if not exists public.comments (like public.campaigns including all);
create table if not exists public.activity (like public.campaigns including all);
alter table public.activity add column if not exists at timestamptz not null default now();

alter table public.assets drop constraint if exists assets_brand_id_fkey;
alter table public.assets add constraint assets_brand_id_fkey foreign key (brand_id) references public.brands on delete cascade;
alter table public.comments drop constraint if exists comments_brand_id_fkey;
alter table public.comments add constraint comments_brand_id_fkey foreign key (brand_id) references public.brands on delete cascade;
alter table public.activity drop constraint if exists activity_brand_id_fkey;
alter table public.activity add constraint activity_brand_id_fkey foreign key (brand_id) references public.brands on delete cascade;

create index if not exists campaigns_brand on public.campaigns (brand_id);
create index if not exists assets_brand on public.assets (brand_id);
create index if not exists comments_brand on public.comments (brand_id);
create index if not exists activity_brand_at on public.activity (brand_id, at desc);
create index if not exists members_user on public.brand_members (user_id);

-- ---------- Each person's private settings ----------
create table if not exists public.prefs (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  data jsonb not null default '{}'::jsonb
);

-- ---------- Helpers (security definer, so rules don't recurse) ----------
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_owners where user_id = auth.uid())
$$;

create or replace function public.is_member(b text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from brand_members where brand_id = b and user_id = auth.uid())
$$;

create or replace function public.is_admin(b text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_owner() or exists (select 1 from brand_members where brand_id = b and user_id = auth.uid() and role = 'admin')
$$;

create or replace function public.team_empty(b text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from brand_members where brand_id = b)
$$;

create or replace function public.can_join(b text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from brands where id = b and open)
      or not exists (select 1 from brand_members where brand_id = b)
$$;

-- New account: create the profile; the very first account owns the workspace.
create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'name', ''))
  on conflict (id) do nothing;
  if not exists (select 1 from workspace_owners) then
    insert into workspace_owners (user_id) values (new.id);
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.on_new_user();

-- Whoever creates a brand is its first admin.
create or replace function public.on_new_brand() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    insert into brand_members (brand_id, user_id, role) values (new.id, auth.uid(), 'admin')
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists on_brand_created on public.brands;
create trigger on_brand_created after insert on public.brands
  for each row execute function public.on_new_brand();

-- Keep updated_at / updated_by honest.
create or replace function public.touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if tg_table_name <> 'brands' then new.updated_by := auth.uid(); end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['brands', 'campaigns', 'assets', 'comments', 'activity'] loop
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch()', t);
  end loop;
end $$;

-- ---------- Row level security ----------
alter table public.profiles enable row level security;
alter table public.workspace_owners enable row level security;
alter table public.brands enable row level security;
alter table public.brand_members enable row level security;
alter table public.campaigns enable row level security;
alter table public.assets enable row level security;
alter table public.comments enable row level security;
alter table public.activity enable row level security;
alter table public.prefs enable row level security;

drop policy if exists "profiles: workspace reads" on public.profiles;
create policy "profiles: workspace reads" on public.profiles for select to authenticated using (true);
drop policy if exists "profiles: edit your own" on public.profiles;
create policy "profiles: edit your own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- Email is set from the sign-in account only, so nobody can claim someone else's invitations.
revoke insert, update on public.profiles from authenticated, anon;
grant update (name, role, color, avatar, updated_at) on public.profiles to authenticated;

drop policy if exists "owners: workspace reads" on public.workspace_owners;
create policy "owners: workspace reads" on public.workspace_owners for select to authenticated using (true);

drop policy if exists "brands: team or open" on public.brands;
create policy "brands: team or open" on public.brands for select to authenticated
  using (open or public.is_member(id) or public.is_owner());
drop policy if exists "brands: anyone creates" on public.brands;
create policy "brands: anyone creates" on public.brands for insert to authenticated with check (true);
drop policy if exists "brands: team edits" on public.brands;
create policy "brands: team edits" on public.brands for update to authenticated
  using (public.is_member(id) or public.is_owner()) with check (public.is_member(id) or public.is_owner());
drop policy if exists "brands: admins delete" on public.brands;
create policy "brands: admins delete" on public.brands for delete to authenticated using (public.is_admin(id));

drop policy if exists "members: visible to team" on public.brand_members;
create policy "members: visible to team" on public.brand_members for select to authenticated
  using (user_id = auth.uid() or public.is_member(brand_id) or public.is_owner()
         or exists (select 1 from public.brands b where b.id = brand_id and b.open));
drop policy if exists "members: join or add" on public.brand_members;
create policy "members: join or add" on public.brand_members for insert to authenticated
  with check (public.is_admin(brand_id)
              or (user_id = auth.uid() and public.can_join(brand_id)
                  and (role = 'member' or public.team_empty(brand_id))));
drop policy if exists "members: admins change roles" on public.brand_members;
create policy "members: admins change roles" on public.brand_members for update to authenticated
  using (public.is_admin(brand_id)) with check (public.is_admin(brand_id));
drop policy if exists "members: leave or remove" on public.brand_members;
create policy "members: leave or remove" on public.brand_members for delete to authenticated
  using (user_id = auth.uid() or public.is_admin(brand_id));

do $$ declare t text; begin
  foreach t in array array['campaigns', 'assets', 'comments', 'activity'] loop
    execute format('drop policy if exists "team only" on public.%I', t);
    execute format('create policy "team only" on public.%I for all to authenticated using (public.is_member(brand_id)) with check (public.is_member(brand_id))', t);
  end loop;
end $$;

drop policy if exists "prefs: your own" on public.prefs;
create policy "prefs: your own" on public.prefs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Files: private bucket, one folder per brand ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('designs', 'designs', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "designs: team reads" on storage.objects;
create policy "designs: team reads" on storage.objects for select to authenticated
  using (bucket_id = 'designs' and public.is_member((storage.foldername(name))[1]));
drop policy if exists "designs: team uploads" on storage.objects;
create policy "designs: team uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'designs' and public.is_member((storage.foldername(name))[1]));
drop policy if exists "designs: team deletes" on storage.objects;
create policy "designs: team deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'designs' and public.is_member((storage.foldername(name))[1]));

-- ---------- Live updates ----------
alter table public.brands replica identity full;
alter table public.brand_members replica identity full;
alter table public.campaigns replica identity full;
alter table public.assets replica identity full;
alter table public.comments replica identity full;
alter table public.activity replica identity full;
alter table public.profiles replica identity full;
alter table public.prefs replica identity full;
do $$ declare t text; begin
  foreach t in array array['brands', 'brand_members', 'campaigns', 'assets', 'comments', 'activity', 'profiles', 'prefs'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ==========================================================================
-- Added after launch (already applied to the live project):
--   proof_workspace_gate_and_links, proof_lock_down_functions
-- workspace_people (who's been let in), tickets (one-time links, server only),
-- every rule also requires in_workspace(), and helper functions are no longer
-- callable by signed-out visitors. See the project's migration history.
-- ==========================================================================

-- proof_grant_signed_in_access (applied Dec 16): this project does not grant table
-- access automatically, so signed-in people need it explicitly. Row rules still decide
-- what each person sees.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.activity, public.assets, public.brand_members, public.brands,
  public.campaigns, public.comments, public.prefs, public.profiles, public.workspace_people to authenticated;
grant select on public.workspace_owners to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on public.tickets from anon, authenticated;

-- Applied 2026-12-16 as migrations:
--   proof_grant_server_access: the server function (service_role) gets table access; this project grants none by default.
--   proof_owner_only_brands_invite_only_teams: only the owner creates or deletes brands; teammates see only their
--   brands; only a brand's admins (or the owner) add people; brands.open is now always false.
-- Applied 2026-12-17 as migration client_role_view_comment_download:
--   brand_members.role may be 'client'. New is_editor(brand) = owner, or on the team and not a client.
--   campaigns and assets: the team reads; only editors insert, update or delete.
--   brands: only editors (or the owner) update. storage 'designs': the team reads; only editors upload or delete.
--   comments and activity stay open to the whole team, so clients can comment.
