-- Gym check-in app. Lives beside Learn 3D in the same Supabase project,
-- so every object here is prefixed gym_ and the photos have their own bucket.

create table public.gym_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  created_at timestamptz not null default now()
);

create table public.gym_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.gym_group_members (
  group_id uuid not null references public.gym_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  color text not null default 'blue' check (color in ('blue','amber','green','red','zinc','violet','teal','pink')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index gym_group_members_user_idx on public.gym_group_members(user_id);

create table public.gym_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  local_date date not null,
  checked_at timestamptz not null default now(),
  photo_path text not null,
  note text check (note is null or char_length(note) <= 140),
  unique (user_id, local_date)
);
create index gym_checkins_date_idx on public.gym_checkins(local_date);

create table public.gym_inbody (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  measured_on date not null,
  device text check (device is null or char_length(device) <= 40),
  weight_kg numeric(5,1),
  smm_kg numeric(5,1),
  body_fat_kg numeric(5,1),
  pbf_pct numeric(4,1),
  bmi numeric(4,1),
  score int,
  visceral_level int,
  bmr_kcal int,
  whr numeric(3,2),
  photo_path text,
  created_at timestamptz not null default now()
);
create index gym_inbody_user_idx on public.gym_inbody(user_id, measured_on);

-- Helpers. security definer so policies can ask about membership without recursing.
create or replace function public.gym_is_member(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gym_group_members m where m.group_id = g and m.user_id = auth.uid());
$$;

create or replace function public.gym_shares_group(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select other = auth.uid() or exists (
    select 1 from public.gym_group_members a
    join public.gym_group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;

create or replace function public.gym_next_color(g uuid)
returns text language sql stable security definer set search_path = '' as $$
  select c from unnest(array['blue','amber','green','red','zinc','violet','teal','pink']) with ordinality as t(c, i)
  where c not in (select color from public.gym_group_members where group_id = g)
  order by i limit 1;
$$;

create or replace function public.gym_create_group(group_name text)
returns public.gym_groups language plpgsql security definer set search_path = '' as $$
declare g public.gym_groups;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.gym_groups(name, created_by) values (trim(group_name), auth.uid()) returning * into g;
  insert into public.gym_group_members(group_id, user_id, color) values (g.id, auth.uid(), 'blue');
  return g;
end $$;

create or replace function public.gym_join_group(code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid; n int;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into gid from public.gym_groups where invite_code = upper(trim(code));
  if gid is null then raise exception 'invite code not found'; end if;
  select count(*) into n from public.gym_group_members where group_id = gid;
  if n >= 8 then raise exception 'group is full'; end if;
  insert into public.gym_group_members(group_id, user_id, color)
  values (gid, auth.uid(), coalesce(public.gym_next_color(gid), 'zinc'))
  on conflict do nothing;
  return gid;
end $$;

revoke execute on function public.gym_create_group(text) from public, anon;
revoke execute on function public.gym_join_group(text) from public, anon;
revoke execute on function public.gym_next_color(uuid) from public, anon, authenticated;
grant execute on function public.gym_create_group(text) to authenticated;
grant execute on function public.gym_join_group(text) to authenticated;

-- Row level security
alter table public.gym_profiles enable row level security;
alter table public.gym_groups enable row level security;
alter table public.gym_group_members enable row level security;
alter table public.gym_checkins enable row level security;
alter table public.gym_inbody enable row level security;

create policy "profiles readable by group mates" on public.gym_profiles for select to authenticated
  using (public.gym_shares_group(id));
create policy "own profile insert" on public.gym_profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "own profile update" on public.gym_profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "groups readable by members" on public.gym_groups for select to authenticated
  using (public.gym_is_member(id));
create policy "creator renames group" on public.gym_groups for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

create policy "members readable by members" on public.gym_group_members for select to authenticated
  using (public.gym_is_member(group_id));
create policy "leave a group" on public.gym_group_members for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "checkins readable by group mates" on public.gym_checkins for select to authenticated
  using (public.gym_shares_group(user_id));
-- A check-in can only be for today (one day of slack either side for travel), so nobody backfills a month.
create policy "own checkin insert" on public.gym_checkins for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and local_date between (now() at time zone 'Asia/Taipei')::date - 1 and (now() at time zone 'Asia/Taipei')::date + 1
  );
create policy "own checkin delete" on public.gym_checkins for delete to authenticated
  using (user_id = (select auth.uid()));

-- Body data stays private to its owner.
create policy "own inbody all" on public.gym_inbody for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Photos: <uid>/checkins/... are visible to group mates, <uid>/inbody/... only to the owner.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gym-photos', 'gym-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "gym photos owner write" on storage.objects for insert to authenticated
  with check (bucket_id = 'gym-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "gym photos owner update" on storage.objects for update to authenticated
  using (bucket_id = 'gym-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "gym photos owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'gym-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "gym photos read" on storage.objects for select to authenticated
  using (
    bucket_id = 'gym-photos' and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (
        (storage.foldername(name))[2] = 'checkins'
        and case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
            then public.gym_shares_group(((storage.foldername(name))[1])::uuid) else false end
      )
    )
  );
