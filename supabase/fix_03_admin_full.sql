-- =====================================================================
--  Fix 03: Full Zeta Admin panel (admin.html)
--  Clients, users, payments, licence, announcements, system health, audit log.
--  Run once in the Supabase SQL Editor (safe to run again).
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
