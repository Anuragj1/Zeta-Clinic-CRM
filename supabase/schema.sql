-- =====================================================================
--  Zeta Clinic CRM  -  database schema (Supabase / Postgres)
--  Run this whole file ONCE in Supabase:  SQL Editor  ->  New query  ->  paste  ->  Run
--  Safe to run again: it only creates what is missing.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Tenancy: clinics, branches, doctors, users
-- ---------------------------------------------------------------------
create table if not exists clinics (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  phone         text,
  city          text,
  plan          text not null default 'starter',
  active        boolean not null default true,
  licence_until date,
  settings      jsonb not null default '{"remind_day_before":true,"remind_2hr":true,"send_hour":10,"appt_confirm":true,"lead_welcome":true,"followup_reminder":true}'::jsonb,
  webhook_key   text not null unique default encode(gen_random_bytes(12), 'hex'),
  bridge_key    text not null unique default encode(gen_random_bytes(16), 'hex'),
  created_at    timestamptz not null default now()
);

create table if not exists branches (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null references clinics(id) on delete cascade,
  name       text not null,
  address    text,
  map_link   text,
  timings    text,
  active     boolean not null default true,
  sort       int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists doctors (
  id                     uuid primary key default gen_random_uuid(),
  clinic_id              uuid not null references clinics(id) on delete cascade,
  name                   text not null,
  phone                  text,
  speciality             text,
  branch_id              uuid references branches(id) on delete set null,   -- null = all branches
  default_followup_days  int,
  slot_minutes           int not null default 15,
  active                 boolean not null default true,
  created_at             timestamptz not null default now()
);

-- one row per login. role: superadmin | owner | admin | doctor | reception | telecaller
create table if not exists profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  clinic_id  uuid references clinics(id) on delete set null,
  email      text,
  full_name  text,
  role       text not null default 'owner',
  branch_id  uuid references branches(id) on delete set null,
  created_at timestamptz not null default now()
);

-- staff invited by email; attached automatically when they sign up
create table if not exists invites (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null references clinics(id) on delete cascade,
  email      text not null,
  full_name  text,
  role       text not null default 'reception',
  branch_id  uuid references branches(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (clinic_id, email)
);

-- ---------------------------------------------------------------------
-- 2. Patients, appointments, follow-ups
-- ---------------------------------------------------------------------
create table if not exists patients (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null references clinics(id) on delete cascade,
  code        text,
  name        text not null,
  mobile      text not null,
  gender      text,
  age         int,
  city        text,
  branch_id   uuid references branches(id) on delete set null,
  source      text,
  lead_id     uuid,
  notes       text,
  created_at  timestamptz not null default now()
);
create index if not exists patients_clinic_mobile on patients(clinic_id, mobile);

create table if not exists appointments (
  id           uuid primary key default gen_random_uuid(),
  clinic_id    uuid not null references clinics(id) on delete cascade,
  branch_id    uuid not null references branches(id),
  doctor_id    uuid references doctors(id) on delete set null,
  patient_id   uuid not null references patients(id) on delete cascade,
  starts_at    timestamptz not null,
  duration_min int not null default 15,
  status       text not null default 'booked',   -- booked | arrived | done | no_show | cancelled
  reason       text,
  notes        text,
  created_at   timestamptz not null default now()
);
create index if not exists appts_clinic_start on appointments(clinic_id, starts_at);

create table if not exists followups (
  id             uuid primary key default gen_random_uuid(),
  clinic_id      uuid not null references clinics(id) on delete cascade,
  patient_id     uuid not null references patients(id) on delete cascade,
  branch_id      uuid references branches(id) on delete set null,
  doctor_id      uuid references doctors(id) on delete set null,
  due_date       date not null,
  due_time       time,
  every_days     int,                               -- null = once, 7 / 15 / 30 = repeat
  status         text not null default 'pending',   -- pending | done | skipped | stopped
  note           text,
  appointment_id uuid references appointments(id) on delete set null,
  done_at        timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists followups_clinic_due on followups(clinic_id, due_date);

-- ---------------------------------------------------------------------
-- 3. Leads CRM
-- ---------------------------------------------------------------------
create table if not exists tracked_numbers (
  id           uuid primary key default gen_random_uuid(),
  clinic_id    uuid not null references clinics(id) on delete cascade,
  number       text not null,           -- 10 digit
  label        text not null,           -- e.g. "Facebook Ad - Indore"
  source       text not null default 'call',
  branch_id    uuid references branches(id) on delete set null,
  template_key text not null default 'lead_welcome',
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists leads (
  id                uuid primary key default gen_random_uuid(),
  clinic_id         uuid not null references clinics(id) on delete cascade,
  branch_id         uuid references branches(id) on delete set null,
  name              text,
  mobile            text not null,
  source            text not null default 'other',   -- facebook | instagram | google | call | whatsapp | walkin | referral | other
  campaign          text,
  tracked_number_id uuid references tracked_numbers(id) on delete set null,
  stage             text not null default 'new',      -- new | contacted | interested | booked | visited | lost
  patient_id        uuid references patients(id) on delete set null,
  assigned_to       uuid,
  contacts          int not null default 1,
  notes             text,
  last_activity_at  timestamptz not null default now(),
  created_at        timestamptz not null default now()
);
create index if not exists leads_clinic_mobile on leads(clinic_id, mobile);
create index if not exists leads_clinic_created on leads(clinic_id, created_at);

create table if not exists lead_events (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null references clinics(id) on delete cascade,
  lead_id    uuid not null references leads(id) on delete cascade,
  kind       text not null,          -- call | missed_call | message | form | note | stage | whatsapp
  detail     text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. WhatsApp: templates + message queue
-- ---------------------------------------------------------------------
create table if not exists templates (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null references clinics(id) on delete cascade,
  key        text not null,
  name       text not null,
  body       text,                  -- preview text (real template is approved in Getgabs / Meta)
  sheet_tab  text,                  -- Sheet bridge: tab that Getgabs watches for this template
  active     boolean not null default true,
  unique (clinic_id, key)
);

create table if not exists message_queue (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null references clinics(id) on delete cascade,
  template_key text not null,
  to_mobile   text not null,
  to_name     text,
  vars        jsonb not null default '{}'::jsonb,   -- name, date, time, branch, map, doctor ...
  send_after  timestamptz not null default now(),
  status      text not null default 'queued',      -- queued | sending | sent | failed | cancelled
  ref_type    text,
  ref_id      uuid,
  dedupe_key  text,
  picked_at   timestamptz,
  sent_at     timestamptz,
  error       text,
  created_at  timestamptz not null default now(),
  unique (clinic_id, dedupe_key)
);
create index if not exists mq_status_send on message_queue(status, send_after);

-- =====================================================================
-- 5. Helper functions (who am I, which clinic)
-- =====================================================================
create or replace function is_super() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where user_id = auth.uid() and role = 'superadmin');
$$;

-- returns the clinic of the logged-in user, only while that clinic is active
create or replace function my_clinic() returns uuid
language sql stable security definer set search_path = public as $$
  select p.clinic_id from profiles p join clinics c on c.id = p.clinic_id
  where p.user_id = auth.uid() and c.active and (c.licence_until is null or c.licence_until >= (now() at time zone 'Asia/Kolkata')::date);
$$;

create or replace function my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where user_id = auth.uid();
$$;

create or replace function norm_mobile(p text) returns text
language sql immutable as $$
  select case when length(d) > 10 then right(d, 10) else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;

create or replace function ist_now() returns timestamp
language sql stable as $$ select now() at time zone 'Asia/Kolkata'; $$;

-- =====================================================================
-- 6. Row Level Security: every clinic sees only its own data
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['branches','doctors','invites','patients','appointments','followups','tracked_numbers','leads','lead_events','templates','message_queue'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists clinic_rw on %I', t);
    execute format('create policy clinic_rw on %I for all to authenticated using (clinic_id = my_clinic() or is_super()) with check (clinic_id = my_clinic() or is_super())', t);
  end loop;
end $$;

alter table clinics enable row level security;
drop policy if exists clinic_read on clinics;
create policy clinic_read on clinics for select to authenticated
  using (id = (select clinic_id from profiles where user_id = auth.uid()) or is_super());
drop policy if exists clinic_update on clinics;
create policy clinic_update on clinics for update to authenticated
  using ((id = my_clinic() and my_role() in ('owner','admin')) or is_super())
  with check ((id = my_clinic() and my_role() in ('owner','admin')) or is_super());

alter table profiles enable row level security;
drop policy if exists profile_read on profiles;
create policy profile_read on profiles for select to authenticated
  using (user_id = auth.uid() or clinic_id = my_clinic() or is_super());
drop policy if exists profile_update on profiles;
create policy profile_update on profiles for update to authenticated
  using (is_super() or (clinic_id = my_clinic() and my_role() in ('owner','admin')))
  with check (is_super() or (clinic_id = my_clinic() and my_role() in ('owner','admin')));

-- licence fields can be changed only by the super admin
create or replace function guard_clinic_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_super() then
    new.plan := old.plan; new.active := old.active; new.licence_until := old.licence_until;
    new.webhook_key := old.webhook_key;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_clinic on clinics;
create trigger trg_guard_clinic before update on clinics for each row execute function guard_clinic_update();

-- a clinic owner cannot make anyone super admin
create or replace function guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is null = run from the Supabase SQL Editor / service role: allowed
  if auth.uid() is not null and not is_super() and coalesce(current_setting('zeta.trusted', true), '') <> '1' then
    if new.role = 'superadmin' or old.role = 'superadmin' then new.role := old.role; end if;
    new.clinic_id := old.clinic_id;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_profile on profiles;
create trigger trg_guard_profile before update on profiles for each row execute function guard_profile_update();

-- =====================================================================
-- 7. Sign-up: profile row, invited staff join their clinic
-- =====================================================================
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv invites%rowtype;
begin
  select * into inv from invites where lower(email) = lower(new.email) order by created_at desc limit 1;
  insert into profiles(user_id, email, full_name, clinic_id, role, branch_id)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', inv.full_name, split_part(new.email, '@', 1)),
          inv.clinic_id, coalesce(inv.role, 'owner'), inv.branch_id)
  on conflict (user_id) do nothing;
  if inv.id is not null then delete from invites where id = inv.id; end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- =====================================================================
-- 8. Onboarding: a new owner creates the clinic + branches
-- =====================================================================
create or replace function create_my_clinic(p_name text, p_phone text, p_city text, p_branches jsonb, p_doctor text)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid; b jsonb; i int := 0;
begin
  if auth.uid() is null then raise exception 'Login zaroori hai'; end if;
  if exists (select 1 from profiles where user_id = auth.uid() and clinic_id is not null) then
    raise exception 'Aapka clinic pehle se bana hua hai';
  end if;
  perform set_config('zeta.trusted', '1', true);
  insert into clinics(name, phone, city) values (p_name, p_phone, p_city) returning id into cid;
  for b in select * from jsonb_array_elements(coalesce(p_branches, '[]'::jsonb)) loop
    i := i + 1;
    insert into branches(clinic_id, name, address, map_link, sort)
    values (cid, b->>'name', b->>'address', b->>'map_link', i);
  end loop;
  if i = 0 then insert into branches(clinic_id, name, sort) values (cid, coalesce(nullif(p_city, ''), 'Main Branch'), 1); end if;
  if coalesce(p_doctor, '') <> '' then insert into doctors(clinic_id, name) values (cid, p_doctor); end if;
  update profiles set clinic_id = cid, role = case when role = 'superadmin' then role else 'owner' end where user_id = auth.uid();
  perform seed_templates(cid);
  return cid;
end $$;

create or replace function seed_templates(cid uuid) returns void
language sql security definer set search_path = public as $$
  insert into templates(clinic_id, key, name, body, sheet_tab) values
   (cid, 'lead_welcome',  'Nayi lead: welcome',          'Namaste {name}! {clinic} se sampark karne ke liye dhanyavaad. Appointment ke liye reply karein.', 'WA Lead Welcome'),
   (cid, 'appt_confirm',  'Appointment confirm',          'Namaste {name}, aapka appointment {date} {time} par {branch} mein book ho gaya hai. Location: {map}', 'WA Appointment Confirm'),
   (cid, 'appt_1day',     'Appointment: 1 din pehle',     'Reminder: kal {date} {time} par aapka appointment hai. {branch} - {map}', 'WA Appointment 1 Day'),
   (cid, 'appt_2hr',      'Appointment: 2 ghante pehle',  'Reminder: aaj {time} par aapka appointment hai. {branch} - {map}', 'WA Appointment 2 Hr'),
   (cid, 'followup_1day', 'Follow-up: 1 din pehle',       'Namaste {name}, kal {date} ko aapka follow-up checkup hai. {branch} - {map}', 'WA Follow-up'),
   (cid, 'appt_missed',   'Missed appointment',           'Namaste {name}, aaj aap appointment par nahi aa paaye. Naya time book karne ke liye reply karein.', 'WA Missed')
  on conflict (clinic_id, key) do nothing;
$$;

-- owner / admin invites a staff member (they then sign up with that email)
create or replace function invite_staff(p_email text, p_name text, p_role text, p_branch uuid)
returns void language plpgsql security definer set search_path = public as $$
declare cid uuid := my_clinic(); uid uuid;
begin
  if cid is null or my_role() not in ('owner','admin') then raise exception 'Sirf owner / admin staff add kar sakte hain'; end if;
  if p_role not in ('admin','doctor','reception','telecaller') then raise exception 'Galat role'; end if;
  perform set_config('zeta.trusted', '1', true);
  select user_id into uid from profiles where lower(email) = lower(p_email);
  if uid is not null then
    if exists (select 1 from profiles where user_id = uid and clinic_id is not null and clinic_id <> cid) then
      raise exception 'Ye email kisi aur clinic se juda hai';
    end if;
    update profiles set clinic_id = cid, role = p_role, branch_id = p_branch, full_name = coalesce(nullif(p_name, ''), full_name) where user_id = uid;
  else
    insert into invites(clinic_id, email, full_name, role, branch_id) values (cid, lower(p_email), p_name, p_role, p_branch)
    on conflict (clinic_id, email) do update set full_name = excluded.full_name, role = excluded.role, branch_id = excluded.branch_id;
  end if;
end $$;

-- =====================================================================
-- 9. Patient code PT-0001 per clinic, mobile always 10 digits
-- =====================================================================
create or replace function before_patient() returns trigger
language plpgsql as $$
begin
  new.mobile := norm_mobile(new.mobile);
  if new.code is null or new.code = '' then
    new.code := 'PT-' || lpad(((select count(*) from patients where clinic_id = new.clinic_id) + 1)::text, 4, '0');
  end if;
  return new;
end $$;
drop trigger if exists trg_patient on patients;
create trigger trg_patient before insert or update on patients for each row execute function before_patient();

create or replace function before_lead() returns trigger
language plpgsql as $$
begin new.mobile := norm_mobile(new.mobile); return new; end $$;
drop trigger if exists trg_lead on leads;
create trigger trg_lead before insert or update on leads for each row execute function before_lead();

-- =====================================================================
-- 10. WhatsApp queue helpers
-- =====================================================================
create or replace function tpl_on(cid uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from templates where clinic_id = cid and key = k), false);
$$;

create or replace function queue_msg(cid uuid, k text, mob text, nm text, v jsonb, at timestamptz, rtype text, rid uuid, dkey text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not tpl_on(cid, k) then return; end if;
  insert into message_queue(clinic_id, template_key, to_mobile, to_name, vars, send_after, ref_type, ref_id, dedupe_key)
  values (cid, k, norm_mobile(mob), nm, v, at, rtype, rid, dkey)
  on conflict (clinic_id, dedupe_key) do nothing;
end $$;

-- variables for an appointment message
create or replace function appt_vars(a appointments) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', p.name, 'mobile', p.mobile, 'patient_code', p.code,
    'date', to_char(a.starts_at at time zone 'Asia/Kolkata', 'DD-Mon-YYYY'),
    'time', to_char(a.starts_at at time zone 'Asia/Kolkata', 'HH12:MI AM'),
    'branch', b.name, 'map', coalesce(b.map_link, ''), 'doctor', coalesce(d.name, ''), 'clinic', c.name)
  from patients p, branches b, clinics c left join doctors d on d.id = a.doctor_id
  where p.id = a.patient_id and b.id = a.branch_id and c.id = a.clinic_id;
$$;

-- new appointment -> confirmation message (and cancel pending reminders when cancelled)
create or replace function after_appointment() returns trigger
language plpgsql security definer set search_path = public as $$
declare s jsonb; v jsonb;
begin
  select settings into s from clinics where id = new.clinic_id;
  if tg_op = 'INSERT' and coalesce((s->>'appt_confirm')::boolean, true) and new.starts_at > now() then
    v := appt_vars(new);
    perform queue_msg(new.clinic_id, 'appt_confirm', v->>'mobile', v->>'name', v, now(), 'appointment', new.id, 'AC|' || new.id);
  end if;
  if tg_op = 'UPDATE' then
    if new.status in ('cancelled','done','no_show') or new.starts_at <> old.starts_at then
      update message_queue set status = 'cancelled'
      where ref_type = 'appointment' and ref_id = new.id and status = 'queued' and template_key in ('appt_1day','appt_2hr');
    end if;
    if new.starts_at <> old.starts_at then
      delete from message_queue where ref_type = 'appointment' and ref_id = new.id and status = 'cancelled' and template_key in ('appt_1day','appt_2hr');
    end if;
    if new.status = 'no_show' and old.status <> 'no_show' then
      v := appt_vars(new);
      perform queue_msg(new.clinic_id, 'appt_missed', v->>'mobile', v->>'name', v, now(), 'appointment', new.id, 'AM|' || new.id);
    end if;
    -- a lead whose patient came becomes "visited"
    if new.status = 'done' and old.status <> 'done' then
      update leads set stage = 'visited', last_activity_at = now() where patient_id = new.patient_id and stage <> 'visited';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_after_appt on appointments;
create trigger trg_after_appt after insert or update on appointments for each row execute function after_appointment();

-- =====================================================================
-- 11. Reminder engine (pg_cron runs this every 5 minutes, see cron.sql)
-- =====================================================================
create or replace function queue_due_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; a appointments%rowtype; s jsonb; v jsonb; send_at timestamptz;
begin
  -- appointments: 1 day before at the clinic's send hour, and 2 hours before
  for a in
    select ap.* from appointments ap join clinics cl on cl.id = ap.clinic_id
    where cl.active and ap.status in ('booked','arrived') and ap.starts_at > now() and ap.starts_at < now() + interval '2 days'
  loop
    select settings into s from clinics where id = a.clinic_id;
    v := appt_vars(a);
    if coalesce((s->>'remind_day_before')::boolean, true) then
      send_at := (((a.starts_at at time zone 'Asia/Kolkata')::date - 1) + make_time(coalesce((s->>'send_hour')::int, 10), 0, 0)) at time zone 'Asia/Kolkata';
      -- no "kal" message for an appointment that is already today
      if send_at < a.starts_at - interval '3 hours' and now() >= send_at
         and (a.starts_at at time zone 'Asia/Kolkata')::date > (now() at time zone 'Asia/Kolkata')::date then
        perform queue_msg(a.clinic_id, 'appt_1day', v->>'mobile', v->>'name', v, now(), 'appointment', a.id, 'A1|' || a.id || '|' || a.starts_at);
        n := n + 1;
      end if;
    end if;
    if coalesce((s->>'remind_2hr')::boolean, true) and now() >= a.starts_at - interval '2 hours' then
      perform queue_msg(a.clinic_id, 'appt_2hr', v->>'mobile', v->>'name', v, now(), 'appointment', a.id, 'A2|' || a.id || '|' || a.starts_at);
      n := n + 1;
    end if;
  end loop;

  -- follow-ups: 1 day before at the send hour
  for r in
    select f.*, cl.settings as s, cl.name as clinic_name, p.name as pname, p.mobile as pmobile, b.name as bname, b.map_link, d.name as dname
    from followups f join clinics cl on cl.id = f.clinic_id join patients p on p.id = f.patient_id
    left join branches b on b.id = f.branch_id left join doctors d on d.id = f.doctor_id
    where cl.active and f.status = 'pending' and f.due_date = (now() at time zone 'Asia/Kolkata')::date + 1
      and coalesce((cl.settings->>'followup_reminder')::boolean, true)
      and (now() at time zone 'Asia/Kolkata')::time >= make_time(coalesce((cl.settings->>'send_hour')::int, 10), 0, 0)
  loop
    v := jsonb_build_object('name', r.pname, 'mobile', r.pmobile, 'date', to_char(r.due_date, 'DD-Mon-YYYY'),
      'time', coalesce(to_char(r.due_time, 'HH12:MI AM'), ''), 'branch', coalesce(r.bname, ''), 'map', coalesce(r.map_link, ''),
      'doctor', coalesce(r.dname, ''), 'clinic', r.clinic_name, 'every', coalesce(r.every_days::text, ''));
    perform queue_msg(r.clinic_id, 'followup_1day', r.pmobile, r.pname, v, now(), 'followup', r.id, 'F1|' || r.id || '|' || r.due_date);
    n := n + 1;
  end loop;

  -- messages stuck in "sending" for 15 minutes go back to the queue
  update message_queue set status = 'queued', picked_at = null where status = 'sending' and picked_at < now() - interval '15 minutes';
  return n;
end $$;

-- follow-up done: repeating ones get the next date automatically
create or replace function complete_followup(p_id uuid, p_status text default 'done')
returns uuid language plpgsql security invoker set search_path = public as $$
declare f followups%rowtype; nid uuid;
begin
  select * into f from followups where id = p_id;
  if f.id is null then raise exception 'Follow-up nahi mila'; end if;
  update followups set status = p_status, done_at = now() where id = p_id;
  if p_status in ('done','skipped') and f.every_days is not null and f.every_days > 0 then
    insert into followups(clinic_id, patient_id, branch_id, doctor_id, due_date, due_time, every_days, note)
    values (f.clinic_id, f.patient_id, f.branch_id, f.doctor_id,
            greatest(f.due_date, (now() at time zone 'Asia/Kolkata')::date) + f.every_days, f.due_time, f.every_days, f.note)
    returning id into nid;
  end if;
  return nid;
end $$;

-- =====================================================================
-- 12. Leads: calls from tracked numbers (MacroDroid / IVR) and lead forms
--     Called WITHOUT login using the clinic's webhook key.
-- =====================================================================
create or replace function upsert_lead_(cid uuid, p_mobile text, p_name text, p_source text, p_campaign text,
                                        p_branch uuid, p_tn uuid, p_kind text, p_detail text, p_template text)
returns text language plpgsql security definer set search_path = public as $$
declare mob text := norm_mobile(p_mobile); l leads%rowtype; pid uuid; cl clinics%rowtype; br branches%rowtype; v jsonb; isnew boolean := false;
begin
  if length(mob) <> 10 then return 'SKIP: number sahi nahi (' || coalesce(p_mobile, '') || ')'; end if;
  select * into cl from clinics where id = cid;
  select * into l from leads where clinic_id = cid and mobile = mob order by created_at desc limit 1;
  select id into pid from patients where clinic_id = cid and mobile = mob order by created_at limit 1;
  if l.id is null then
    insert into leads(clinic_id, branch_id, name, mobile, source, campaign, tracked_number_id, patient_id)
    values (cid, p_branch, nullif(p_name, ''), mob, coalesce(nullif(p_source, ''), 'other'), nullif(p_campaign, ''), p_tn, pid)
    returning * into l;
    isnew := true;
  else
    update leads set contacts = contacts + 1, last_activity_at = now(),
      name = coalesce(leads.name, nullif(p_name, '')), patient_id = coalesce(leads.patient_id, pid),
      stage = case when leads.stage = 'lost' then 'new' else leads.stage end
    where id = l.id returning * into l;
  end if;
  insert into lead_events(clinic_id, lead_id, kind, detail) values (cid, l.id, p_kind, p_detail);
  select * into br from branches where id = coalesce(l.branch_id, p_branch);
  v := jsonb_build_object('name', coalesce(l.name, ''), 'mobile', mob, 'clinic', cl.name, 'branch', coalesce(br.name, ''), 'map', coalesce(br.map_link, ''), 'source', l.source);
  -- one welcome per number per 24 hours
  if coalesce((cl.settings->>'lead_welcome')::boolean, true)
     and not exists (select 1 from message_queue where clinic_id = cid and to_mobile = mob and template_key = coalesce(p_template, 'lead_welcome')
                     and created_at > now() - interval '24 hours') then
    perform queue_msg(cid, coalesce(p_template, 'lead_welcome'), mob, l.name, v, now(), 'lead', l.id, 'LW|' || mob || '|' || to_char(now(), 'YYYYMMDDHH24MI'));
  end if;
  return case when isnew then 'OK: nayi lead ' else 'OK: purani lead ' end || mob;
end $$;

-- MacroDroid / IVR:  rpc/track_call  { "p_key": "...", "p_called": "98xxxxxx01", "p_caller": "98xxxxxx99", "p_kind": "call" }
create or replace function track_call(p_key text, p_caller text, p_called text default null, p_kind text default 'call')
returns text language plpgsql security definer set search_path = public as $$
declare cid uuid; tn tracked_numbers%rowtype;
begin
  select id into cid from clinics where webhook_key = p_key and active;
  if cid is null then return 'ERROR: wrong key'; end if;
  select * into tn from tracked_numbers where clinic_id = cid and active and number = norm_mobile(p_called) limit 1;
  if tn.id is null then  -- only one tracked number: use it even if the phone did not send the called number
    select * into tn from tracked_numbers where clinic_id = cid and active and (select count(*) from tracked_numbers where clinic_id = cid and active) = 1 limit 1;
  end if;
  return upsert_lead_(cid, p_caller, null, coalesce(tn.source, 'call'), tn.label, tn.branch_id, tn.id,
                      case when p_kind ilike 'miss%' then 'missed_call' else 'call' end,
                      'Call on ' || coalesce(tn.label, norm_mobile(p_called), 'number'), coalesce(tn.template_key, 'lead_welcome'));
end $$;

-- Lead forms (Facebook / Instagram / Google via Make, Pabbly or a webhook):  rpc/capture_lead
create or replace function capture_lead(p_key text, p_mobile text, p_name text default null, p_source text default 'other',
                                        p_campaign text default null, p_branch text default null)
returns text language plpgsql security definer set search_path = public as $$
declare cid uuid; bid uuid;
begin
  select id into cid from clinics where webhook_key = p_key and active;
  if cid is null then return 'ERROR: wrong key'; end if;
  select id into bid from branches where clinic_id = cid and p_branch is not null and name ilike '%' || p_branch || '%' limit 1;
  return upsert_lead_(cid, p_mobile, p_name, lower(coalesce(p_source, 'other')), p_campaign, bid, null, 'form',
                      'Form: ' || coalesce(p_campaign, p_source, ''), 'lead_welcome');
end $$;

-- =====================================================================
-- 13. Sheet bridge (Getgabs reads a Google Sheet): the Apps Script pulls
--     due messages and confirms them. Uses the clinic bridge_key.
-- =====================================================================
create or replace function bridge_pull(p_key text, p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid; out jsonb;
begin
  select id into cid from clinics where bridge_key = p_key and active;
  if cid is null then raise exception 'wrong key'; end if;
  with picked as (
    update message_queue m set status = 'sending', picked_at = now()
    where m.id in (select id from message_queue where clinic_id = cid and status = 'queued' and send_after <= now()
                   order by send_after limit greatest(1, least(p_limit, 200)) for update skip locked)
    returning m.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'template', p.template_key, 'tab', t.sheet_tab, 'mobile', p.to_mobile,
           'name', p.to_name, 'vars', p.vars, 'created', p.created_at) order by p.send_after), '[]'::jsonb)
  into out from picked p left join templates t on t.clinic_id = p.clinic_id and t.key = p.template_key;
  return out;
end $$;

create or replace function bridge_ack(p_key text, p_ids uuid[], p_error text default null)
returns int language plpgsql security definer set search_path = public as $$
declare cid uuid; n int;
begin
  select id into cid from clinics where bridge_key = p_key;
  if cid is null then raise exception 'wrong key'; end if;
  update message_queue set status = case when p_error is null then 'sent' else 'failed' end,
         sent_at = case when p_error is null then now() end, error = p_error
  where clinic_id = cid and id = any(p_ids) and status = 'sending';
  get diagnostics n = row_count;
  if p_error is null then
    update leads set stage = 'contacted' where clinic_id = cid and stage = 'new'
      and id in (select ref_id from message_queue where id = any(p_ids) and ref_type = 'lead');
  end if;
  return n;
end $$;

-- =====================================================================
-- 13b. Zeta Admin: create a client clinic + invite its owner
-- =====================================================================
create or replace function admin_create_clinic(p_name text, p_phone text, p_city text, p_plan text,
                                               p_owner_email text, p_owner_name text, p_branches jsonb, p_doctor text)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid; b jsonb; i int := 0; uid uuid; em text := lower(trim(coalesce(p_owner_email, '')));
begin
  if not is_super() then raise exception 'Sirf Zeta Super Admin naya client bana sakta hai'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Clinic ka naam zaroori hai'; end if;
  perform set_config('zeta.trusted', '1', true);
  insert into clinics(name, phone, city, plan) values (trim(p_name), p_phone, p_city, coalesce(nullif(p_plan, ''), 'starter')) returning id into cid;
  for b in select * from jsonb_array_elements(coalesce(p_branches, '[]'::jsonb)) loop
    if coalesce(b->>'name', '') <> '' then
      i := i + 1;
      insert into branches(clinic_id, name, address, map_link, sort) values (cid, b->>'name', b->>'address', b->>'map_link', i);
    end if;
  end loop;
  if i = 0 then insert into branches(clinic_id, name, sort) values (cid, coalesce(nullif(p_city, ''), 'Main Branch'), 1); end if;
  if coalesce(p_doctor, '') <> '' then insert into doctors(clinic_id, name) values (cid, p_doctor); end if;
  perform seed_templates(cid);
  if em <> '' then
    select user_id into uid from profiles where lower(email) = em;
    if uid is not null then
      update profiles set clinic_id = cid, role = case when role = 'superadmin' then role else 'owner' end,
             full_name = coalesce(nullif(p_owner_name, ''), full_name)
      where user_id = uid and (clinic_id is null);
    else
      insert into invites(clinic_id, email, full_name, role) values (cid, em, p_owner_name, 'owner')
      on conflict (clinic_id, email) do update set full_name = excluded.full_name, role = 'owner';
    end if;
  end if;
  return cid;
end $$;
revoke all on function admin_create_clinic(text, text, text, text, text, text, jsonb, text) from public, anon;
grant execute on function admin_create_clinic(text, text, text, text, text, text, jsonb, text) to authenticated;

-- =====================================================================
-- 14. Permissions for the API
-- =====================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on function track_call(text, text, text, text) from public;
revoke all on function capture_lead(text, text, text, text, text, text) from public;
revoke all on function bridge_pull(text, int) from public;
revoke all on function bridge_ack(text, uuid[], text) from public;
grant execute on function track_call(text, text, text, text) to anon, authenticated;
grant execute on function capture_lead(text, text, text, text, text, text) to anon, authenticated;
grant execute on function bridge_pull(text, int) to anon, authenticated;
grant execute on function bridge_ack(text, uuid[], text) to anon, authenticated;
revoke all on function queue_due_reminders() from public, anon, authenticated;
revoke all on function upsert_lead_(uuid, text, text, text, text, uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function queue_msg(uuid, text, text, text, jsonb, timestamptz, text, uuid, text) from public, anon, authenticated;
grant execute on function create_my_clinic(text, text, text, jsonb, text) to authenticated;
grant execute on function invite_staff(text, text, text, uuid) to authenticated;
grant execute on function complete_followup(uuid, text) to authenticated;
revoke all on function seed_templates(uuid) from public, anon, authenticated;

-- =====================================================================
-- 15. Zeta Admin panel (same as fix_03_admin_full.sql)
-- =====================================================================

alter table clinics add column if not exists monthly_fee int;
alter table clinics add column if not exists notes text;
alter table clinics add column if not exists contact_person text;
alter table invites alter column clinic_id drop not null;   -- super admin invites have no clinic

create table if not exists admin_payments (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid references clinics(id) on delete set null,
  clinic_name text,
  amount      int not null,
  paid_on     date not null default (now() at time zone 'Asia/Kolkata')::date,
  months      int not null default 1,
  mode        text,
  note        text,
  created_by  uuid,
  created_at  timestamptz not null default now()
);

create table if not exists admin_audit (
  id         uuid primary key default gen_random_uuid(),
  actor      uuid,
  actor_email text,
  action     text not null,
  target     text,
  detail     text,
  created_at timestamptz not null default now()
);

create table if not exists announcements (
  id         uuid primary key default gen_random_uuid(),
  message    text not null,
  level      text not null default 'info',   -- info | warning
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

alter table admin_payments enable row level security;
alter table admin_audit enable row level security;
alter table announcements enable row level security;
drop policy if exists super_all on admin_payments;
create policy super_all on admin_payments for all to authenticated using (is_super()) with check (is_super());
drop policy if exists super_all on admin_audit;
create policy super_all on admin_audit for select to authenticated using (is_super());
drop policy if exists ann_read on announcements;
create policy ann_read on announcements for select to authenticated using (active or is_super());
drop policy if exists ann_write on announcements;
create policy ann_write on announcements for all to authenticated using (is_super()) with check (is_super());
grant select, insert, update, delete on admin_payments, admin_audit, announcements to authenticated;

-- ---------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------
create or replace function admin_check_() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_super() then raise exception 'Sirf Zeta Super Admin ye kar sakta hai'; end if;
end $$;

create or replace function admin_log_(p_action text, p_target text, p_detail text) returns void
language sql security definer set search_path = public as $$
  insert into admin_audit(actor, actor_email, action, target, detail)
  values (auth.uid(), (select email from profiles where user_id = auth.uid()), p_action, p_target, p_detail);
$$;

-- every clinic with live counts (one call for the whole panel)
create or replace function admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb; since timestamptz := now() - interval '30 days';
begin
  perform admin_check_();
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into out from (
    select c.id, c.name, c.phone, c.city, c.plan, c.active, c.licence_until, c.monthly_fee, c.notes, c.contact_person, c.created_at,
      c.webhook_key, c.bridge_key,
      (select count(*) from branches b where b.clinic_id = c.id) as branches,
      (select count(*) from profiles p where p.clinic_id = c.id) as users,
      (select count(*) from invites i where i.clinic_id = c.id) as invites,
      (select jsonb_build_object('name', p.full_name, 'email', p.email, 'role', p.role) from profiles p
        where p.clinic_id = c.id and p.role in ('owner','superadmin') order by p.created_at limit 1) as owner,
      (select jsonb_build_object('name', i.full_name, 'email', i.email) from invites i where i.clinic_id = c.id and i.role = 'owner' limit 1) as owner_invite,
      (select count(*) from leads l where l.clinic_id = c.id and l.created_at >= since) as leads30,
      (select count(*) from patients pt where pt.clinic_id = c.id) as patients,
      (select count(*) from appointments a where a.clinic_id = c.id and a.starts_at >= since) as appts30,
      (select count(*) from message_queue m where m.clinic_id = c.id and m.status = 'sent' and m.created_at >= since) as sent30,
      (select count(*) from message_queue m where m.clinic_id = c.id and m.status = 'failed' and m.created_at >= since) as failed30,
      (select count(*) from message_queue m where m.clinic_id = c.id and m.status = 'queued' and m.send_after < now() - interval '30 minutes') as stuck,
      (select max(m.picked_at) from message_queue m where m.clinic_id = c.id) as bridge_seen,
      greatest((select max(l.last_activity_at) from leads l where l.clinic_id = c.id),
               (select max(a.created_at) from appointments a where a.clinic_id = c.id),
               (select max(pt.created_at) from patients pt where pt.clinic_id = c.id)) as last_activity
    from clinics c
  ) x;
  return out;
end $$;

-- every user with clinic + last login
create or replace function admin_users() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare out jsonb;
begin
  perform admin_check_();
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into out from (
    select p.user_id, p.email, p.full_name, p.role, p.clinic_id, c.name as clinic_name, p.branch_id, p.created_at,
           u.last_sign_in_at, false as pending
    from profiles p left join clinics c on c.id = p.clinic_id left join auth.users u on u.id = p.user_id
    union all
    select null, i.email, i.full_name, i.role, i.clinic_id, c.name, i.branch_id, i.created_at, null, true
    from invites i left join clinics c on c.id = i.clinic_id
  ) x;
  return out;
end $$;

-- ---------------------------------------------------------------------
-- clinics
-- ---------------------------------------------------------------------
create or replace function admin_update_clinic(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform admin_check_();
  update clinics set
    name = coalesce(nullif(p->>'name', ''), name),
    phone = case when p ? 'phone' then nullif(p->>'phone', '') else phone end,
    city = case when p ? 'city' then nullif(p->>'city', '') else city end,
    contact_person = case when p ? 'contact_person' then nullif(p->>'contact_person', '') else contact_person end,
    plan = coalesce(nullif(p->>'plan', ''), plan),
    monthly_fee = case when p ? 'monthly_fee' then nullif(p->>'monthly_fee', '')::int else monthly_fee end,
    licence_until = case when p ? 'licence_until' then nullif(p->>'licence_until', '')::date else licence_until end,
    active = case when p ? 'active' then (p->>'active')::boolean else active end,
    notes = case when p ? 'notes' then nullif(p->>'notes', '') else notes end
  where id = p_id;
  perform admin_log_('clinic.update', (select name from clinics where id = p_id), p::text);
end $$;

create or replace function admin_extend(p_id uuid, p_months int) returns date
language plpgsql security definer set search_path = public as $$
declare d date;
begin
  perform admin_check_();
  update clinics set licence_until = (greatest(coalesce(licence_until, (now() at time zone 'Asia/Kolkata')::date), (now() at time zone 'Asia/Kolkata')::date)
                                      + make_interval(months => p_months))::date, active = true
  where id = p_id returning licence_until into d;
  perform admin_log_('clinic.extend', (select name from clinics where id = p_id), '+' || p_months || ' month, till ' || d);
  return d;
end $$;

create or replace function admin_record_payment(p_clinic uuid, p_amount int, p_paid_on date, p_months int, p_mode text, p_note text)
returns date language plpgsql security definer set search_path = public as $$
declare d date;
begin
  perform admin_check_();
  insert into admin_payments(clinic_id, clinic_name, amount, paid_on, months, mode, note, created_by)
  values (p_clinic, (select name from clinics where id = p_clinic), p_amount, coalesce(p_paid_on, (now() at time zone 'Asia/Kolkata')::date), greatest(coalesce(p_months, 0), 0), p_mode, p_note, auth.uid());
  if coalesce(p_months, 0) > 0 then d := admin_extend(p_clinic, p_months); end if;
  perform admin_log_('payment.add', (select name from clinics where id = p_clinic), 'Rs ' || p_amount || ', ' || coalesce(p_months, 0) || ' month');
  return d;
end $$;

create or replace function admin_rotate_key(p_id uuid, p_which text) returns text
language plpgsql security definer set search_path = public as $$
declare k text := encode(gen_random_bytes(case when p_which = 'bridge' then 16 else 12 end), 'hex');
begin
  perform admin_check_();
  perform set_config('zeta.trusted', '1', true);
  if p_which = 'bridge' then update clinics set bridge_key = k where id = p_id;
  else update clinics set webhook_key = k where id = p_id; end if;
  perform admin_log_('clinic.rotate_key', (select name from clinics where id = p_id), p_which);
  return k;
end $$;

-- delete a clinic and ALL its data. p_delete_users: also delete its staff logins
create or replace function admin_delete_clinic(p_id uuid, p_confirm text, p_delete_users boolean default false)
returns void language plpgsql security definer set search_path = public, auth as $$
declare nm text;
begin
  perform admin_check_();
  select name into nm from clinics where id = p_id;
  if nm is null then raise exception 'Clinic nahi mila'; end if;
  if lower(trim(coalesce(p_confirm, ''))) <> lower(trim(nm)) then raise exception 'Confirm ke liye clinic ka naam bilkul sahi likhein'; end if;
  if p_delete_users then
    delete from auth.users where id in (select user_id from profiles where clinic_id = p_id and role <> 'superadmin' and user_id <> auth.uid());
  end if;
  delete from invites where clinic_id = p_id;
  delete from clinics where id = p_id;       -- branches, patients, leads, messages... go with it (cascade)
  perform admin_log_('clinic.delete', nm, case when p_delete_users then 'with users' else 'users kept' end);
end $$;

-- ---------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------
-- add a user to any clinic (or make a super admin). Existing account: moved at once. New: invite, joins on sign-up.
create or replace function admin_add_user(p_email text, p_name text, p_clinic uuid, p_role text, p_branch uuid)
returns text language plpgsql security definer set search_path = public as $$
declare uid uuid; em text := lower(trim(coalesce(p_email, '')));
begin
  perform admin_check_();
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Sahi email daalein'; end if;
  if p_role not in ('superadmin','owner','admin','doctor','reception','telecaller') then raise exception 'Galat role'; end if;
  if p_role <> 'superadmin' and p_clinic is null then raise exception 'Clinic chunein'; end if;
  perform set_config('zeta.trusted', '1', true);
  select user_id into uid from profiles where lower(email) = em;
  if uid is not null then
    update profiles set clinic_id = coalesce(p_clinic, clinic_id), role = p_role, branch_id = p_branch,
           full_name = coalesce(nullif(p_name, ''), full_name) where user_id = uid;
    perform admin_log_('user.update', em, p_role || ' @ ' || coalesce((select name from clinics where id = p_clinic), '-'));
    return 'updated';
  end if;
  delete from invites where lower(email) = em;
  insert into invites(clinic_id, email, full_name, role, branch_id) values (p_clinic, em, p_name, p_role, p_branch);
  perform admin_log_('user.invite', em, p_role || ' @ ' || coalesce((select name from clinics where id = p_clinic), '-'));
  return 'invited';
end $$;

create or replace function admin_set_user(p_user uuid, p_clinic uuid, p_role text, p_branch uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform admin_check_();
  if p_user = auth.uid() and p_role <> 'superadmin' then raise exception 'Apna khud ka super admin role nahi hata sakte'; end if;
  perform set_config('zeta.trusted', '1', true);
  update profiles set clinic_id = p_clinic, role = p_role, branch_id = p_branch where user_id = p_user;
  perform admin_log_('user.update', (select email from profiles where user_id = p_user), p_role || ' @ ' || coalesce((select name from clinics where id = p_clinic), '-'));
end $$;

create or replace function admin_delete_user(p_user uuid, p_email text default null)
returns void language plpgsql security definer set search_path = public, auth as $$
declare em text;
begin
  perform admin_check_();
  if p_user is null then   -- pending invite
    delete from invites where lower(email) = lower(p_email);
    perform admin_log_('invite.delete', p_email, null);
    return;
  end if;
  if p_user = auth.uid() then raise exception 'Apna khud ka account delete nahi kar sakte'; end if;
  select email into em from profiles where user_id = p_user;
  delete from auth.users where id = p_user;          -- profile goes with it
  perform admin_log_('user.delete', em, null);
end $$;

-- support access: logged whenever the super admin opens a client's CRM
create or replace function admin_log_view(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform admin_check_();
  perform admin_log_('crm.open', (select name from clinics where id = p_clinic), 'Support access');
end $$;

create or replace function admin_announce(p_message text, p_level text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform admin_check_();
  update announcements set active = false where active;
  if coalesce(trim(p_message), '') <> '' then insert into announcements(message, level) values (trim(p_message), coalesce(p_level, 'info')); end if;
  perform admin_log_('announce', null, coalesce(p_message, '(band)'));
end $$;

-- the create-client function from fix 02 now also logs
create or replace function admin_after_create_() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if is_super() then perform admin_log_('clinic.create', new.name, new.plan); end if;
  return new;
end $$;
drop trigger if exists trg_admin_clinic_create on clinics;
create trigger trg_admin_clinic_create after insert on clinics for each row execute function admin_after_create_();

revoke all on function admin_overview() from public, anon;
revoke all on function admin_users() from public, anon;
revoke all on function admin_update_clinic(uuid, jsonb) from public, anon;
revoke all on function admin_extend(uuid, int) from public, anon;
revoke all on function admin_record_payment(uuid, int, date, int, text, text) from public, anon;
revoke all on function admin_rotate_key(uuid, text) from public, anon;
revoke all on function admin_delete_clinic(uuid, text, boolean) from public, anon;
revoke all on function admin_add_user(text, text, uuid, text, uuid) from public, anon;
revoke all on function admin_set_user(uuid, uuid, text, uuid) from public, anon;
revoke all on function admin_delete_user(uuid, text) from public, anon;
revoke all on function admin_log_view(uuid) from public, anon;
revoke all on function admin_announce(text, text) from public, anon;
revoke all on function admin_log_(text, text, text) from public, anon, authenticated;
grant execute on function admin_overview(), admin_users(), admin_update_clinic(uuid, jsonb), admin_extend(uuid, int),
  admin_record_payment(uuid, int, date, int, text, text), admin_rotate_key(uuid, text), admin_delete_clinic(uuid, text, boolean),
  admin_add_user(text, text, uuid, text, uuid), admin_set_user(uuid, uuid, text, uuid), admin_delete_user(uuid, text),
  admin_log_view(uuid), admin_announce(text, text) to authenticated;

-- =====================================================================
-- 16. Calendar + online booking (same as fix_04_calendar.sql)
-- =====================================================================

-- opening hours per branch: {"0":null,"1":["10:00","20:00"],...}  (0 = Sunday, null = closed)
alter table branches add column if not exists hours jsonb not null
  default '{"0":null,"1":["10:00","20:00"],"2":["10:00","20:00"],"3":["10:00","20:00"],"4":["10:00","20:00"],"5":["10:00","20:00"],"6":["10:00","20:00"]}'::jsonb;
alter table branches add column if not exists break_from time;
alter table branches add column if not exists break_to time;
alter table clinics add column if not exists booking_slug text;
alter table clinics add column if not exists booking_enabled boolean not null default true;
update clinics set booking_slug = substr(encode(gen_random_bytes(6), 'hex'), 1, 10) where booking_slug is null;
alter table clinics alter column booking_slug set default substr(encode(gen_random_bytes(6), 'hex'), 1, 10);
create unique index if not exists clinics_booking_slug on clinics(booking_slug);
alter table appointments add column if not exists source text not null default 'staff';   -- staff | online

-- blocked time: holidays, lunch, doctor leave (branch / doctor null = all)
create table if not exists blocks (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null references clinics(id) on delete cascade,
  branch_id  uuid references branches(id) on delete cascade,
  doctor_id  uuid references doctors(id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  title      text not null default 'Blocked',
  created_at timestamptz not null default now()
);
create index if not exists blocks_clinic_start on blocks(clinic_id, starts_at);
alter table blocks enable row level security;
drop policy if exists clinic_rw on blocks;
create policy clinic_rw on blocks for all to authenticated using (clinic_id = my_clinic() or is_super()) with check (clinic_id = my_clinic() or is_super());
grant select, insert, update, delete on blocks to authenticated;

-- ---------------------------------------------------------------------
-- slot engine (shared by the calendar and the public booking page)
-- ---------------------------------------------------------------------
create or replace function slot_settings_(cid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'slot', greatest(5, least(120, coalesce((settings->>'slot_minutes')::int, 30))),
    'capacity', greatest(1, coalesce((settings->>'slot_capacity')::int, 1)),
    'days', greatest(1, least(60, coalesce((settings->>'book_days')::int, 14))),
    'lead_min', greatest(0, coalesce((settings->>'book_lead_minutes')::int, 60)))
  from clinics where id = cid;
$$;

-- all slots of one day for a branch (and doctor) with how many are booked
create or replace function day_slots_(cid uuid, p_branch uuid, p_doctor uuid, p_date date)
returns table(t time, booked int, blocked boolean, past boolean)
language plpgsql stable security definer set search_path = public as $$
declare br branches%rowtype; st jsonb := slot_settings_(cid); hrs jsonb; o time; c time; step interval; s timestamptz; e timestamptz; nowist timestamp := now() at time zone 'Asia/Kolkata';
begin
  select * into br from branches where id = p_branch and clinic_id = cid and active;
  if br.id is null then return; end if;
  hrs := br.hours -> extract(dow from p_date)::int::text;
  if hrs is null or jsonb_typeof(hrs) <> 'array' then return; end if;
  o := (hrs->>0)::time; c := (hrs->>1)::time;
  step := make_interval(mins => (st->>'slot')::int);
  t := o;
  while t + step <= c loop
    s := (p_date + t) at time zone 'Asia/Kolkata'; e := s + step;
    booked := (select count(*) from appointments a where a.clinic_id = cid and a.branch_id = p_branch and a.status not in ('cancelled')
               and (p_doctor is null or a.doctor_id is null or a.doctor_id = p_doctor)
               and a.starts_at < e and a.starts_at + make_interval(mins => a.duration_min) > s);
    blocked := (br.break_from is not null and br.break_to is not null and t < br.break_to and t + step > br.break_from)
            or exists (select 1 from blocks b where b.clinic_id = cid and (b.branch_id is null or b.branch_id = p_branch)
                       and (b.doctor_id is null or p_doctor is null or b.doctor_id = p_doctor) and b.starts_at < e and b.ends_at > s);
    past := (p_date + t) < nowist + make_interval(mins => (st->>'lead_min')::int);
    return next;
    t := t + step;
  end loop;
end $$;

-- logged-in staff: slots for the calendar
create or replace function calendar_slots(p_branch uuid, p_doctor uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := (select clinic_id from branches where id = p_branch);
begin
  if cid is null or not (is_super() or cid = my_clinic()) then raise exception 'Access nahi'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('t', to_char(t, 'HH24:MI'), 'booked', booked, 'blocked', blocked, 'past', past) order by t)
                   from day_slots_(cid, p_branch, p_doctor, p_date)), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- public booking page (no login): book.html?c=<booking_slug>
-- ---------------------------------------------------------------------
create or replace function public_booking_info(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c clinics%rowtype;
begin
  select * into c from clinics where booking_slug = p_slug;
  if c.id is null or not c.active or not c.booking_enabled or (c.licence_until is not null and c.licence_until < (now() at time zone 'Asia/Kolkata')::date) then
    return jsonb_build_object('ok', false, 'message', 'Online booking abhi band hai. Clinic ko call karein.');
  end if;
  return jsonb_build_object('ok', true, 'clinic', c.name, 'phone', c.phone, 'city', c.city, 'settings', slot_settings_(c.id),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'address', b.address, 'map', b.map_link, 'hours', b.hours,
        'break', case when b.break_from is not null then jsonb_build_array(to_char(b.break_from, 'HH24:MI'), to_char(b.break_to, 'HH24:MI')) end) order by b.sort)
      from branches b where b.clinic_id = c.id and b.active), '[]'::jsonb),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'speciality', d.speciality, 'branch_id', d.branch_id) order by d.name)
      from doctors d where d.clinic_id = c.id and d.active), '[]'::jsonb));
end $$;

create or replace function public_slots(p_slug text, p_branch uuid, p_doctor uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cid uuid; st jsonb; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select id into cid from clinics where booking_slug = p_slug and active and booking_enabled;
  if cid is null then return '[]'::jsonb; end if;
  st := slot_settings_(cid);
  if p_date < today or p_date > today + (st->>'days')::int then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_char(t, 'HH24:MI') order by t) from day_slots_(cid, p_branch, p_doctor, p_date)
                   where not blocked and not past and booked < (st->>'capacity')::int), '[]'::jsonb);
end $$;

create or replace function public_book(p_slug text, p_branch uuid, p_doctor uuid, p_date date, p_time text,
                                       p_name text, p_mobile text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid; st jsonb; mob text := norm_mobile(p_mobile); pid uuid; aid uuid; br branches%rowtype; free jsonb; lid uuid;
begin
  select id into cid from clinics where booking_slug = p_slug and active and booking_enabled;
  if cid is null then return jsonb_build_object('ok', false, 'message', 'Online booking abhi band hai.'); end if;
  if mob !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'message', 'Sahi 10 digit mobile number daalein.'); end if;
  if coalesce(trim(p_name), '') = '' then return jsonb_build_object('ok', false, 'message', 'Naam daalein.'); end if;
  select * into br from branches where id = p_branch and clinic_id = cid and active;
  if br.id is null then return jsonb_build_object('ok', false, 'message', 'Branch chunein.'); end if;
  if (select count(*) from appointments a join patients p on p.id = a.patient_id where a.clinic_id = cid and p.mobile = mob
        and a.starts_at > now() and a.status = 'booked' and a.source = 'online') >= 3 then
    return jsonb_build_object('ok', false, 'message', 'Is number se pehle se 3 booking hain. Clinic ko call karein.');
  end if;
  perform pg_advisory_xact_lock(hashtext(cid::text || p_branch::text || p_date::text || p_time));
  free := public_slots(p_slug, p_branch, p_doctor, p_date);
  if not free ? p_time then return jsonb_build_object('ok', false, 'message', 'Ye time ab available nahi hai. Dusra time chunein.'); end if;
  st := slot_settings_(cid);
  select id into pid from patients where clinic_id = cid and mobile = mob order by created_at limit 1;
  if pid is null then
    insert into patients(clinic_id, name, mobile, branch_id, source) values (cid, trim(p_name), mob, p_branch, 'website') returning id into pid;
  end if;
  insert into appointments(clinic_id, branch_id, doctor_id, patient_id, starts_at, duration_min, status, reason, source)
  values (cid, p_branch, p_doctor, pid, (p_date + p_time::time) at time zone 'Asia/Kolkata', (st->>'slot')::int, 'booked', nullif(trim(coalesce(p_note, '')), ''), 'online')
  returning id into aid;
  -- also shows in Leads CRM as a booked lead
  select id into lid from leads where clinic_id = cid and mobile = mob order by created_at desc limit 1;
  if lid is null then
    insert into leads(clinic_id, branch_id, name, mobile, source, campaign, stage, patient_id) values (cid, p_branch, trim(p_name), mob, 'website', 'Online booking', 'booked', pid) returning id into lid;
  else
    update leads set stage = 'booked', patient_id = coalesce(patient_id, pid), last_activity_at = now(), contacts = contacts + 1 where id = lid;
  end if;
  insert into lead_events(clinic_id, lead_id, kind, detail) values (cid, lid, 'form', 'Online booking: ' || to_char(p_date, 'DD-Mon') || ' ' || p_time || ', ' || br.name);
  return jsonb_build_object('ok', true, 'id', aid, 'date', to_char(p_date, 'DD-Mon-YYYY'), 'time', to_char(p_time::time, 'HH12:MI AM'), 'branch', br.name, 'map', br.map_link, 'address', br.address);
end $$;

revoke all on function day_slots_(uuid, uuid, uuid, date) from public, anon, authenticated;
revoke all on function slot_settings_(uuid) from public, anon, authenticated;
grant execute on function calendar_slots(uuid, uuid, date) to authenticated;
grant execute on function public_booking_info(text), public_slots(text, uuid, uuid, date), public_book(text, uuid, uuid, date, text, text, text, text) to anon, authenticated;

-- =====================================================================
-- 17. WhatsApp via Getgabs API (copied from fix_05_getgabs_api.sql)
-- =====================================================================
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- one row per clinic
create table if not exists wa_config (
  clinic_id   uuid primary key references clinics(id) on delete cascade,
  provider    text not null default 'sheet',          -- sheet | getgabs_api
  api_url     text,
  api_key     text,
  campaign_id text,
  lang        text not null default 'en',
  body_tpl    text,                                   -- request body with {{placeholders}}
  headers     jsonb not null default '{"Content-Type":"application/json"}'::jsonb,
  last_test   jsonb,
  updated_at  timestamptz not null default now()
);
alter table wa_config enable row level security;   -- no policies: only the functions below can read it
revoke all on wa_config from anon, authenticated;

-- per template: Getgabs template name + which CRM value goes in {{1}}, {{2}} ...
alter table templates add column if not exists wa_name text;
alter table templates add column if not exists wa_params text[];
alter table message_queue add column if not exists req_id bigint;
alter table message_queue add column if not exists provider_resp text;
create index if not exists mq_req on message_queue(req_id) where req_id is not null;

-- default variable order (same as the ready texts shown in the app); used when a template has none set
create or replace function wa_default_params(k text) returns text[] language sql immutable as $$
  select case k
    when 'lead_welcome'  then array['name','clinic']
    when 'appt_confirm'  then array['name','date','time','branch','map','clinic']
    when 'appt_1day'     then array['name','date','time','branch','map']
    when 'appt_2hr'      then array['name','time','branch','map']
    when 'followup_1day' then array['name','date','branch','map']
    when 'appt_missed'   then array['name','branch','clinic']
    else array['name'] end;
$$;

create or replace function wa_default_body() returns text language sql immutable as $$
  select '{
  "api_key": "{{api_key}}",
  "campaign_id": "{{campaign_id}}",
  "messaging_product": "whatsapp",
  "recipient_type": "individual",
  "to": "{{to}}",
  "type": "template",
  "template": {
    "name": "{{template}}",
    "language": { "code": "{{lang}}" },
    "components": [ { "type": "body", "parameters": {{params}} } ]
  }
}'::text;
$$;

create or replace function wa_can_edit_() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := my_clinic();
begin
  if cid is null then raise exception 'Clinic nahi mila'; end if;
  if not (is_super() or my_role() in ('owner', 'admin')) then raise exception 'Sirf owner / admin WhatsApp settings badal sakte hain'; end if;
  return cid;
end $$;

-- settings for the app (api key masked)
create or replace function wa_config_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := my_clinic(); c wa_config%rowtype;
begin
  if cid is null then raise exception 'Clinic nahi mila'; end if;
  select * into c from wa_config where clinic_id = cid;
  return jsonb_build_object('provider', coalesce(c.provider, 'sheet'), 'api_url', c.api_url, 'campaign_id', c.campaign_id, 'lang', coalesce(c.lang, 'en'),
    'body_tpl', coalesce(c.body_tpl, wa_default_body()), 'default_body', wa_default_body(), 'headers', coalesce(c.headers, '{"Content-Type":"application/json"}'::jsonb),
    'has_key', coalesce(c.api_key, '') <> '', 'key_hint', case when coalesce(c.api_key, '') <> '' then '••••' || right(c.api_key, 4) end,
    'last_test', c.last_test, 'updated_at', c.updated_at);
end $$;

-- save (empty api_key = keep the old one)
create or replace function wa_config_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cid uuid := wa_can_edit_();
begin
  if p ? 'body_tpl' and coalesce(p->>'body_tpl', '') <> '' then
    begin perform replace(replace(p->>'body_tpl', '{{params}}', '[]'), '{{params_list}}', '[]')::jsonb;
    exception when others then raise exception 'Request body sahi JSON nahi hai: %', sqlerrm; end;
  end if;
  insert into wa_config(clinic_id) values (cid) on conflict (clinic_id) do nothing;
  update wa_config set
    provider    = coalesce(nullif(p->>'provider', ''), provider),
    api_url     = case when p ? 'api_url' then nullif(trim(p->>'api_url'), '') else api_url end,
    api_key     = case when coalesce(trim(p->>'api_key'), '') <> '' then trim(p->>'api_key') else api_key end,
    campaign_id = case when p ? 'campaign_id' then nullif(trim(p->>'campaign_id'), '') else campaign_id end,
    lang        = coalesce(nullif(trim(p->>'lang'), ''), lang),
    body_tpl    = case when p ? 'body_tpl' then nullif(p->>'body_tpl', '') else body_tpl end,
    headers     = case when jsonb_typeof(p->'headers') = 'object' then p->'headers' else headers end,
    updated_at  = now()
  where clinic_id = cid;
  return wa_config_get();
end $$;

-- json string escape (without the outer quotes)
create or replace function wa_esc_(v text) returns text language sql immutable as $$
  select substr(to_json(coalesce(v, ''))::text, 2, length(to_json(coalesce(v, ''))::text) - 2);
$$;

-- build the request body for one message
create or replace function wa_body_(c wa_config, t templates, mob text, nm text, v jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare b text := coalesce(c.body_tpl, wa_default_body()); vals text[]; k text; val text;
begin
  vals := array[]::text[];
  foreach k in array coalesce(t.wa_params, wa_default_params(t.key)) loop
    val := coalesce(case when k = 'name' then coalesce(nullif(v->>'name', ''), nm) else v->>k end, '');
    if val = '' then val := '-'; end if;                    -- WhatsApp rejects empty variables
    vals := vals || val;
  end loop;
  b := replace(b, '{{params}}', coalesce((select jsonb_agg(jsonb_build_object('type', 'text', 'text', x))::text from unnest(vals) x), '[]'));
  b := replace(b, '{{params_list}}', coalesce((select jsonb_agg(x)::text from unnest(vals) x), '[]'));
  for i in 1 .. coalesce(array_length(vals, 1), 0) loop b := replace(b, '{{' || i || '}}', wa_esc_(vals[i])); end loop;
  b := replace(b, '{{api_key}}', wa_esc_(c.api_key));
  b := replace(b, '{{campaign_id}}', wa_esc_(c.campaign_id));
  b := replace(b, '{{template}}', wa_esc_(coalesce(nullif(t.wa_name, ''), t.key)));
  b := replace(b, '{{lang}}', wa_esc_(c.lang));
  b := replace(b, '{{to}}', '91' || norm_mobile(mob));
  b := replace(b, '{{to10}}', norm_mobile(mob));
  b := replace(b, '{{name}}', wa_esc_(coalesce(nullif(v->>'name', ''), nm)));
  return b::jsonb;
end $$;

-- send due messages of API clinics (runs every minute)
create or replace function wa_dispatch(p_limit int default 60) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; rid bigint; hdr jsonb;
begin
  for r in
    select m.id, m.to_mobile, m.to_name, m.vars, c as cfg, t as tpl
    from message_queue m
    join wa_config c on c.clinic_id = m.clinic_id and c.provider = 'getgabs_api'
    left join templates t on t.clinic_id = m.clinic_id and t.key = m.template_key
    where m.status = 'queued' and m.send_after <= now()
    order by m.send_after
    limit p_limit
    for update of m skip locked
  loop
    if coalesce((r.cfg).api_url, '') = '' or coalesce((r.cfg).api_key, '') = '' then
      update message_queue set status = 'failed', error = 'Getgabs API URL / key set nahi hai (Settings › WhatsApp)' where id = r.id; continue;
    end if;
    if (r.tpl).id is null or coalesce((r.tpl).wa_name, '') = '' then
      update message_queue set status = 'failed', error = 'Is template ka Getgabs naam set nahi hai (Settings › WhatsApp)' where id = r.id; continue;
    end if;
    begin
      hdr := coalesce((r.cfg).headers, '{}'::jsonb) || '{"Content-Type":"application/json"}'::jsonb;
      rid := net.http_post(url := (r.cfg).api_url, body := wa_body_(r.cfg, r.tpl, r.to_mobile, r.to_name, r.vars), headers := hdr, timeout_milliseconds := 20000);
      update message_queue set status = 'sending', picked_at = now(), req_id = rid where id = r.id;
      n := n + 1;
    exception when others then
      update message_queue set status = 'failed', error = left('Request nahi bana: ' || sqlerrm, 300) where id = r.id;
    end;
  end loop;
  return n;
end $$;

-- read Getgabs replies: 2xx = sent, otherwise failed (runs every minute)
create or replace function wa_collect() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; ok boolean; body text;
begin
  for r in
    select m.id, m.clinic_id, m.ref_type, m.ref_id, m.picked_at, h.status_code, h.content::text as content, h.error_msg, h.id as hid
    from message_queue m left join net._http_response h on h.id = m.req_id
    where m.status = 'sending' and m.req_id is not null
  loop
    if r.hid is null then
      if r.picked_at < now() - interval '10 minutes' then
        update message_queue set status = 'failed', error = 'Getgabs se jawab nahi aaya (timeout)' where id = r.id; n := n + 1;
      end if;
      continue;
    end if;
    body := left(coalesce(r.content, r.error_msg, ''), 500);
    ok := r.status_code between 200 and 299
          and body !~* '"(status|success)"\s*:\s*(false|"false"|"error"|"failed"|0)'
          and body !~* '"error"\s*:\s*(true|\{|"[^"]+")';
    update message_queue set status = case when ok then 'sent' else 'failed' end, sent_at = case when ok then now() end,
           provider_resp = body, error = case when ok then null else left('Getgabs ' || coalesce(r.status_code::text, '') || ': ' || body, 300) end
    where id = r.id;
    if ok and r.ref_type = 'lead' then
      update leads set stage = 'contacted' where id = r.ref_id and stage = 'new';
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- test from the app: sends one message right now, returns the request id
create or replace function wa_test(p_mobile text, p_template text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); c wa_config%rowtype; t templates%rowtype; b branches%rowtype; v jsonb; body jsonb; rid bigint; mob text := norm_mobile(p_mobile);
begin
  if mob !~ '^[6-9][0-9]{9}$' then raise exception 'Sahi 10 digit mobile daalein'; end if;
  select * into c from wa_config where clinic_id = cid;
  if coalesce(c.api_url, '') = '' or coalesce(c.api_key, '') = '' then raise exception 'Pehle API URL aur API key save karein'; end if;
  select * into t from templates where clinic_id = cid and key = p_template;
  if t.id is null then raise exception 'Template nahi mila'; end if;
  if coalesce(t.wa_name, '') = '' then raise exception 'Is template ka Getgabs template naam bharein'; end if;
  select * into b from branches where clinic_id = cid and active order by sort limit 1;
  v := jsonb_build_object('name', 'Test Patient', 'date', to_char((now() at time zone 'Asia/Kolkata')::date + 1, 'DD-Mon-YYYY'), 'time', '11:00 AM',
       'branch', coalesce(b.name, ''), 'map', coalesce(b.map_link, ''), 'doctor', '', 'clinic', (select name from clinics where id = cid));
  body := wa_body_(c, t, mob, 'Test Patient', v);
  rid := net.http_post(url := c.api_url, body := body, headers := coalesce(c.headers, '{}'::jsonb) || '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 20000);
  update wa_config set last_test = jsonb_build_object('req_id', rid, 'at', now(), 'template', p_template, 'mobile', mob) where clinic_id = cid;
  -- body shown back without the api key
  return jsonb_build_object('req_id', rid, 'body', replace(body::text, coalesce(c.api_key, '§'), '••••' || right(c.api_key, 4))::jsonb);
end $$;

create or replace function wa_test_result(p_req bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); h record;
begin
  if not exists (select 1 from wa_config where clinic_id = cid and (last_test->>'req_id')::bigint = p_req) then raise exception 'Ye test aapka nahi hai'; end if;
  select status_code, content::text as content, error_msg, timed_out into h from net._http_response where id = p_req;
  if not found then return jsonb_build_object('done', false); end if;
  return jsonb_build_object('done', true, 'status', h.status_code, 'content', left(coalesce(h.content, ''), 2000), 'error', h.error_msg, 'timed_out', h.timed_out);
end $$;

-- the Sheet bridge must not also pick messages of API clinics
create or replace function bridge_pull(p_key text, p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid; out jsonb;
begin
  select id into cid from clinics where bridge_key = p_key and active;
  if cid is null then raise exception 'wrong key'; end if;
  if exists (select 1 from wa_config where clinic_id = cid and provider = 'getgabs_api') then return '[]'::jsonb; end if;
  with picked as (
    update message_queue m set status = 'sending', picked_at = now()
    where m.id in (select id from message_queue where clinic_id = cid and status = 'queued' and send_after <= now()
                   order by send_after limit greatest(1, least(p_limit, 200)) for update skip locked)
    returning m.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'template', p.template_key, 'tab', t.sheet_tab, 'mobile', p.to_mobile,
           'name', p.to_name, 'vars', p.vars, 'created', p.created_at) order by p.send_after), '[]'::jsonb)
  into out from picked p left join templates t on t.clinic_id = p.clinic_id and t.key = p.template_key;
  return out;
end $$;

revoke all on function wa_dispatch(int), wa_collect(), wa_body_(wa_config, templates, text, text, jsonb), wa_can_edit_() from public, anon, authenticated;
grant execute on function wa_config_get(), wa_config_save(jsonb), wa_test(text, text), wa_test_result(bigint) to authenticated;

-- every minute: read replies, then send what is due
select cron.unschedule(jobid) from cron.job where jobname = 'zeta-wa-api';
select cron.schedule('zeta-wa-api', '* * * * *', $$select public.wa_collect(); select public.wa_dispatch();$$);

-- =====================================================================
-- 18. Getgabs template list + official send format (copied from fix_06_getgabs_templates.sql)
-- =====================================================================
alter table wa_config add column if not exists tpl_url text;
alter table wa_config add column if not exists tpl_method text not null default 'GET';
alter table wa_config add column if not exists remote_templates jsonb;
alter table wa_config add column if not exists remote_at timestamptz;
alter table wa_config add column if not exists last_fetch bigint;
alter table templates add column if not exists wa_lang text;

create or replace function wa_config_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := my_clinic(); c wa_config%rowtype;
begin
  if cid is null then raise exception 'Clinic nahi mila'; end if;
  select * into c from wa_config where clinic_id = cid;
  return jsonb_build_object('provider', coalesce(c.provider, 'sheet'), 'api_url', c.api_url, 'campaign_id', c.campaign_id, 'lang', coalesce(c.lang, 'en'),
    'body_tpl', coalesce(c.body_tpl, wa_default_body()), 'default_body', wa_default_body(), 'headers', coalesce(c.headers, '{"Content-Type":"application/json"}'::jsonb),
    'has_key', coalesce(c.api_key, '') <> '', 'key_hint', case when coalesce(c.api_key, '') <> '' then '••••' || right(c.api_key, 4) end,
    'tpl_url', c.tpl_url, 'tpl_method', coalesce(c.tpl_method, 'GET'), 'remote_templates', coalesce(c.remote_templates, '[]'::jsonb), 'remote_at', c.remote_at,
    'last_test', c.last_test, 'updated_at', c.updated_at);
end $$;

create or replace function wa_config_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cid uuid := wa_can_edit_();
begin
  if p ? 'body_tpl' and coalesce(p->>'body_tpl', '') <> '' then
    begin perform replace(replace(p->>'body_tpl', '{{params}}', '[]'), '{{params_list}}', '[]')::jsonb;
    exception when others then raise exception 'Request body sahi JSON nahi hai: %', sqlerrm; end;
  end if;
  insert into wa_config(clinic_id) values (cid) on conflict (clinic_id) do nothing;
  update wa_config set
    provider    = coalesce(nullif(p->>'provider', ''), provider),
    api_url     = case when p ? 'api_url' then nullif(trim(p->>'api_url'), '') else api_url end,
    api_key     = case when coalesce(trim(p->>'api_key'), '') <> '' then trim(p->>'api_key') else api_key end,
    campaign_id = case when p ? 'campaign_id' then nullif(trim(p->>'campaign_id'), '') else campaign_id end,
    lang        = coalesce(nullif(trim(p->>'lang'), ''), lang),
    body_tpl    = case when p ? 'body_tpl' then nullif(p->>'body_tpl', '') else body_tpl end,
    headers     = case when jsonb_typeof(p->'headers') = 'object' then p->'headers' else headers end,
    tpl_url     = case when p ? 'tpl_url' then nullif(trim(p->>'tpl_url'), '') else tpl_url end,
    tpl_method  = case when upper(p->>'tpl_method') in ('GET', 'POST') then upper(p->>'tpl_method') else tpl_method end,
    remote_templates = case when jsonb_typeof(p->'remote_templates') = 'array' then p->'remote_templates' else remote_templates end,
    remote_at   = case when jsonb_typeof(p->'remote_templates') = 'array' then now() else remote_at end,
    updated_at  = now()
  where clinic_id = cid;
  return wa_config_get();
end $$;

-- ask Getgabs for the template list (api key goes as ?api_key=, api_key header and Bearer token)
create or replace function wa_fetch_templates() returns bigint
language plpgsql security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); c wa_config%rowtype; rid bigint; hdr jsonb;
begin
  select * into c from wa_config where clinic_id = cid;
  if coalesce(c.api_key, '') = '' then raise exception 'Pehle Getgabs API key save karein'; end if;
  if coalesce(c.tpl_url, '') = '' then raise exception 'Pehle "Templates list URL" save karein'; end if;
  hdr := coalesce(c.headers, '{}'::jsonb) || jsonb_build_object('Content-Type', 'application/json', 'api_key', c.api_key, 'Authorization', 'Bearer ' || c.api_key);
  if c.tpl_method = 'POST' then
    rid := net.http_post(url := c.tpl_url, body := jsonb_build_object('api_key', c.api_key), headers := hdr, timeout_milliseconds := 30000);
  else
    rid := net.http_get(url := c.tpl_url, params := jsonb_build_object('api_key', c.api_key), headers := hdr, timeout_milliseconds := 30000);
  end if;
  update wa_config set last_fetch = rid where clinic_id = cid;
  return rid;
end $$;

create or replace function wa_fetch_result(p_req bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); h record; k text;
begin
  if not exists (select 1 from wa_config where clinic_id = cid and last_fetch = p_req) then raise exception 'Ye request aapki nahi hai'; end if;
  select status_code, content::text as content, error_msg, timed_out into h from net._http_response where id = p_req;
  if not found then return jsonb_build_object('done', false); end if;
  select api_key into k from wa_config where clinic_id = cid;
  return jsonb_build_object('done', true, 'status', h.status_code, 'error', h.error_msg, 'timed_out', h.timed_out,
    'content', replace(left(coalesce(h.content, ''), 400000), coalesce(nullif(k, ''), '§§'), '••••'));
end $$;

-- per-template language wins over the clinic default
create or replace function wa_body_(c wa_config, t templates, mob text, nm text, v jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare b text := coalesce(c.body_tpl, wa_default_body()); vals text[]; k text; val text;
begin
  vals := array[]::text[];
  foreach k in array coalesce(t.wa_params, wa_default_params(t.key)) loop
    val := coalesce(case when k = 'name' then coalesce(nullif(v->>'name', ''), nm) else v->>k end, '');
    if val = '' then val := '-'; end if;
    vals := vals || val;
  end loop;
  b := replace(b, '{{params}}', coalesce((select jsonb_agg(jsonb_build_object('type', 'text', 'text', x))::text from unnest(vals) x), '[]'));
  b := replace(b, '{{params_list}}', coalesce((select jsonb_agg(x)::text from unnest(vals) x), '[]'));
  for i in 1 .. coalesce(array_length(vals, 1), 0) loop b := replace(b, '{{' || i || '}}', wa_esc_(vals[i])); end loop;
  b := replace(b, '{{api_key}}', wa_esc_(c.api_key));
  b := replace(b, '{{campaign_id}}', wa_esc_(c.campaign_id));
  b := replace(b, '{{template}}', wa_esc_(coalesce(nullif(t.wa_name, ''), t.key)));
  b := replace(b, '{{lang}}', wa_esc_(coalesce(nullif(t.wa_lang, ''), c.lang)));
  b := replace(b, '{{to}}', '91' || norm_mobile(mob));
  b := replace(b, '{{to10}}', norm_mobile(mob));
  b := replace(b, '{{name}}', wa_esc_(coalesce(nullif(v->>'name', ''), nm)));
  return b::jsonb;
end $$;

-- send due messages of API clinics (runs every minute); no Getgabs template chosen = skip quietly
create or replace function wa_dispatch(p_limit int default 60) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; rid bigint; hdr jsonb;
begin
  for r in
    select m.id, m.to_mobile, m.to_name, m.vars, c as cfg, t as tpl
    from message_queue m
    join wa_config c on c.clinic_id = m.clinic_id and c.provider = 'getgabs_api'
    left join templates t on t.clinic_id = m.clinic_id and t.key = m.template_key
    where m.status = 'queued' and m.send_after <= now()
    order by m.send_after
    limit p_limit
    for update of m skip locked
  loop
    if coalesce((r.cfg).api_url, '') = '' or coalesce((r.cfg).api_key, '') = '' then
      update message_queue set status = 'failed', error = 'Getgabs API URL / key set nahi hai (Settings › WhatsApp)' where id = r.id; continue;
    end if;
    if coalesce((r.cfg).sender, '') = '' then
      update message_queue set status = 'failed', error = 'Sender number set nahi hai (Settings › WhatsApp)' where id = r.id; continue;
    end if;
    if (r.tpl).id is null or coalesce((r.tpl).wa_name, '') = '' then
      update message_queue set status = 'cancelled', error = 'Is message ke liye Getgabs template chuna nahi gaya (Settings › WhatsApp)' where id = r.id; continue;
    end if;
    begin
      hdr := coalesce((r.cfg).headers, '{}'::jsonb) || '{"Content-Type":"application/json"}'::jsonb;
      rid := net.http_post(url := (r.cfg).api_url, body := wa_body_(r.cfg, r.tpl, r.to_mobile, r.to_name, r.vars), headers := hdr, timeout_milliseconds := 20000);
      update message_queue set status = 'sending', picked_at = now(), req_id = rid where id = r.id;
      n := n + 1;
    exception when others then
      update message_queue set status = 'failed', error = left('Request nahi bana: ' || sqlerrm, 300) where id = r.id;
    end;
  end loop;
  return n;
end $$;

revoke all on function wa_body_(wa_config, templates, text, text, jsonb), wa_dispatch(int) from public, anon, authenticated;
grant execute on function wa_fetch_templates(), wa_fetch_result(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- Getgabs official send format (docs: /whatsappbusiness/send-templated-message)
-- body: api_key, sender, campaign_id, messaging_product, recipient_type, to, type, template{name, language{code}, components}
-- ---------------------------------------------------------------------
alter table wa_config add column if not exists sender text;
alter table wa_config alter column api_url set default 'https://app.getgabs.com/whatsappbusiness/send-templated-message';

create or replace function wa_default_body() returns text language sql immutable as $$
  select '{
  "api_key": "{{api_key}}",
  "sender": "{{sender}}",
  "campaign_id": "{{campaign_id}}",
  "messaging_product": "whatsapp",
  "recipient_type": "individual",
  "to": "{{to}}",
  "type": "template",
  "template": {
    "name": "{{template}}",
    "language": { "code": "{{lang}}" },
    "components": [ { "type": "body", "parameters": {{params}} } ]
  }
}'::text;
$$;
-- old default body (without sender) -> use the new default
update wa_config set body_tpl = null where body_tpl is not null and body_tpl not like '%{{sender}}%' and body_tpl like '%"campaign_id": "{{campaign_id}}"%';
update wa_config set api_url = 'https://app.getgabs.com/whatsappbusiness/send-templated-message' where api_url is null;

create or replace function wa_config_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := my_clinic(); c wa_config%rowtype;
begin
  if cid is null then raise exception 'Clinic nahi mila'; end if;
  select * into c from wa_config where clinic_id = cid;
  return jsonb_build_object('provider', coalesce(c.provider, 'sheet'),
    'api_url', coalesce(c.api_url, 'https://app.getgabs.com/whatsappbusiness/send-templated-message'), 'sender', c.sender,
    'campaign_id', c.campaign_id, 'lang', coalesce(c.lang, 'en'),
    'body_tpl', coalesce(c.body_tpl, wa_default_body()), 'default_body', wa_default_body(), 'headers', coalesce(c.headers, '{"Content-Type":"application/json"}'::jsonb),
    'has_key', coalesce(c.api_key, '') <> '', 'key_hint', case when coalesce(c.api_key, '') <> '' then '••••' || right(c.api_key, 4) end,
    'tpl_url', c.tpl_url, 'tpl_method', coalesce(c.tpl_method, 'GET'), 'remote_templates', coalesce(c.remote_templates, '[]'::jsonb), 'remote_at', c.remote_at,
    'last_test', c.last_test, 'updated_at', c.updated_at);
end $$;

create or replace function wa_config_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); snd text;
begin
  if p ? 'body_tpl' and coalesce(p->>'body_tpl', '') <> '' then
    begin perform replace(replace(p->>'body_tpl', '{{params}}', '[]'), '{{params_list}}', '[]')::jsonb;
    exception when others then raise exception 'Request body sahi JSON nahi hai: %', sqlerrm; end;
  end if;
  if p ? 'sender' then
    snd := regexp_replace(coalesce(p->>'sender', ''), '\D', '', 'g');
    if length(snd) = 10 then snd := '91' || snd; end if;
    if snd <> '' and snd !~ '^[0-9]{11,15}$' then raise exception 'Sender number sahi nahi hai (jaise 919876543210)'; end if;
  end if;
  insert into wa_config(clinic_id) values (cid) on conflict (clinic_id) do nothing;
  update wa_config set
    provider    = coalesce(nullif(p->>'provider', ''), provider),
    api_url     = case when p ? 'api_url' then nullif(trim(p->>'api_url'), '') else api_url end,
    api_key     = case when coalesce(trim(p->>'api_key'), '') <> '' then trim(p->>'api_key') else api_key end,
    sender      = case when p ? 'sender' then nullif(snd, '') else sender end,
    campaign_id = case when p ? 'campaign_id' then nullif(trim(p->>'campaign_id'), '') else campaign_id end,
    lang        = coalesce(nullif(trim(p->>'lang'), ''), lang),
    body_tpl    = case when p ? 'body_tpl' then nullif(p->>'body_tpl', '') else body_tpl end,
    headers     = case when jsonb_typeof(p->'headers') = 'object' then p->'headers' else headers end,
    tpl_url     = case when p ? 'tpl_url' then nullif(trim(p->>'tpl_url'), '') else tpl_url end,
    tpl_method  = case when upper(p->>'tpl_method') in ('GET', 'POST') then upper(p->>'tpl_method') else tpl_method end,
    remote_templates = case when jsonb_typeof(p->'remote_templates') = 'array' then p->'remote_templates' else remote_templates end,
    remote_at   = case when jsonb_typeof(p->'remote_templates') = 'array' then now() else remote_at end,
    updated_at  = now()
  where clinic_id = cid;
  return wa_config_get();
end $$;

-- {{sender}} added; template without variables -> no "components" (Getgabs example has none)
create or replace function wa_body_(c wa_config, t templates, mob text, nm text, v jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare b text := coalesce(c.body_tpl, wa_default_body()); vals text[]; k text; val text; j jsonb;
begin
  vals := array[]::text[];
  foreach k in array coalesce(t.wa_params, wa_default_params(t.key)) loop
    val := coalesce(case when k = 'name' then coalesce(nullif(v->>'name', ''), nm) else v->>k end, '');
    if val = '' then val := '-'; end if;
    vals := vals || val;
  end loop;
  b := replace(b, '{{params}}', coalesce((select jsonb_agg(jsonb_build_object('type', 'text', 'text', x))::text from unnest(vals) x), '[]'));
  b := replace(b, '{{params_list}}', coalesce((select jsonb_agg(x)::text from unnest(vals) x), '[]'));
  for i in 1 .. coalesce(array_length(vals, 1), 0) loop b := replace(b, '{{' || i || '}}', wa_esc_(vals[i])); end loop;
  b := replace(b, '{{api_key}}', wa_esc_(c.api_key));
  b := replace(b, '{{sender}}', wa_esc_(c.sender));
  b := replace(b, '{{campaign_id}}', wa_esc_(c.campaign_id));
  b := replace(b, '{{template}}', wa_esc_(coalesce(nullif(t.wa_name, ''), t.key)));
  b := replace(b, '{{lang}}', wa_esc_(coalesce(nullif(t.wa_lang, ''), c.lang)));
  b := replace(b, '{{to}}', '91' || norm_mobile(mob));
  b := replace(b, '{{to10}}', norm_mobile(mob));
  b := replace(b, '{{name}}', wa_esc_(coalesce(nullif(v->>'name', ''), nm)));
  j := b::jsonb;
  if coalesce(array_length(vals, 1), 0) = 0 and j #> '{template,components}' is not null then j := j #- '{template,components}'; end if;
  if coalesce(c.campaign_id, '') = '' and j ? 'campaign_id' then j := j - 'campaign_id'; end if;   -- campaign is optional
  return j;
end $$;
revoke all on function wa_body_(wa_config, templates, text, text, jsonb) from public, anon, authenticated;

-- sender is required by Getgabs
create or replace function wa_test(p_mobile text, p_template text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); c wa_config%rowtype; t templates%rowtype; b branches%rowtype; v jsonb; body jsonb; rid bigint; mob text := norm_mobile(p_mobile);
begin
  if mob !~ '^[6-9][0-9]{9}$' then raise exception 'Sahi 10 digit mobile daalein'; end if;
  select * into c from wa_config where clinic_id = cid;
  if coalesce(c.api_url, '') = '' or coalesce(c.api_key, '') = '' then raise exception 'Pehle API URL aur API key save karein'; end if;
  if coalesce(c.sender, '') = '' then raise exception 'Pehle Sender number (aapka Getgabs WhatsApp number) save karein'; end if;
  select * into t from templates where clinic_id = cid and key = p_template;
  if t.id is null then raise exception 'Template nahi mila'; end if;
  if coalesce(t.wa_name, '') = '' then raise exception 'Is message ke liye Getgabs template chunein'; end if;
  select * into b from branches where clinic_id = cid and active order by sort limit 1;
  v := jsonb_build_object('name', 'Test Patient', 'date', to_char((now() at time zone 'Asia/Kolkata')::date + 1, 'DD-Mon-YYYY'), 'time', '11:00 AM',
       'branch', coalesce(b.name, ''), 'map', coalesce(b.map_link, ''), 'doctor', '', 'clinic', (select name from clinics where id = cid));
  body := wa_body_(c, t, mob, 'Test Patient', v);
  rid := net.http_post(url := c.api_url, body := body, headers := coalesce(c.headers, '{}'::jsonb) || '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 20000);
  update wa_config set last_test = jsonb_build_object('req_id', rid, 'at', now(), 'template', p_template, 'mobile', mob) where clinic_id = cid;
  return jsonb_build_object('req_id', rid, 'body', replace(body::text, coalesce(c.api_key, '§'), '••••' || right(c.api_key, 4))::jsonb);
end $$;
grant execute on function wa_test(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Template list via Getgabs partner API: 1) getSessionToken (api_key) -> 2) list URL with Bearer token
-- ---------------------------------------------------------------------
alter table wa_config add column if not exists token_url text not null default 'https://app.getgabs.com/partners/getSessionToken';
alter table wa_config add column if not exists fetch_stage text;

create or replace function wa_fetch_templates() returns bigint
language plpgsql security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); c wa_config%rowtype; rid bigint;
begin
  select * into c from wa_config where clinic_id = cid;
  if coalesce(c.api_key, '') = '' then raise exception 'Pehle Getgabs API key save karein'; end if;
  if coalesce(c.tpl_url, '') = '' then raise exception 'Pehle "Templates list URL" save karein'; end if;
  rid := net.http_post(url := c.token_url, body := jsonb_build_object('api_key', c.api_key),
                       headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 30000);
  update wa_config set last_fetch = rid, fetch_stage = 'token' where clinic_id = cid;
  return rid;
end $$;

create or replace function wa_fetch_result(p_req bigint) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); c wa_config%rowtype; h record; tok text; rid bigint; hdr jsonb; body text;
begin
  select * into c from wa_config where clinic_id = cid;
  if c.last_fetch is distinct from p_req then raise exception 'Ye request aapki nahi hai'; end if;
  select status_code, content::text as content, error_msg, timed_out into h from net._http_response where id = p_req;
  if not found then return jsonb_build_object('done', false, 'stage', c.fetch_stage); end if;
  body := coalesce(h.content, '');
  if c.fetch_stage = 'token' then
    tok := substring(body from '"(?:token|session_token|sessionToken|access_token|accessToken|bearer_token|bearerToken)"\s*:\s*"([^"]+)"');
    if tok is null and body ~ '^\s*"?[A-Za-z0-9._\-]{20,}"?\s*$' then tok := trim(both '" ' from body); end if;
    if tok is null then
      return jsonb_build_object('done', true, 'stage', 'token', 'status', h.status_code, 'error', coalesce(h.error_msg, 'Session token nahi mila'),
        'content', replace(left(body, 4000), coalesce(nullif(c.api_key, ''), '§§'), '••••'));
    end if;
    hdr := coalesce(c.headers, '{}'::jsonb) || jsonb_build_object('Content-Type', 'application/json', 'X-Requested-With', 'XMLHttpRequest', 'Authorization', 'Bearer ' || tok);
    if c.tpl_method = 'POST' then
      rid := net.http_post(url := c.tpl_url, body := '{}'::jsonb, headers := hdr, timeout_milliseconds := 30000);
    else
      rid := net.http_get(url := c.tpl_url, headers := hdr, timeout_milliseconds := 30000);
    end if;
    update wa_config set last_fetch = rid, fetch_stage = 'list' where clinic_id = cid;
    return jsonb_build_object('done', false, 'stage', 'list', 'next', rid);
  end if;
  return jsonb_build_object('done', true, 'stage', 'list', 'status', h.status_code, 'error', h.error_msg, 'timed_out', h.timed_out,
    'content', replace(left(body, 400000), coalesce(nullif(c.api_key, ''), '§§'), '••••'));
end $$;
grant execute on function wa_fetch_templates(), wa_fetch_result(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- Getgabs "Fetch All Templates": POST /partners/api/template/fetchAll
--   headers: Authorization: Bearer <session token>   body: {"adminauthToken": api_key, "searchValue": ""}
--   response is paginated ({current_page, data[], last_page ...}) -> collect every page
-- ---------------------------------------------------------------------
alter table wa_config add column if not exists fetch_acc jsonb;
alter table wa_config add column if not exists fetch_page int;
alter table wa_config add column if not exists fetch_token text;
alter table wa_config alter column tpl_url set default 'https://app.getgabs.com/partners/api/template/fetchAll';
alter table wa_config alter column tpl_method set default 'POST';
update wa_config set tpl_url = 'https://app.getgabs.com/partners/api/template/fetchAll', tpl_method = 'POST' where tpl_url is null;

create or replace function wa_list_req_(c wa_config, tok text, pg int) returns bigint
language plpgsql security definer set search_path = public as $$
declare hdr jsonb := coalesce(c.headers, '{}'::jsonb) || jsonb_build_object('Content-Type', 'application/json', 'X-Requested-With', 'XMLHttpRequest', 'Authorization', 'Bearer ' || tok);
        u text := coalesce(nullif(c.tpl_url, ''), 'https://app.getgabs.com/partners/api/template/fetchAll');
begin
  if pg > 1 then u := u || case when position('?' in u) > 0 then '&' else '?' end || 'page=' || pg; end if;
  if coalesce(c.tpl_method, 'POST') = 'GET' then
    return net.http_get(url := u, params := jsonb_build_object('adminauthToken', c.api_key, 'searchValue', ''), headers := hdr, timeout_milliseconds := 30000);
  end if;
  return net.http_post(url := u, body := jsonb_build_object('adminauthToken', c.api_key, 'searchValue', '', 'page', pg), headers := hdr, timeout_milliseconds := 30000);
end $$;

create or replace function wa_fetch_templates() returns bigint
language plpgsql security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); c wa_config%rowtype; rid bigint;
begin
  select * into c from wa_config where clinic_id = cid;
  if coalesce(c.api_key, '') = '' then raise exception 'Pehle Getgabs API key save karein'; end if;
  rid := net.http_post(url := c.token_url, body := jsonb_build_object('api_key', c.api_key),
                       headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 30000);
  update wa_config set last_fetch = rid, fetch_stage = 'token', fetch_acc = '[]'::jsonb, fetch_page = 0, fetch_token = null where clinic_id = cid;
  return rid;
end $$;

create or replace function wa_fetch_result(p_req bigint) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); c wa_config%rowtype; h record; tok text; rid bigint; body text; j jsonb; arr jsonb; cur int; last int;
begin
  select * into c from wa_config where clinic_id = cid;
  if c.last_fetch is distinct from p_req then raise exception 'Ye request aapki nahi hai'; end if;
  select status_code, content::text as content, error_msg, timed_out into h from net._http_response where id = p_req;
  if not found then return jsonb_build_object('done', false, 'stage', c.fetch_stage, 'page', c.fetch_page); end if;
  body := coalesce(h.content, '');

  if c.fetch_stage = 'token' then
    tok := substring(body from '"(?:token|session_token|sessionToken|access_token|accessToken|bearer_token|bearerToken)"\s*:\s*"([^"]+)"');
    if tok is null and body ~ '^\s*"?[A-Za-z0-9._\-|]{20,}"?\s*$' then tok := trim(both '" ' from body); end if;
    if tok is null then
      update wa_config set fetch_stage = null where clinic_id = cid;
      return jsonb_build_object('done', true, 'stage', 'token', 'status', h.status_code, 'error', coalesce(h.error_msg, 'Session token nahi mila'),
        'content', replace(left(body, 4000), coalesce(nullif(c.api_key, ''), '§§'), '••••'));
    end if;
    rid := wa_list_req_(c, tok, 1);
    update wa_config set last_fetch = rid, fetch_stage = 'list', fetch_page = 1, fetch_token = tok where clinic_id = cid;
    return jsonb_build_object('done', false, 'stage', 'list', 'page', 1, 'next', rid);
  end if;

  -- list page
  begin j := body::jsonb; exception when others then j := null; end;
  arr := case when j is null then null
              when jsonb_typeof(j) = 'array' then j
              when jsonb_typeof(j->'data') = 'array' then j->'data'
              when jsonb_typeof(j->'data'->'data') = 'array' then j->'data'->'data'
              when jsonb_typeof(j->'templates') = 'array' then j->'templates' end;
  if h.status_code not between 200 and 299 or arr is null then
    update wa_config set fetch_stage = null, fetch_token = null where clinic_id = cid;
    return jsonb_build_object('done', true, 'stage', 'list', 'status', h.status_code, 'error', h.error_msg, 'timed_out', h.timed_out,
      'content', replace(left(body, 20000), coalesce(nullif(c.api_key, ''), '§§'), '••••'));
  end if;
  cur  := coalesce((coalesce(j->'data', j)->>'current_page')::int, (j->>'current_page')::int, c.fetch_page);
  last := coalesce((j->>'last_page')::int, (j->'data'->>'last_page')::int, (j->'meta'->>'last_page')::int, cur);
  if coalesce(j->>'next_page_url', j->'data'->>'next_page_url', j->'links'->>'next', '') <> '' then last := greatest(last, cur + 1); end if;
  c.fetch_acc := coalesce(c.fetch_acc, '[]'::jsonb) || arr;
  if cur < last and cur < 30 and jsonb_array_length(arr) > 0 then
    rid := wa_list_req_(c, c.fetch_token, cur + 1);
    update wa_config set last_fetch = rid, fetch_page = cur + 1, fetch_acc = c.fetch_acc where clinic_id = cid;
    return jsonb_build_object('done', false, 'stage', 'list', 'page', cur + 1, 'of', last, 'next', rid);
  end if;
  update wa_config set fetch_stage = null, fetch_token = null, fetch_acc = null where clinic_id = cid;
  return jsonb_build_object('done', true, 'stage', 'list', 'status', h.status_code, 'pages', cur,
    'content', replace(jsonb_build_object('data', c.fetch_acc)::text, coalesce(nullif(c.api_key, ''), '§§'), '••••'));
end $$;
revoke all on function wa_list_req_(wa_config, text, int) from public, anon, authenticated;
grant execute on function wa_fetch_templates(), wa_fetch_result(bigint) to authenticated;

-- get: return the new defaults too
create or replace function wa_config_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := my_clinic(); c wa_config%rowtype;
begin
  if cid is null then raise exception 'Clinic nahi mila'; end if;
  select * into c from wa_config where clinic_id = cid;
  return jsonb_build_object('provider', coalesce(c.provider, 'sheet'),
    'api_url', coalesce(c.api_url, 'https://app.getgabs.com/whatsappbusiness/send-templated-message'), 'sender', c.sender,
    'campaign_id', c.campaign_id, 'lang', coalesce(c.lang, 'en'),
    'body_tpl', coalesce(c.body_tpl, wa_default_body()), 'default_body', wa_default_body(), 'headers', coalesce(c.headers, '{"Content-Type":"application/json"}'::jsonb),
    'has_key', coalesce(c.api_key, '') <> '', 'key_hint', case when coalesce(c.api_key, '') <> '' then '••••' || right(c.api_key, 4) end,
    'tpl_url', coalesce(c.tpl_url, 'https://app.getgabs.com/partners/api/template/fetchAll'), 'tpl_method', coalesce(c.tpl_method, 'POST'),
    'remote_templates', coalesce(c.remote_templates, '[]'::jsonb), 'remote_at', c.remote_at,
    'last_test', c.last_test, 'updated_at', c.updated_at);
end $$;

-- ---------------------------------------------------------------------
-- Send ANY Getgabs template to anyone (patient / lead / number) + template texts typed by the clinic
-- ---------------------------------------------------------------------
alter table wa_config add column if not exists tpl_texts jsonb not null default '{}'::jsonb;

-- stop paging when Getgabs returns the same page again
create or replace function wa_fetch_result(p_req bigint) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare cid uuid := wa_can_edit_(); c wa_config%rowtype; h record; tok text; rid bigint; body text; j jsonb; arr jsonb; cur int; last int;
begin
  select * into c from wa_config where clinic_id = cid;
  if c.last_fetch is distinct from p_req then raise exception 'Ye request aapki nahi hai'; end if;
  select status_code, content::text as content, error_msg, timed_out into h from net._http_response where id = p_req;
  if not found then return jsonb_build_object('done', false, 'stage', c.fetch_stage, 'page', c.fetch_page); end if;
  body := coalesce(h.content, '');
  if c.fetch_stage = 'token' then
    tok := substring(body from '"(?:token|session_token|sessionToken|access_token|accessToken|bearer_token|bearerToken)"\s*:\s*"([^"]+)"');
    if tok is null and body ~ '^\s*"?[A-Za-z0-9._\-|]{20,}"?\s*$' then tok := trim(both '" ' from body); end if;
    if tok is null then
      update wa_config set fetch_stage = null where clinic_id = cid;
      return jsonb_build_object('done', true, 'stage', 'token', 'status', h.status_code, 'error', coalesce(h.error_msg, 'Session token nahi mila'),
        'content', replace(left(body, 4000), coalesce(nullif(c.api_key, ''), '§§'), '••••'));
    end if;
    rid := wa_list_req_(c, tok, 1);
    update wa_config set last_fetch = rid, fetch_stage = 'list', fetch_page = 1, fetch_token = tok where clinic_id = cid;
    return jsonb_build_object('done', false, 'stage', 'list', 'page', 1, 'next', rid);
  end if;
  begin j := body::jsonb; exception when others then j := null; end;
  arr := case when j is null then null
              when jsonb_typeof(j) = 'array' then j
              when jsonb_typeof(j->'data') = 'array' then j->'data'
              when jsonb_typeof(j->'data'->'data') = 'array' then j->'data'->'data'
              when jsonb_typeof(j->'templates') = 'array' then j->'templates' end;
  if h.status_code not between 200 and 299 or arr is null then
    update wa_config set fetch_stage = null, fetch_token = null where clinic_id = cid;
    return jsonb_build_object('done', true, 'stage', 'list', 'status', h.status_code, 'error', h.error_msg, 'timed_out', h.timed_out,
      'content', replace(left(body, 20000), coalesce(nullif(c.api_key, ''), '§§'), '••••'));
  end if;
  cur  := coalesce((coalesce(j->'data', j)->>'current_page')::int, (j->>'current_page')::int, c.fetch_page);
  last := coalesce((j->>'last_page')::int, (j->'data'->>'last_page')::int, (j->'meta'->>'last_page')::int, cur);
  if coalesce(j->>'next_page_url', j->'data'->>'next_page_url', j->'links'->>'next', '') <> '' then last := greatest(last, cur + 1); end if;
  -- same page again (server ignored ?page=) -> finish
  if c.fetch_page > 1 and jsonb_array_length(arr) > 0 and coalesce(c.fetch_acc, '[]'::jsonb) @> arr then last := 0; end if;
  if last > 0 then c.fetch_acc := coalesce(c.fetch_acc, '[]'::jsonb) || arr; end if;
  if last > cur and cur < 30 and jsonb_array_length(arr) > 0 then
    rid := wa_list_req_(c, c.fetch_token, cur + 1);
    update wa_config set last_fetch = rid, fetch_page = cur + 1, fetch_acc = c.fetch_acc where clinic_id = cid;
    return jsonb_build_object('done', false, 'stage', 'list', 'page', cur + 1, 'of', last, 'next', rid);
  end if;
  update wa_config set fetch_stage = null, fetch_token = null, fetch_acc = null where clinic_id = cid;
  return jsonb_build_object('done', true, 'stage', 'list', 'status', h.status_code, 'pages', cur,
    'content', replace(jsonb_build_object('data', c.fetch_acc)::text, coalesce(nullif(c.api_key, ''), '§§'), '••••'));
end $$;

-- texts the clinic types for Getgabs templates (Getgabs list has no text)
create or replace function wa_set_text(p_name text, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cid uuid := wa_can_edit_();
begin
  insert into wa_config(clinic_id) values (cid) on conflict (clinic_id) do nothing;
  update wa_config set tpl_texts = case when coalesce(trim(p_body), '') = '' then tpl_texts - p_name else tpl_texts || jsonb_build_object(p_name, p_body) end where clinic_id = cid;
  return (select tpl_texts from wa_config where clinic_id = cid);
end $$;

-- one reply -> sent / failed (used by cron and by the app right after a direct send)
create or replace function wa_collect_one_(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare m message_queue%rowtype; h record; ok boolean; body text;
begin
  select * into m from message_queue where id = p_id;
  if m.id is null or m.status <> 'sending' or m.req_id is null then return m.status; end if;
  select status_code, content::text as content, error_msg into h from net._http_response where id = m.req_id;
  if not found then
    if m.picked_at < now() - interval '10 minutes' then
      update message_queue set status = 'failed', error = 'Getgabs se jawab nahi aaya (timeout)' where id = m.id; return 'failed';
    end if;
    return 'sending';
  end if;
  body := left(coalesce(h.content, h.error_msg, ''), 500);
  ok := h.status_code between 200 and 299
        and body !~* '"(status|success)"\s*:\s*(false|"false"|"error"|"failed"|0)'
        and body !~* '"error"\s*:\s*(true|\{|"[^"]+")';
  update message_queue set status = case when ok then 'sent' else 'failed' end, sent_at = case when ok then now() end,
         provider_resp = body, error = case when ok then null else left('Getgabs ' || coalesce(h.status_code::text, '') || ': ' || body, 300) end
  where id = m.id;
  if ok and m.ref_type = 'lead' then update leads set stage = 'contacted' where id = m.ref_id and stage = 'new'; end if;
  return case when ok then 'sent' else 'failed' end;
end $$;

create or replace function wa_collect() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from message_queue where status = 'sending' and req_id is not null loop
    if wa_collect_one_(r.id) <> 'sending' then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- staff sends any Getgabs template now; logged in message_queue as 'gg:<template>'
create or replace function wa_send_direct(p_mobile text, p_to_name text, p_template text, p_lang text, p_vars text[], p_ref_type text default null, p_ref_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid := my_clinic(); c wa_config%rowtype; t templates%rowtype; mob text := norm_mobile(p_mobile); v jsonb := '{}'::jsonb; ks text[] := array[]::text[]; body jsonb; rid bigint; mid uuid;
begin
  if cid is null then raise exception 'Clinic nahi mila'; end if;
  if mob !~ '^[6-9][0-9]{9}$' then raise exception 'Sahi 10 digit mobile daalein'; end if;
  if coalesce(trim(p_template), '') = '' then raise exception 'Template chunein'; end if;
  select * into c from wa_config where clinic_id = cid;
  if coalesce(c.api_key, '') = '' or coalesce(c.sender, '') = '' then raise exception 'Pehle Settings › WhatsApp mein Getgabs API key aur Sender number save karein'; end if;
  for i in 1 .. coalesce(array_length(p_vars, 1), 0) loop
    if coalesce(trim(p_vars[i]), '') = '' then raise exception 'Variable {{%}} khaali hai', i; end if;
    v := v || jsonb_build_object('v' || i, p_vars[i]); ks := ks || ('v' || i);
  end loop;
  t.key := 'gg:' || p_template; t.wa_name := p_template; t.wa_lang := nullif(p_lang, ''); t.wa_params := ks;
  body := wa_body_(c, t, mob, coalesce(p_to_name, ''), v);
  rid := net.http_post(url := coalesce(c.api_url, 'https://app.getgabs.com/whatsappbusiness/send-templated-message'), body := body,
                       headers := coalesce(c.headers, '{}'::jsonb) || '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 20000);
  insert into message_queue(clinic_id, template_key, to_mobile, to_name, vars, status, send_after, picked_at, req_id, ref_type, ref_id, dedupe_key)
  values (cid, 'gg:' || p_template, mob, nullif(p_to_name, ''), v, 'sending', now(), now(), rid, coalesce(p_ref_type, 'manual'), p_ref_id, 'GG|' || gen_random_uuid())
  returning id into mid;
  return jsonb_build_object('id', mid, 'req_id', rid);
end $$;

create or replace function wa_direct_result(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare cid uuid := my_clinic(); m message_queue%rowtype; st text;
begin
  select * into m from message_queue where id = p_id and clinic_id = cid;
  if m.id is null then raise exception 'Message nahi mila'; end if;
  st := wa_collect_one_(m.id);
  select * into m from message_queue where id = p_id;
  return jsonb_build_object('status', m.status, 'error', m.error, 'resp', m.provider_resp);
end $$;

-- config for the app (+ texts)
create or replace function wa_config_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := my_clinic(); c wa_config%rowtype;
begin
  if cid is null then raise exception 'Clinic nahi mila'; end if;
  select * into c from wa_config where clinic_id = cid;
  return jsonb_build_object('provider', coalesce(c.provider, 'sheet'),
    'api_url', coalesce(c.api_url, 'https://app.getgabs.com/whatsappbusiness/send-templated-message'), 'sender', c.sender,
    'campaign_id', c.campaign_id, 'lang', coalesce(c.lang, 'en'),
    'body_tpl', coalesce(c.body_tpl, wa_default_body()), 'default_body', wa_default_body(), 'headers', coalesce(c.headers, '{"Content-Type":"application/json"}'::jsonb),
    'has_key', coalesce(c.api_key, '') <> '', 'key_hint', case when coalesce(c.api_key, '') <> '' then '••••' || right(c.api_key, 4) end,
    'tpl_url', coalesce(c.tpl_url, 'https://app.getgabs.com/partners/api/template/fetchAll'), 'tpl_method', coalesce(c.tpl_method, 'POST'),
    'remote_templates', coalesce(c.remote_templates, '[]'::jsonb), 'remote_at', c.remote_at, 'tpl_texts', coalesce(c.tpl_texts, '{}'::jsonb),
    'ready', coalesce(c.api_key, '') <> '' and coalesce(c.sender, '') <> '',
    'last_test', c.last_test, 'updated_at', c.updated_at);
end $$;

revoke all on function wa_collect_one_(uuid), wa_collect() from public, anon, authenticated;
grant execute on function wa_set_text(text, text), wa_send_direct(text, text, text, text, text[], text, uuid), wa_direct_result(uuid), wa_config_get() to authenticated;

-- ---------------------------------------------------------------------
-- Disconnect Getgabs (key removed, automatic messages back to Sheet mode; template choices kept)
-- ---------------------------------------------------------------------
create or replace function wa_disconnect() returns boolean
language plpgsql security definer set search_path = public as $$
declare cid uuid := wa_can_edit_();
begin
  update wa_config set api_key = null, provider = 'sheet', fetch_stage = null, fetch_token = null, fetch_acc = null, updated_at = now() where clinic_id = cid;
  -- anything already waiting for Getgabs is left in the queue (it will go when connected again or via Sheet)
  return true;
end $$;
grant execute on function wa_disconnect() to authenticated;
