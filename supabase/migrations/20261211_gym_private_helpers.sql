-- Move the membership helpers out of the API schema so they can't be called as RPCs.
-- Policies still use them; only gym_create_group / gym_join_group stay callable, on purpose.
create schema if not exists gym_private;
revoke all on schema gym_private from public, anon;
grant usage on schema gym_private to authenticated;

create or replace function gym_private.is_member(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gym_group_members m where m.group_id = g and m.user_id = auth.uid());
$$;

create or replace function gym_private.shares_group(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select other = auth.uid() or exists (
    select 1 from public.gym_group_members a
    join public.gym_group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;

revoke execute on function gym_private.is_member(uuid) from public, anon;
revoke execute on function gym_private.shares_group(uuid) from public, anon;
grant execute on function gym_private.is_member(uuid) to authenticated;
grant execute on function gym_private.shares_group(uuid) to authenticated;

alter policy "profiles readable by group mates" on public.gym_profiles using (gym_private.shares_group(id));
alter policy "groups readable by members" on public.gym_groups using (gym_private.is_member(id));
alter policy "members readable by members" on public.gym_group_members using (gym_private.is_member(group_id));
alter policy "checkins readable by group mates" on public.gym_checkins using (gym_private.shares_group(user_id));
alter policy "gym photos read" on storage.objects using (
  bucket_id = 'gym-photos' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (
      (storage.foldername(name))[2] = 'checkins'
      and case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
          then gym_private.shares_group(((storage.foldername(name))[1])::uuid) else false end
    )
  )
);

drop function public.gym_is_member(uuid);
drop function public.gym_shares_group(uuid);
