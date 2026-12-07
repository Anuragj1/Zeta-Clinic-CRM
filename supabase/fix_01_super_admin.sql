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

create or replace function guard_clinic_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_super() then
    new.plan := old.plan; new.active := old.active; new.licence_until := old.licence_until;
    new.webhook_key := old.webhook_key;
  end if;
  return new;
end $$;

update profiles set role = 'superadmin' where email = 'anuragjaiswal87701@gmail.com';

select email, role from profiles;
