/* =====================================================================
   Data layer. Two engines with the same API:
   - Live: Supabase (Postgres + Row Level Security)
   - Demo: in-browser sample data (no Supabase set, or ?demo=1 in the URL)
   Query spec for sel(): { eq, neq, in, gte, lte, gt, lt, isNull, search:{cols,q}, order:[col, asc], limit, join:{alias:[table, fkCol]} }
   ===================================================================== */
(function () {
  var C = window.ZETA_CONFIG || {};
  var DEMO = !C.SUPABASE_URL || /[?&]demo=1/.test(location.search);

  function uid() { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
  function norm(m) { var d = String(m || '').replace(/\D/g, ''); return d.length > 10 ? d.slice(-10) : d; }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  /* ------------------------------ LIVE ------------------------------ */
  function Live() {
    var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    function err(r) { if (r.error) throw new Error(r.error.message || String(r.error)); return r.data; }
    function build(table, q) {
      q = q || {};
      var cols = '*';
      if (q.join) cols += Object.keys(q.join).map(function (a) { return ', ' + a + ':' + q.join[a][0] + '!' + q.join[a][1] + '(*)'; }).join('');
      var x = sb.from(table).select(cols, q.count ? { count: 'exact' } : undefined);
      Object.keys(q.eq || {}).forEach(function (k) { x = x.eq(k, q.eq[k]); });
      Object.keys(q.neq || {}).forEach(function (k) { x = x.neq(k, q.neq[k]); });
      Object.keys(q.in || {}).forEach(function (k) { x = x.in(k, q.in[k]); });
      Object.keys(q.gte || {}).forEach(function (k) { x = x.gte(k, q.gte[k]); });
      Object.keys(q.lte || {}).forEach(function (k) { x = x.lte(k, q.lte[k]); });
      Object.keys(q.gt || {}).forEach(function (k) { x = x.gt(k, q.gt[k]); });
      Object.keys(q.lt || {}).forEach(function (k) { x = x.lt(k, q.lt[k]); });
      (q.isNull || []).forEach(function (k) { x = x.is(k, null); });
      if (q.search && q.search.q) {
        var s = String(q.search.q).replace(/[,()%]/g, ' ').trim();
        if (s) x = x.or(q.search.cols.map(function (c) { return c + '.ilike.%' + s + '%'; }).join(','));
      }
      if (q.order) x = x.order(q.order[0], { ascending: q.order[1] !== false });
      x = x.limit(q.limit || 1000);
      return x;
    }
    return {
      demo: false,
      session: function () { return sb.auth.getSession().then(function (r) { return r.data.session; }); },
      onAuth: function (fn) { sb.auth.onAuthStateChange(function (ev, s) { fn(ev, s); }); },
      signIn: function (email, pw) { return sb.auth.signInWithPassword({ email: email, password: pw }).then(err); },
      signUp: function (email, pw, name) { return sb.auth.signUp({ email: email, password: pw, options: { data: { full_name: name } } }).then(err); },
      resetPw: function (email) { return sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }).then(err); },
      signOut: function () { return sb.auth.signOut(); },
      updatePw: function (pw) { return sb.auth.updateUser({ password: pw }).then(err); },
      me: function () {
        return sb.auth.getUser().then(function (r) {
          var u = r.data && r.data.user; if (!u) return null;
          return sb.from('profiles').select('*').eq('user_id', u.id).maybeSingle().then(err).then(function (p) {
            if (!p || !p.clinic_id) return { user: u, profile: p, clinic: null };
            return sb.from('clinics').select('*').eq('id', p.clinic_id).maybeSingle().then(err).then(function (c) { return { user: u, profile: p, clinic: c }; });
          });
        });
      },
      sel: function (t, q) { return build(t, q).then(err); },
      count: function (t, q) { q = Object.assign({}, q, { count: true, limit: 1 }); return build(t, q).then(function (r) { if (r.error) throw new Error(r.error.message); return r.count || 0; }); },
      ins: function (t, row) { return sb.from(t).insert(row).select().then(err).then(function (d) { return Array.isArray(row) ? d : d[0]; }); },
      upd: function (t, id, patch, key) { return sb.from(t).update(patch).eq(key || 'id', id).select().then(err).then(function (d) { return d[0]; }); },
      del: function (t, id) { return sb.from(t).delete().eq('id', id).then(err); },
      rpc: function (fn, args) { return sb.rpc(fn, args || {}).then(err); }
    };
  }

  /* ------------------------------ DEMO ------------------------------ */
  function Demo() {
    var S = { clinics: [], branches: [], doctors: [], profiles: [], invites: [], patients: [], appointments: [], followups: [],
      tracked_numbers: [], leads: [], lead_events: [], templates: [], message_queue: [], admin_payments: [], admin_audit: [], announcements: [], blocks: [] };
    var user = null;
    function now() { return new Date().toISOString(); }
    function day(n, hh, mm) { var d = new Date(); d.setDate(d.getDate() + n); d.setHours(hh || 0, mm || 0, 0, 0); return d.toISOString(); }
    function ymd(n) { var d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    function add(t, r) { r.id = r.id || uid(); r.created_at = r.created_at || now(); S[t].push(r); return r; }

    function seed() {
      var c = add('clinics', { name: 'Dr. A K Patidar Clinic', phone: '9826012345', city: 'Indore', plan: 'pro', active: true, licence_until: null,
        settings: { slot_minutes: 30, slot_capacity: 1, book_days: 14, book_lead_minutes: 60, remind_day_before: true, remind_2hr: true, send_hour: 10, appt_confirm: true, lead_welcome: true, followup_reminder: true },
        webhook_key: 'demo-webhook-key', bridge_key: 'demo-bridge-key', booking_slug: 'demo', booking_enabled: true });
      var H = function (o, c2, sun) { var x = { 0: sun || null }; for (var k = 1; k <= 6; k++) x[k] = [o, c2]; return x; };
      var b1 = add('branches', { clinic_id: c.id, name: 'Indore - Mahalaxmi Nagar', address: '486, MR-1 Road', map_link: 'https://maps.app.goo.gl/CcUDKX5RbrCPKrRg6', timings: '10 AM - 8 PM', active: true, sort: 1, hours: H('10:00', '20:00'), break_from: '13:30', break_to: '14:30' });
      var b2 = add('branches', { clinic_id: c.id, name: 'Sapna Sangeeta - Indore', address: 'Sapna Sangeeta Road', map_link: 'https://maps.app.goo.gl/ze3TsUPptKTkRSNR9', timings: '11 AM - 7 PM', active: true, sort: 2, hours: H('11:00', '19:00') });
      var b3 = add('branches', { clinic_id: c.id, name: 'Ujjain - Ashok Nagar', address: 'Ashok Nagar', map_link: 'https://maps.app.goo.gl/attVcNjWgVgX88aR6', timings: '10 AM - 2 PM', active: true, sort: 3, hours: H('10:00', '14:00', ['10:00', '13:00']) });
      var d1 = add('doctors', { clinic_id: c.id, name: 'Dr. A K Patidar', speciality: 'Homeopathy', branch_id: null, default_followup_days: 15, slot_minutes: 15, active: true });
      var d2 = add('doctors', { clinic_id: c.id, name: 'Dr. Neha Joshi', speciality: 'Physiotherapy', branch_id: b2.id, default_followup_days: 7, slot_minutes: 15, active: true });
      user = { id: 'demo-user', email: 'owner@demo.in' };
      add('profiles', { user_id: user.id, clinic_id: c.id, email: user.email, full_name: 'Anurag (Owner)', role: 'superadmin', branch_id: null });
      add('profiles', { user_id: uid(), clinic_id: c.id, email: 'reception@demo.in', full_name: 'Pooja', role: 'reception', branch_id: b1.id });
      [['lead_welcome', 'Nayi lead: welcome', 'WA Lead Welcome'], ['appt_confirm', 'Appointment confirm', 'WA Appointment Confirm'], ['appt_1day', 'Appointment: 1 din pehle', 'WA Appointment 1 Day'],
       ['appt_2hr', 'Appointment: 2 ghante pehle', 'WA Appointment 2 Hr'], ['followup_1day', 'Follow-up: 1 din pehle', 'WA Follow-up'], ['appt_missed', 'Missed appointment', 'WA Missed']]
        .forEach(function (t) { add('templates', { clinic_id: c.id, key: t[0], name: t[1], body: 'Namaste {name}, ' + t[1].toLowerCase() + ' - {date} {time}, {branch}', sheet_tab: t[2], active: true }); });
      var tn1 = add('tracked_numbers', { clinic_id: c.id, number: '9000000001', label: 'Facebook Ad - Indore', source: 'facebook', branch_id: b1.id, template_key: 'lead_welcome', active: true });
      var tn2 = add('tracked_numbers', { clinic_id: c.id, number: '9000000002', label: 'Instagram Ad - Ujjain', source: 'instagram', branch_id: b3.id, template_key: 'lead_welcome', active: true });
      var names = ['Ramesh Sharma', 'Sunita Verma', 'Mohit Gupta', 'Kavita Jain', 'Amit Joshi', 'Pooja Rathore', 'Rakesh Patel', 'Meena Soni', 'Deepak Khare', 'Namita Agrawal', 'Arya Singh', 'Ritesh Dhole'];
      var bs = [b1, b2, b3], ps = [];
      names.forEach(function (n, i) {
        ps.push(add('patients', { clinic_id: c.id, code: 'PT-' + ('000' + (i + 1)).slice(-4), name: n, mobile: '98' + String(26000000 + i * 1371).slice(0, 8), gender: i % 2 ? 'Female' : 'Male', age: 28 + i * 3, city: i % 3 === 2 ? 'Ujjain' : 'Indore', branch_id: bs[i % 3].id, source: ['facebook', 'walkin', 'instagram', 'google', 'referral'][i % 5], created_at: day(-i * 2, 10) }));
      });
      var times = [[0, 10, 30], [0, 11, 0], [0, 12, 15], [0, 17, 30], [0, 18, 0], [1, 11, 0], [1, 16, 45], [2, 10, 15], [-1, 11, 30], [-1, 17, 0]];
      times.forEach(function (t, i) {
        var st = t[0] < 0 ? (i % 2 ? 'done' : 'no_show') : (t[0] === 0 && t[1] < 12 ? 'done' : 'booked');
        add('appointments', { clinic_id: c.id, branch_id: bs[i % 3].id, doctor_id: i % 4 === 3 ? d2.id : d1.id, patient_id: ps[i].id, starts_at: day(t[0], t[1], t[2]), duration_min: 15, status: st, reason: ['Back pain', 'Cervical', 'Sciatica', 'Knee pain', 'Follow-up'][i % 5] });
      });
      // history for charts + calendar (deterministic)
      var rnd = (function () { var s = 7; return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; }; })();
      var more = ['Kiran Bai', 'Sanjay Patel', 'Lata Mishra', 'Vinod Yadav', 'Asha Kumari', 'Pankaj Soni', 'Rekha Jain', 'Sunil Verma', 'Nisha Gupta', 'Hemant Rao'];
      for (var dd = -27; dd <= 9; dd++) {
        var cntD = Math.round(2 + rnd() * 5 + (dd > -3 && dd < 3 ? 2 : 0));
        for (var j = 0; j < cntD; j++) {
          var bi = Math.floor(rnd() * 3), br = bs[bi], hrs = [10, 10.5, 11, 11.5, 12, 12.5, 15, 16, 16.5, 17, 17.5, 18, 18.5, 19], hh = bi === 2 ? [10, 10.5, 11, 11.5, 12, 13][Math.floor(rnd() * 6)] : bi === 1 ? hrs.filter(function (x) { return x >= 11 && x < 19; })[Math.floor(rnd() * 11)] : hrs[Math.floor(rnd() * hrs.length)];
          var dt = new Date(); dt.setDate(dt.getDate() + dd); if (dt.getDay() === 0 && bi !== 2) continue;
          var pi = Math.floor(rnd() * ps.length), stt = dd < 0 ? (rnd() < 0.82 ? 'done' : rnd() < 0.7 ? 'no_show' : 'cancelled') : dd === 0 ? 'booked' : 'booked';
          var pat = rnd() < 0.35 ? add('patients', { clinic_id: c.id, code: 'PT-' + ('000' + (S.patients.length + 1)).slice(-4), name: more[Math.floor(rnd() * more.length)], mobile: '96' + String(10000000 + Math.floor(rnd() * 89999999)), branch_id: br.id, source: ['facebook', 'walkin', 'instagram', 'google', 'website'][Math.floor(rnd() * 5)], created_at: day(Math.min(dd, 0), 9) }) : ps[pi];
          add('appointments', { clinic_id: c.id, branch_id: br.id, doctor_id: bi === 1 && rnd() < 0.6 ? d2.id : d1.id, patient_id: pat.id, starts_at: day(dd, Math.floor(hh), hh % 1 ? 30 : 0), duration_min: 30, status: stt, reason: ['Back pain', 'Cervical', 'Sciatica', 'Knee pain', 'Follow-up', 'Migraine'][Math.floor(rnd() * 6)], source: rnd() < 0.22 ? 'online' : 'staff', created_at: day(Math.min(dd, 0) - 1, 10) });
        }
        if (dd <= 0) for (var k2 = 0; k2 < Math.round(rnd() * 4); k2++) add('leads', { clinic_id: c.id, branch_id: bs[k2 % 3].id, name: more[Math.floor(rnd() * more.length)], mobile: '95' + String(10000000 + Math.floor(rnd() * 89999999)), source: ['facebook', 'instagram', 'google', 'call', 'website', 'facebook'][Math.floor(rnd() * 6)], stage: ['new', 'contacted', 'interested', 'booked', 'visited', 'lost', 'visited'][Math.floor(rnd() * 7)], contacts: 1, last_activity_at: day(dd, 12), created_at: day(dd, 9 + k2 * 2) });
      }
      add('blocks', { clinic_id: c.id, branch_id: b2.id, doctor_id: null, starts_at: day(1, 15, 0), ends_at: day(1, 17, 0), title: 'Meeting' });
      add('followups', { clinic_id: c.id, patient_id: ps[6].id, branch_id: b1.id, doctor_id: d1.id, due_date: ymd(1), every_days: 7, status: 'pending', note: 'Sugar check' });
      add('followups', { clinic_id: c.id, patient_id: ps[7].id, branch_id: b3.id, doctor_id: d1.id, due_date: ymd(0), every_days: 15, status: 'pending', note: '' });
      add('followups', { clinic_id: c.id, patient_id: ps[2].id, branch_id: b2.id, doctor_id: d2.id, due_date: ymd(-2), every_days: null, status: 'pending', note: 'Physio review' });
      add('followups', { clinic_id: c.id, patient_id: ps[4].id, branch_id: b1.id, doctor_id: d1.id, due_date: ymd(9), every_days: 30, status: 'pending', note: '' });
      var leadSeed = [['Sita Yadav', 'facebook', 'new', 0, tn1], ['Rahul Mehta', 'instagram', 'contacted', 0, tn2], [null, 'call', 'new', 0, tn1], ['Anjali Dubey', 'google', 'interested', -1, null],
        ['Vikas Rao', 'facebook', 'booked', -2, tn1], ['Neelam Tiwari', 'instagram', 'visited', -3, tn2], ['Gopal Das', 'facebook', 'lost', -5, null], ['Ruchi Saxena', 'whatsapp', 'contacted', -1, null],
        ['Manish Kumar', 'facebook', 'interested', -2, tn1], ['Shweta Pal', 'google', 'new', -1, null], [null, 'instagram', 'new', 0, tn2], ['Harish Jain', 'walkin', 'booked', -4, null]];
      leadSeed.forEach(function (l, i) {
        var tn = l[4], ld = add('leads', { clinic_id: c.id, branch_id: tn ? tn.branch_id : bs[i % 3].id, name: l[0], mobile: '97' + String(53000000 + i * 4111).slice(0, 8), source: l[1],
          campaign: tn ? tn.label : (l[1] === 'google' ? 'Google Search - Back pain' : l[1] === 'facebook' ? 'Health Camp Dec' : ''), tracked_number_id: tn ? tn.id : null, stage: l[2],
          contacts: 1 + (i % 3), last_activity_at: day(l[3], 9 + i), created_at: day(l[3], 9 + i, i * 3) });
        add('lead_events', { clinic_id: c.id, lead_id: ld.id, kind: tn ? (i % 2 ? 'missed_call' : 'call') : 'form', detail: tn ? 'Call on ' + tn.label : 'Form: ' + (ld.campaign || l[1]), created_at: ld.created_at });
        add('message_queue', { clinic_id: c.id, template_key: 'lead_welcome', to_mobile: ld.mobile, to_name: ld.name, vars: {}, status: l[2] === 'new' && i % 3 === 0 ? 'queued' : 'sent', send_after: ld.created_at, sent_at: ld.created_at, ref_type: 'lead', ref_id: ld.id, created_at: ld.created_at });
      });
      S.appointments.slice(0, 6).forEach(function (a) {
        var p = S.patients.filter(function (x) { return x.id === a.patient_id; })[0];
        add('message_queue', { clinic_id: c.id, template_key: 'appt_confirm', to_mobile: p.mobile, to_name: p.name, vars: {}, status: 'sent', send_after: a.created_at, sent_at: a.created_at, ref_type: 'appointment', ref_id: a.id });
      });
      add('message_queue', { clinic_id: c.id, template_key: 'appt_1day', to_mobile: ps[5].mobile, to_name: ps[5].name, vars: {}, status: 'failed', error: 'Number not on WhatsApp', send_after: day(0, 10), ref_type: 'appointment', ref_id: S.appointments[5].id });
    }
    seed();

    function val(row, k) { return row[k]; }
    function match(r, q) {
      var ok = true;
      Object.keys(q.eq || {}).forEach(function (k) { if (val(r, k) !== q.eq[k]) ok = false; });
      Object.keys(q.neq || {}).forEach(function (k) { if (val(r, k) === q.neq[k]) ok = false; });
      Object.keys(q.in || {}).forEach(function (k) { if (q.in[k].indexOf(val(r, k)) < 0) ok = false; });
      Object.keys(q.gte || {}).forEach(function (k) { if (!(val(r, k) >= q.gte[k])) ok = false; });
      Object.keys(q.lte || {}).forEach(function (k) { if (!(val(r, k) <= q.lte[k])) ok = false; });
      Object.keys(q.gt || {}).forEach(function (k) { if (!(val(r, k) > q.gt[k])) ok = false; });
      Object.keys(q.lt || {}).forEach(function (k) { if (!(val(r, k) < q.lt[k])) ok = false; });
      (q.isNull || []).forEach(function (k) { if (val(r, k) != null) ok = false; });
      if (ok && q.search && q.search.q) {
        var s = q.search.q.toLowerCase();
        ok = q.search.cols.some(function (c) { return String(r[c] || '').toLowerCase().indexOf(s) > -1; });
      }
      return ok;
    }
    function find(t, id) { return S[t].filter(function (x) { return x.id === id; })[0] || null; }
    function sel(t, q) {
      q = q || {};
      var rows = S[t].filter(function (r) { return match(r, q); });
      if (q.order) { var k = q.order[0], asc = q.order[1] !== false; rows.sort(function (a, b) { var x = a[k] == null ? '' : a[k], y = b[k] == null ? '' : b[k]; return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1); }); }
      rows = rows.slice(0, q.limit || 1000).map(clone);
      if (q.join) rows.forEach(function (r) { Object.keys(q.join).forEach(function (a) { var j = q.join[a]; r[a] = r[j[1]] ? clone(find(j[0], r[j[1]])) : null; }); });
      return rows;
    }
    function queue(k, mob, name, ref, rid) { add('message_queue', { clinic_id: S.clinics[0].id, template_key: k, to_mobile: norm(mob), to_name: name, vars: {}, status: 'queued', send_after: now(), ref_type: ref, ref_id: rid }); }
    function ins(t, row) {
      var many = Array.isArray(row), out = (many ? row : [row]).map(function (r) {
        r = clone(r);
        if (r.mobile) r.mobile = norm(r.mobile);
        if (t === 'patients' && !r.code) r.code = 'PT-' + ('000' + (S.patients.length + 1)).slice(-4);
        if (t === 'appointments') r.status = r.status || 'booked';
        if (t === 'leads') { r.stage = r.stage || 'new'; r.contacts = r.contacts || 1; r.last_activity_at = now(); }
        if (t === 'followups') r.status = r.status || 'pending';
        var x = add(t, r);
        if (t === 'appointments') { var p = find('patients', x.patient_id); if (p) queue('appt_confirm', p.mobile, p.name, 'appointment', x.id); }
        if (t === 'leads') queue('lead_welcome', x.mobile, x.name, 'lead', x.id);
        return clone(x);
      });
      return many ? out : out[0];
    }
    function upd(t, id, patch, key) {
      var r = S[t].filter(function (x) { return x[key || 'id'] === id; })[0]; if (!r) throw new Error('Not found');
      var old = clone(r); Object.assign(r, clone(patch)); if (r.mobile) r.mobile = norm(r.mobile);
      if (t === 'appointments' && patch.status === 'no_show' && old.status !== 'no_show') { var p = find('patients', r.patient_id); queue('appt_missed', p.mobile, p.name, 'appointment', r.id); }
      if (t === 'appointments' && patch.status === 'done') S.leads.forEach(function (l) { if (l.patient_id === r.patient_id) l.stage = 'visited'; });
      return clone(r);
    }
    function upsertLead(mob, name, source, campaign, branch, tn, kind, detail) {
      mob = norm(mob); if (mob.length !== 10) return 'SKIP: number sahi nahi';
      var l = S.leads.filter(function (x) { return x.mobile === mob; })[0], isNew = !l;
      if (!l) l = ins('leads', { clinic_id: S.clinics[0].id, name: name || null, mobile: mob, source: source || 'other', campaign: campaign || null, branch_id: branch || null, tracked_number_id: tn || null });
      else { var o = S.leads.filter(function (x) { return x.id === l.id; })[0]; o.contacts++; o.last_activity_at = now(); }
      add('lead_events', { clinic_id: S.clinics[0].id, lead_id: l.id, kind: kind, detail: detail });
      return (isNew ? 'OK: nayi lead ' : 'OK: purani lead ') + mob;
    }
    var RPC = {
      complete_followup: function (a) {
        var f = find('followups', a.p_id); f.status = a.p_status || 'done'; f.done_at = now();
        if ((f.status === 'done' || f.status === 'skipped') && f.every_days) {
          var base = f.due_date > ymd(0) ? f.due_date : ymd(0), d = new Date(base + 'T00:00:00'); d.setDate(d.getDate() + f.every_days);
          var nd = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
          return add('followups', { clinic_id: f.clinic_id, patient_id: f.patient_id, branch_id: f.branch_id, doctor_id: f.doctor_id, due_date: nd, due_time: f.due_time, every_days: f.every_days, note: f.note, status: 'pending' }).id;
        }
        return null;
      },
      track_call: function (a) {
        var tn = S.tracked_numbers.filter(function (x) { return x.number === norm(a.p_called) && x.active; })[0];
        return upsertLead(a.p_caller, null, tn ? tn.source : 'call', tn ? tn.label : null, tn ? tn.branch_id : null, tn ? tn.id : null, /miss/i.test(a.p_kind || '') ? 'missed_call' : 'call', 'Call on ' + (tn ? tn.label : a.p_called));
      },
      capture_lead: function (a) { return upsertLead(a.p_mobile, a.p_name, (a.p_source || 'other').toLowerCase(), a.p_campaign, null, null, 'form', 'Form: ' + (a.p_campaign || a.p_source)); },
      invite_staff: function (a) { add('invites', { clinic_id: S.clinics[0].id, email: a.p_email, full_name: a.p_name, role: a.p_role, branch_id: a.p_branch }); return null; },
      create_my_clinic: function () { return S.clinics[0].id; },
      wa_config_get: function () { var w = S.wa || {}; return { provider: w.provider || 'sheet', api_url: w.api_url || 'https://app.getgabs.com/whatsappbusiness/send-templated-message', sender: w.sender || null, campaign_id: w.campaign_id || null, lang: w.lang || 'en', body_tpl: w.body_tpl || WA_DEF, default_body: WA_DEF, headers: w.headers || { 'Content-Type': 'application/json' }, has_key: !!w.api_key, key_hint: w.api_key ? '••••' + w.api_key.slice(-4) : null, tpl_url: w.tpl_url || null, tpl_method: w.tpl_method || 'POST', tpl_texts: w.tpl_texts || {}, ready: !!(w.api_key && w.sender), remote_templates: w.remote_templates || [], remote_at: w.remote_at || null }; },
      wa_config_save: function (a) { var w = S.wa = S.wa || {}, p = a.p || {}; if (p.sender && String(p.sender).length === 10) p.sender = '91' + p.sender; Object.keys(p).forEach(function (k) { if (k !== 'api_key' || p[k]) w[k] = p[k]; }); if (p.remote_templates) w.remote_at = now(); return RPC.wa_config_get(); },
      wa_disconnect: function () { var w = S.wa || {}; delete w.api_key; w.provider = 'sheet'; return true; },
      wa_set_text: function (a) { var w = S.wa = S.wa || {}; w.tpl_texts = w.tpl_texts || {}; if (a.p_body) w.tpl_texts[a.p_name] = a.p_body; else delete w.tpl_texts[a.p_name]; return w.tpl_texts; },
      wa_send_direct: function (a) { var w = S.wa || {}; if (!w.api_key || !w.sender) throw new Error('Pehle Settings › WhatsApp mein Getgabs API key aur Sender number save karein'); var m = ins('message_queue', { clinic_id: S.clinics[0].id, template_key: 'gg:' + a.p_template, to_mobile: norm(a.p_mobile), to_name: a.p_to_name, vars: {}, status: 'sending', send_after: now(), ref_type: a.p_ref_type || 'manual', ref_id: a.p_ref_id }); S.waSentAt = Date.now(); return { id: m.id, req_id: 1 }; },
      wa_direct_result: function (a) { var m = find('message_queue', a.p_id); if (Date.now() - S.waSentAt > 2000) m.status = 'sent'; return { status: m.status, error: null, resp: '{"status":"success"}' }; },
      wa_fetch_templates: function () { var w = S.wa || {}; if (!w.api_key) throw new Error('Pehle Getgabs API key save karein'); S.waFetchAt = Date.now(); return 77; },
      wa_fetch_result: function () {
        if (Date.now() - S.waFetchAt < 1500) return { done: false, stage: 'token' };
        var T = function (n, st, lang, cat, body, btns, hdr) { var c = [{ type: 'BODY', text: body }]; if (hdr) c.unshift({ type: 'HEADER', format: hdr }); if (btns) c.push({ type: 'BUTTONS', buttons: btns.map(function (b) { return { type: 'QUICK_REPLY', text: b }; }) }); return { name: n, status: st, language: lang, category: cat, components: c }; };
        return { done: true, status: 200, content: JSON.stringify({ status: true, data: [
          T('patidar_appointment_confirm', 'APPROVED', 'hi', 'UTILITY', 'Namaste {{1}} ji 🙏\nAapka appointment {{2}} ko {{3}} baje {{4}} mein confirm hai.\nLocation: {{5}}', ['Reschedule', 'Cancel']),
          T('patidar_reminder_1day', 'APPROVED', 'hi', 'UTILITY', 'Reminder 🔔 {{1}} ji, kal {{2}} ko {{3}} baje aapka appointment hai — {{4}}.'),
          T('patidar_followup', 'APPROVED', 'hi', 'UTILITY', '{{1}} ji, kal aapka follow-up checkup hai. Time confirm karne ke liye button dabayein.', ['Haan, aaunga', 'Date badlo']),
          T('lead_welcome_flow', 'APPROVED', 'en', 'MARKETING', 'Hi {{1}}! Thanks for contacting Dr. A K Patidar Clinic. Tap below to book your consultation.', ['Book appointment']),
          T('missed_appointment', 'APPROVED', 'hi', 'UTILITY', '{{1}} ji, aaj aap appointment par nahi aa paaye. Naya time book karne ke liye reply karein.'),
          T('health_camp_offer', 'PENDING', 'hi', 'MARKETING', 'Free health camp is Ravivar! {{1}}', null, 'IMAGE'),
          { template_name: 'order_confirmation', template_id: '1234567890', language: 'en_US', category: 'MARKETING', status: 'APPROVED' },
          { template_name: 'reminder_hindi', template_id: '55', language: 'en_US', category: 'UTILITY', status: 'APPROVED' },
          { template_name: 'reminder_hindi', template_id: '55', language: 'en_US', category: 'UTILITY', status: 'APPROVED' }] }) };
      },
      wa_test: function (a) { var w = S.wa || {}; if (!w.api_url || !w.api_key) throw new Error('Pehle API URL aur API key save karein'); var t = S.templates.filter(function (x) { return x.key === a.p_template; })[0]; if (!t.wa_name) throw new Error('Is template ka Getgabs template naam bharein'); S.waReq = (S.waReq || 0) + 1; S.waAt = Date.now(); return { req_id: S.waReq, body: { api_key: '••••' + w.api_key.slice(-4), to: '91' + norm(a.p_mobile), type: 'template', template: { name: t.wa_name, language: { code: w.lang || 'en' } } } }; },
      wa_test_result: function () { return Date.now() - S.waAt < 3000 ? { done: false } : { done: true, status: 200, content: '{"status":true,"message":"Demo: message queued"}' }; },
      public_booking_info: function (a) {
        var c = S.clinics.filter(function (x) { return x.booking_slug === a.p_slug; })[0];
        if (!c || c.booking_enabled === false) return { ok: false, message: 'Online booking abhi band hai. Clinic ko call karein.' };
        return { ok: true, clinic: c.name, phone: c.phone, city: c.city, settings: slotSet(c),
          branches: S.branches.filter(function (b) { return b.clinic_id === c.id && b.active; }).map(function (b) { return { id: b.id, name: b.name, address: b.address, map: b.map_link, hours: b.hours, 'break': b.break_from ? [b.break_from, b.break_to] : null }; }),
          doctors: S.doctors.filter(function (d) { return d.clinic_id === c.id && d.active; }).map(function (d) { return { id: d.id, name: d.name, speciality: d.speciality, branch_id: d.branch_id }; }) };
      },
      public_slots: function (a) {
        var c = S.clinics.filter(function (x) { return x.booking_slug === a.p_slug; })[0]; if (!c) return [];
        var st = slotSet(c); if (a.p_date < ymd(0) || a.p_date > ymd(st.days)) return [];
        return daySlots(c, a.p_branch, a.p_doctor, a.p_date).filter(function (s) { return !s.blocked && !s.past && s.booked < st.capacity; }).map(function (s) { return s.t; });
      },
      public_book: function (a) {
        var c = S.clinics.filter(function (x) { return x.booking_slug === a.p_slug; })[0], mob = norm(a.p_mobile);
        if (!/^[6-9]\d{9}$/.test(mob)) return { ok: false, message: 'Sahi 10 digit mobile number daalein.' };
        if (RPC.public_slots(a).indexOf(a.p_time) < 0) return { ok: false, message: 'Ye time ab available nahi hai. Dusra time chunein.' };
        var p = S.patients.filter(function (x) { return x.mobile === mob; })[0] || ins('patients', { clinic_id: c.id, name: a.p_name, mobile: mob, branch_id: a.p_branch, source: 'website' });
        var ap = ins('appointments', { clinic_id: c.id, branch_id: a.p_branch, doctor_id: a.p_doctor, patient_id: p.id, starts_at: new Date(a.p_date + 'T' + a.p_time + ':00').toISOString(), duration_min: slotSet(c).slot, status: 'booked', reason: a.p_note || null, source: 'online' });
        var b = find('branches', a.p_branch), d = new Date(a.p_date + 'T' + a.p_time + ':00'), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], hh = d.getHours();
        return { ok: true, id: ap.id, date: ('0' + d.getDate()).slice(-2) + '-' + M[d.getMonth()] + '-' + d.getFullYear(), time: ('0' + (hh % 12 || 12)).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ' ' + (hh >= 12 ? 'PM' : 'AM'), branch: b.name, map: b.map_link, address: b.address };
      },
      admin_overview: function () {
        var since = new Date(Date.now() - 30 * 86400000).toISOString();
        return S.clinics.map(function (c) {
          var f = function (t, x) { return S[t].filter(function (r) { return r.clinic_id === c.id && (!x || x(r)); }).length; };
          var own = S.profiles.filter(function (p) { return p.clinic_id === c.id && (p.role === 'owner' || p.role === 'superadmin'); })[0];
          var inv = S.invites.filter(function (i) { return i.clinic_id === c.id && i.role === 'owner'; })[0];
          return Object.assign(clone(c), { branches: f('branches'), users: f('profiles'), invites: f('invites'), owner: own ? { name: own.full_name, email: own.email, role: own.role } : null,
            owner_invite: inv ? { name: inv.full_name, email: inv.email } : null, leads30: f('leads', function (r) { return r.created_at >= since; }), patients: f('patients'), appts30: f('appointments', function (r) { return r.starts_at >= since; }),
            sent30: f('message_queue', function (r) { return r.status === 'sent'; }), failed30: f('message_queue', function (r) { return r.status === 'failed'; }), stuck: f('message_queue', function (r) { return r.status === 'queued'; }),
            bridge_seen: c.name.indexOf('Patidar') > -1 ? new Date(Date.now() - 9 * 60000).toISOString() : null, last_activity: now() });
        });
      },
      admin_users: function () {
        return S.profiles.map(function (p) { var c = find('clinics', p.clinic_id); return { user_id: p.user_id, email: p.email, full_name: p.full_name, role: p.role, clinic_id: p.clinic_id, clinic_name: c ? c.name : null, created_at: p.created_at || now(), last_sign_in_at: now(), pending: false }; })
          .concat(S.invites.map(function (i) { var c = find('clinics', i.clinic_id); return { user_id: null, email: i.email, full_name: i.full_name, role: i.role, clinic_id: i.clinic_id, clinic_name: c ? c.name : null, created_at: i.created_at, pending: true }; }));
      },
      admin_update_clinic: function (a) { var c = find('clinics', a.p_id); Object.keys(a.p).forEach(function (k) { c[k] = a.p[k] === '' ? null : a.p[k]; }); audit('clinic.update', c.name); return null; },
      admin_extend: function (a) { var c = find('clinics', a.p_id), base = c.licence_until && c.licence_until > ymd(0) ? c.licence_until : ymd(0), d = new Date(base + 'T00:00:00'); d.setMonth(d.getMonth() + a.p_months); c.licence_until = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); c.active = true; audit('clinic.extend', c.name); return c.licence_until; },
      admin_record_payment: function (a) { var c = find('clinics', a.p_clinic); add('admin_payments', { clinic_id: c.id, clinic_name: c.name, amount: a.p_amount, paid_on: a.p_paid_on || ymd(0), months: a.p_months, mode: a.p_mode, note: a.p_note }); audit('payment.add', c.name); return a.p_months ? RPC.admin_extend({ p_id: c.id, p_months: a.p_months }) : null; },
      admin_rotate_key: function (a) { var c = find('clinics', a.p_id), k = uid().replace(/-/g, ''); if (a.p_which === 'bridge') c.bridge_key = k; else c.webhook_key = k; audit('clinic.rotate_key', c.name); return k; },
      admin_delete_clinic: function (a) { var c = find('clinics', a.p_id); if (String(a.p_confirm).toLowerCase() !== c.name.toLowerCase()) throw new Error('Confirm ke liye clinic ka naam bilkul sahi likhein'); ['branches', 'doctors', 'patients', 'appointments', 'followups', 'leads', 'lead_events', 'templates', 'message_queue', 'tracked_numbers', 'invites'].forEach(function (t) { S[t] = S[t].filter(function (r) { return r.clinic_id !== c.id; }); }); S.profiles.forEach(function (p) { if (p.clinic_id === c.id && p.role !== 'superadmin') p.clinic_id = null; }); if (a.p_delete_users) S.profiles = S.profiles.filter(function (p) { return p.clinic_id || p.role === 'superadmin'; }); S.clinics = S.clinics.filter(function (x) { return x.id !== c.id; }); audit('clinic.delete', c.name); return null; },
      admin_add_user: function (a) { var p = S.profiles.filter(function (x) { return x.email === a.p_email; })[0]; if (p) { p.clinic_id = a.p_clinic || p.clinic_id; p.role = a.p_role; audit('user.update', a.p_email); return 'updated'; } add('invites', { clinic_id: a.p_clinic, email: a.p_email, full_name: a.p_name, role: a.p_role, branch_id: null }); audit('user.invite', a.p_email); return 'invited'; },
      admin_set_user: function (a) { var p = S.profiles.filter(function (x) { return x.user_id === a.p_user; })[0]; p.clinic_id = a.p_clinic; p.role = a.p_role; audit('user.update', p.email); return null; },
      admin_delete_user: function (a) { if (!a.p_user) { S.invites = S.invites.filter(function (i) { return i.email !== a.p_email; }); return null; } if (a.p_user === 'demo-user') throw new Error('Apna khud ka account delete nahi kar sakte'); S.profiles = S.profiles.filter(function (p) { return p.user_id !== a.p_user; }); audit('user.delete', a.p_email); return null; },
      admin_log_view: function (a) { audit('crm.open', (find('clinics', a.p_clinic) || {}).name); return null; },
      admin_announce: function (a) { S.announcements.forEach(function (x) { x.active = false; }); if (a.p_message) add('announcements', { message: a.p_message, level: a.p_level, active: true }); audit('announce', ''); return null; },
      admin_create_clinic: function (a) {
        var c = add('clinics', { name: a.p_name, phone: a.p_phone, city: a.p_city, plan: a.p_plan || 'starter', active: true, licence_until: null, settings: {}, webhook_key: uid(), bridge_key: uid() });
        (a.p_branches || []).forEach(function (b, i) { add('branches', { clinic_id: c.id, name: b.name, map_link: b.map_link, active: true, sort: i + 1 }); });
        add('invites', { clinic_id: c.id, email: a.p_owner_email, full_name: a.p_owner_name, role: 'owner' });
        return c.id;
      }
    };
    var WA_DEF = '{\n  "api_key": "{{api_key}}",\n  "to": "{{to}}",\n  "type": "template",\n  "template": { "name": "{{template}}", "language": { "code": "{{lang}}" }, "components": [ { "type": "body", "parameters": {{params}} } ] }\n}';
    function slotSet(c) { var s = c.settings || {}; return { slot: s.slot_minutes || 30, capacity: s.slot_capacity || 1, days: s.book_days || 14, lead_min: s.book_lead_minutes == null ? 60 : s.book_lead_minutes }; }
    function tm(x) { var p = String(x).split(':'); return +p[0] * 60 + +p[1]; }
    function daySlots(c, bid, did, date) {
      var b = find('branches', bid), st = slotSet(c), out = []; if (!b) return out;
      var h = (b.hours || {})[String(new Date(date + 'T00:00:00').getDay())]; if (!h) return out;
      for (var m = tm(h[0]); m + st.slot <= tm(h[1]); m += st.slot) {
        var s = new Date(date + 'T00:00:00'); s.setMinutes(m); var e = new Date(s.getTime() + st.slot * 60000);
        var booked = S.appointments.filter(function (a) { var as = new Date(a.starts_at); return a.branch_id === bid && a.status !== 'cancelled' && (!did || !a.doctor_id || a.doctor_id === did) && as < e && new Date(as.getTime() + (a.duration_min || 15) * 60000) > s; }).length;
        var blocked = (b.break_from && m < tm(b.break_to) && m + st.slot > tm(b.break_from)) || S.blocks.some(function (x) { return (!x.branch_id || x.branch_id === bid) && (!x.doctor_id || !did || x.doctor_id === did) && new Date(x.starts_at) < e && new Date(x.ends_at) > s; });
        out.push({ t: ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2), booked: booked, blocked: !!blocked, past: s.getTime() < Date.now() + st.lead_min * 60000 });
      }
      return out;
    }
    function audit(action, target) { add('admin_audit', { actor: 'demo-user', actor_email: 'owner@demo.in', action: action, target: target, detail: '' }); }
    function P(fn) { return new Promise(function (res, rej) { setTimeout(function () { try { res(fn()); } catch (e) { rej(e); } }, 90); }); }
    return {
      demo: true,
      session: function () { return P(function () { return user ? { user: user } : null; }); },
      onAuth: function () {},
      signIn: function () { return P(function () { user = { id: 'demo-user', email: 'owner@demo.in' }; return {}; }); },
      signUp: function () { return P(function () { return {}; }); },
      resetPw: function () { return P(function () { return {}; }); },
      signOut: function () { return P(function () { user = null; }); },
      updatePw: function () { return P(function () { return {}; }); },
      me: function () { return P(function () { if (!user) return null; var p = S.profiles[0]; return { user: user, profile: clone(p), clinic: clone(S.clinics[0]) }; }); },
      sel: function (t, q) { return P(function () { return sel(t, q); }); },
      count: function (t, q) { return P(function () { return sel(t, Object.assign({}, q, { limit: 100000 })).length; }); },
      ins: function (t, r) { return P(function () { return ins(t, r); }); },
      upd: function (t, id, p, key) { return P(function () { return upd(t, id, p, key); }); },
      del: function (t, id) { return P(function () { S[t] = S[t].filter(function (x) { return x.id !== id; }); }); },
      rpc: function (fn, a) { return P(function () { if (!RPC[fn]) throw new Error('Demo mein ' + fn + ' nahi hai'); return RPC[fn](a || {}); }); }
    };
  }

  window.DB = DEMO ? Demo() : Live();
  window.DB.norm = norm;
})();
