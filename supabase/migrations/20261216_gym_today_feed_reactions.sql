-- Who sees what:
--   - Your own check-ins: every row, photo, note and place, forever.
--   - A group mate's check-ins: only that they went on a day (for the leaderboard),
--     plus the photo and note of today's check-in (Taipei time). Nothing older, no place.
-- Reactions: group mates react to each other's check-in on the day it was made.
-- The owner keeps seeing the reactions on every one of their own check-ins.

create or replace function gym_private.taipei_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Taipei')::date;
$$;

-- Can the signed-in person see this check-in's photo, note and reactions?
create or replace function gym_private.can_see_checkin(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.gym_checkins c
    where c.id = cid and (
      c.user_id = auth.uid()
      or (c.local_date = gym_private.taipei_today() and gym_private.shares_group(c.user_id))
    )
  );
$$;

-- Can the signed-in person react to it? Only a group mate's, only today, never your own.
create or replace function gym_private.can_react(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.gym_checkins c
    where c.id = cid
      and c.user_id <> auth.uid()
      and c.local_date = gym_private.taipei_today()
      and gym_private.shares_group(c.user_id)
  );
$$;

-- Can the signed-in person read this photo in storage? Their own, or a group mate's from today.
create or replace function gym_private.can_read_checkin_photo(path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.gym_checkins c
    where c.photo_path = path
      and c.local_date = gym_private.taipei_today()
      and gym_private.shares_group(c.user_id)
  );
$$;

revoke execute on function gym_private.taipei_today() from public, anon;
revoke execute on function gym_private.can_see_checkin(uuid) from public, anon;
revoke execute on function gym_private.can_react(uuid) from public, anon;
revoke execute on function gym_private.can_read_checkin_photo(text) from public, anon;
grant execute on function gym_private.taipei_today() to authenticated;
grant execute on function gym_private.can_see_checkin(uuid) to authenticated;
grant execute on function gym_private.can_react(uuid) to authenticated;
grant execute on function gym_private.can_read_checkin_photo(text) to authenticated;

-- Rows: only your own come straight from the table now.
alter policy "checkins readable by group mates" on public.gym_checkins using (user_id = (select auth.uid()));
alter policy "checkins readable by group mates" on public.gym_checkins rename to "own checkins readable";

-- Group mates' check-ins come through this function, with today's photo and note and nothing else.
create or replace function public.gym_group_checkins()
returns table (id uuid, user_id uuid, local_date date, checked_at timestamptz, note text, photo_path text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.user_id, c.local_date,
    case when c.local_date = gym_private.taipei_today() then c.checked_at end,
    case when c.local_date = gym_private.taipei_today() then c.note end,
    case when c.local_date = gym_private.taipei_today() then c.photo_path end
  from public.gym_checkins c
  where auth.uid() is not null
    and c.user_id <> auth.uid()
    and gym_private.shares_group(c.user_id)
  order by c.local_date;
$$;
revoke execute on function public.gym_group_checkins() from public, anon;
grant execute on function public.gym_group_checkins() to authenticated;

-- Photos: your own folder, or a group mate's check-in photo from today.
alter policy "gym photos read" on storage.objects using (
  bucket_id = 'gym-photos' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or ((storage.foldername(name))[2] = 'checkins' and gym_private.can_read_checkin_photo(name))
  )
);

-- Reactions: any emoji the person picks, once each per check-in; pressing again takes it back.
create table public.gym_reactions (
  checkin_id uuid not null references public.gym_checkins(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- One emoji (a grapheme can be several code points, like a flag or a family), no spaces.
  emoji text not null check (char_length(emoji) between 1 and 16 and emoji !~ '\s'),
  created_at timestamptz not null default now(),
  primary key (checkin_id, user_id, emoji)
);
create index gym_reactions_user_idx on public.gym_reactions(user_id);

alter table public.gym_reactions enable row level security;

create policy "reactions readable with the checkin" on public.gym_reactions for select to authenticated
  using (gym_private.can_see_checkin(checkin_id));
create policy "react to a mate today" on public.gym_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and gym_private.can_react(checkin_id));
create policy "take back own reaction" on public.gym_reactions for delete to authenticated
  using (user_id = (select auth.uid()));
