-- =====================================================================
--  Fix 04: Calendar + online booking (patients book free slots from their phone)
--  Run once in the Supabase SQL Editor (safe to run again).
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
