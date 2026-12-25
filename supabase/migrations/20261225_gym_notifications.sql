-- Notifications: a mate posts a photo, or a mate reacts to your check-in.
-- Rows are written only by triggers. Each person reads their own and can only mark them read.
-- Phone push is sent by the gym-push Edge Function, which claims each row once.

create table public.gym_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  checkin_id uuid not null references public.gym_checkins(id) on delete cascade,
  kind text not null check (kind in ('photo', 'reaction')),
  emoji text not null default '',
  for_day date not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  pushed_at timestamptz,
  -- The reaction was taken back. Kept, so that putting it back does not buzz the phone again.
  gone boolean not null default false,
  unique (user_id, actor_id, checkin_id, kind, emoji)
);
create index gym_notifications_list_idx on public.gym_notifications(user_id, created_at desc);
create index gym_notifications_actor_idx on public.gym_notifications(actor_id);
create index gym_notifications_checkin_idx on public.gym_notifications(checkin_id);

alter table public.gym_notifications enable row level security;
revoke all on public.gym_notifications from anon, authenticated;
grant select on public.gym_notifications to authenticated;
grant update (read_at) on public.gym_notifications to authenticated;
create policy "own notifications readable" on public.gym_notifications for select to authenticated
  using (user_id = (select auth.uid()) and not gone);
create policy "mark own notifications read" on public.gym_notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- A photo posted today (with the check-in, or added to it) tells everyone in the group.
create or replace function gym_private.notify_photo()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.photo_path is null or not gym_private.on_board_today(new.local_date, new.checked_at) then return null; end if;
  if tg_op = 'UPDATE' and old.photo_path is not null then return null; end if;
  insert into public.gym_notifications(user_id, actor_id, checkin_id, kind, for_day)
  select distinct b.user_id, new.user_id, new.id, 'photo', new.local_date
  from public.gym_group_members a
  join public.gym_group_members b on b.group_id = a.group_id and b.user_id <> a.user_id
  where a.user_id = new.user_id
  on conflict do nothing;
  return null;
end $$;
create trigger gym_checkin_photo_notify after insert or update of photo_path on public.gym_checkins
  for each row execute function gym_private.notify_photo();

create or replace function gym_private.notify_reaction()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.gym_notifications set gone = true
    where actor_id = old.user_id and checkin_id = old.checkin_id and kind = 'reaction' and emoji = old.emoji;
    return null;
  end if;
  insert into public.gym_notifications(user_id, actor_id, checkin_id, kind, emoji, for_day)
  select c.user_id, new.user_id, c.id, 'reaction', new.emoji, c.local_date
  from public.gym_checkins c where c.id = new.checkin_id and c.user_id <> new.user_id
  on conflict (user_id, actor_id, checkin_id, kind, emoji) do update set gone = false;
  return null;
end $$;
create trigger gym_reaction_notify after insert or delete on public.gym_reactions
  for each row execute function gym_private.notify_reaction();

-- Phones that asked for push. The app writes through the two functions below, never the table.
create table public.gym_push_subscriptions (
  endpoint text primary key check (char_length(endpoint) <= 1000 and endpoint ~ '^https://'),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index gym_push_subscriptions_user_idx on public.gym_push_subscriptions(user_id);
alter table public.gym_push_subscriptions enable row level security;
revoke all on public.gym_push_subscriptions from anon, authenticated;

-- One phone belongs to whoever signed in on it last.
create or replace function public.gym_save_push(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.gym_push_subscriptions(endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict on constraint gym_push_subscriptions_pkey
  do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
create or replace function public.gym_drop_push(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.gym_push_subscriptions s where s.endpoint = p_endpoint and s.user_id = auth.uid();
$$;
revoke execute on function public.gym_save_push(text, text, text) from public, anon;
revoke execute on function public.gym_drop_push(text) from public, anon;
grant execute on function public.gym_save_push(text, text, text) to authenticated;
grant execute on function public.gym_drop_push(text) to authenticated;

-- The key pair that signs pushes. The function makes it on its first run; only the server can read it.
create table gym_private.push_keys (
  id boolean primary key default true check (id),
  public_key text not null,
  private_key text not null
);
alter table gym_private.push_keys enable row level security;
revoke all on gym_private.push_keys from public, anon, authenticated;

create or replace function public.gym_push_keys(new_public text default null, new_private text default null)
returns table (public_key text, private_key text) language plpgsql security definer set search_path = '' as $$
begin
  if new_public is not null and new_private is not null then
    insert into gym_private.push_keys(public_key, private_key) values (new_public, new_private) on conflict do nothing;
  end if;
  return query select k.public_key, k.private_key from gym_private.push_keys k;
end $$;

-- Takes everything this person caused that has not been pushed yet, once, with the phones to send it to.
create or replace function public.gym_claim_pushes(actor uuid)
returns table (kind text, emoji text, for_day date, checkin_id uuid, actor_name text, endpoint text, p256dh text, auth text)
language sql security definer set search_path = '' as $$
  with claimed as (
    update public.gym_notifications n set pushed_at = now()
    where n.actor_id = actor and n.pushed_at is null and not n.gone and n.created_at > now() - interval '1 hour'
    returning n.*
  )
  select c.kind, c.emoji, c.for_day, c.checkin_id, coalesce(p.display_name, '朋友'), s.endpoint, s.p256dh, s.auth
  from claimed c
  join public.gym_push_subscriptions s on s.user_id = c.user_id
  left join public.gym_profiles p on p.id = c.actor_id;
$$;
revoke execute on function public.gym_push_keys(text, text) from public, anon, authenticated;
revoke execute on function public.gym_claim_pushes(uuid) from public, anon, authenticated;
grant execute on function public.gym_push_keys(text, text) to service_role;
grant execute on function public.gym_claim_pushes(uuid) to service_role;
revoke execute on function gym_private.notify_photo() from public, anon, authenticated;
revoke execute on function gym_private.notify_reaction() from public, anon, authenticated;
