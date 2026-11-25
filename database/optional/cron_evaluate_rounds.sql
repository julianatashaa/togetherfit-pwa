-- OPTIONAL -- not a numbered migration, and not required.
--
-- The app already closes rounds whenever someone opens the dashboard,
-- Round or check-in screen (evaluate_my_rounds(), migration 016). This
-- schedule additionally closes them when nobody opens the app, which
-- matters once there are notifications ("you both kena ...").
--
-- To enable (Supabase dashboard):
--   1. Integrations -> Cron -> enable the pg_cron extension
--      (or Database -> Extensions -> pg_cron).
--   2. SQL Editor -> run this file.
--
-- Every 10 minutes is plenty: rounds end at 23:59:59 local time, and a
-- round closed 10 minutes late is indistinguishable to users (the app
-- also closes it on load). evaluate_due_rounds() is idempotent.

create extension if not exists pg_cron;

select cron.schedule(
  'evaluate-due-rounds',
  '*/10 * * * *',
  $$select public.evaluate_due_rounds()$$
);

-- To check it ran:    select * from cron.job_run_details order by start_time desc limit 5;
-- To turn it off:     select cron.unschedule('evaluate-due-rounds');
