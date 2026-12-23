-- Making up a missed check-in: any day of the current week (Monday to today, Taipei time).
-- Yesterday stays open too, so someone training past midnight on Sunday can still log it.
-- A made-up check-in shows to the group on the day it is posted, like any other check-in of that day.
-- checked_at is when it was posted; local_date is the day it is for.

create or replace function gym_private.can_log_day(d date)
returns boolean language sql stable set search_path = '' as $$
  select d >= least(date_trunc('week', gym_private.taipei_today()::timestamp)::date, gym_private.taipei_today() - 1)
     and d <= gym_private.taipei_today() + 1;
$$;

-- Is this check-in on the group's board today: made for today, or posted today?
create or replace function gym_private.on_board_today(d date, posted timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select d = gym_private.taipei_today()
      or coalesce((posted at time zone 'Asia/Taipei')::date = gym_private.taipei_today(), false);
$$;

revoke execute on function gym_private.can_log_day(date) from public, anon;
revoke execute on function gym_private.on_board_today(date, timestamptz) from public, anon;
grant execute on function gym_private.can_log_day(date) to authenticated;
grant execute on function gym_private.on_board_today(date, timestamptz) to authenticated;

create or replace function gym_private.can_see_checkin(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.gym_checkins c
    where c.id = cid and (
      c.user_id = auth.uid()
      or (gym_private.on_board_today(c.local_date, c.checked_at) and gym_private.shares_group(c.user_id))
    )
  );
$$;

create or replace function gym_private.can_react(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.gym_checkins c
    where c.id = cid
      and c.user_id <> auth.uid()
      and gym_private.on_board_today(c.local_date, c.checked_at)
      and gym_private.shares_group(c.user_id)
  );
$$;

-- The photo must sit in the folder of the person whose check-in names it.
create or replace function gym_private.can_read_checkin_photo(path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.gym_checkins c
    where c.photo_path = path
      and split_part(path, '/', 1) = c.user_id::text
      and gym_private.on_board_today(c.local_date, c.checked_at)
      and gym_private.shares_group(c.user_id)
  );
$$;

create or replace function public.gym_group_checkins()
returns table (id uuid, user_id uuid, local_date date, checked_at timestamptz, note text, photo_path text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.user_id, c.local_date,
    case when b.shown then c.checked_at end,
    case when b.shown then c.note end,
    case when b.shown then c.photo_path end
  from public.gym_checkins c
  cross join lateral (select gym_private.on_board_today(c.local_date, c.checked_at) as shown) b
  where auth.uid() is not null
    and c.user_id <> auth.uid()
    and gym_private.shares_group(c.user_id)
  order by c.local_date;
$$;

alter policy "own checkin insert" on public.gym_checkins with check (
  user_id = (select auth.uid())
  and gym_private.can_log_day(local_date)
  and (photo_path is null or photo_path like (select auth.uid())::text || '/checkins/%')
);

-- Adding a photo later to a check-in of this week. The photo is the only column that can change.
revoke update on public.gym_checkins from anon, authenticated;
grant update (photo_path) on public.gym_checkins to authenticated;
create policy "own checkin add photo" on public.gym_checkins for update to authenticated
  using (user_id = (select auth.uid()) and photo_path is null and gym_private.can_log_day(local_date))
  with check (user_id = (select auth.uid()) and photo_path like (select auth.uid())::text || '/checkins/%');
