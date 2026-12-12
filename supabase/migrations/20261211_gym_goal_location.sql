-- Each person picks their own weekly goal; a photo is optional; a check-in can carry where it was made.
alter table public.gym_profiles
  add column weekly_goal smallint not null default 3 check (weekly_goal between 1 and 7);

alter table public.gym_checkins alter column photo_path drop not null;

-- Location is only saved when the person ticks it for that check-in. Group mates can read it, like the rest of the check-in.
alter table public.gym_checkins
  add column lat double precision check (lat between -90 and 90),
  add column lng double precision check (lng between -180 and 180),
  add column accuracy_m integer check (accuracy_m >= 0),
  add constraint gym_checkins_location_pair check ((lat is null) = (lng is null));
