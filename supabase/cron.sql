-- =====================================================================
--  Reminder engine schedule (run ONCE after schema.sql)
--  Supabase: Database -> Extensions -> enable "pg_cron"  (or run the first line)
-- =====================================================================
create extension if not exists pg_cron;

-- every 5 minutes: put due WhatsApp reminders in the message queue
select cron.unschedule(jobid) from cron.job where jobname = 'zeta-reminders';
select cron.schedule('zeta-reminders', '*/5 * * * *', $$select public.queue_due_reminders()$$);
