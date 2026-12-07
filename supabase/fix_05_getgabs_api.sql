-- =====================================================================
--  Fix 05: WhatsApp via Getgabs API (direct, bina Google Sheet)
--  Supabase khud har minute Getgabs API ko call karta hai (pg_net + pg_cron).
--  Run once in the Supabase SQL Editor (safe to run again).
--  API key sirf database mein rehti hai - browser ko kabhi poori nahi dikhti.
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
