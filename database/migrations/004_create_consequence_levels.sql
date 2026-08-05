-- Reference/lookup table. level maps directly to a user's current
-- failed_streak (see challenge_streaks view in 009). Content is
-- deliberately editable data, not code, since it'll get tuned over time.
create table consequence_levels (
  level int primary key,
  title text not null,
  description text
);

alter table consequence_levels enable row level security;

create policy "consequence_levels_select_all"
  on consequence_levels for select
  to authenticated
  using (true);

-- No insert/update/delete policy for the authenticated role: managed via
-- migrations or the service role only.

insert into consequence_levels (level, title, description)
values
  (0, 'On track', 'No consequence -- keep it up.'),
  (1, 'Level 1', 'Placeholder consequence -- edit me.'),
  (2, 'Level 2', 'Placeholder consequence -- edit me.'),
  (3, 'Level 3', 'Placeholder consequence -- edit me.');
