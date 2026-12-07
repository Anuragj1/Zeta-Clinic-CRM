-- =====================================================================
--  Fix 02: Zeta Admin panel - super admin creates a client clinic and
--  invites its owner by email. Run once in the Supabase SQL Editor.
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
