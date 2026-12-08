-- =====================================================================
--  Fix 06: Getgabs ke saare templates CRM mein laao (list API se)
--  Run once in the Supabase SQL Editor after 8_getgabs_api.sql (safe to run again).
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
