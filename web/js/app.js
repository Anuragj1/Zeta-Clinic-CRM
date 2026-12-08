/* =====================================================================
   Zeta Clinic CRM - app (no build step: plain JS, works on any static host)
   ===================================================================== */
(function () {
  'use strict';
  var DB = window.DB, CFG = window.ZETA_CONFIG || {};

  /* ---------------------------- helpers ---------------------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return ('0' + n).slice(-2); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function ymd(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return ymd(); }
  function parseYmd(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
  function fmtDate(s) { if (!s) return ''; var d = typeof s === 'string' && s.length === 10 ? parseYmd(s) : new Date(s); return pad(d.getDate()) + '-' + MON[d.getMonth()] + '-' + d.getFullYear(); }
  function niceDay(s) { var t = today(); if (s === t) return 'Aaj'; if (s === addDays(t, 1)) return 'Kal'; if (s === addDays(t, -1)) return 'Kal (beeta)'; var d = parseYmd(s); return DOW[d.getDay()] + ', ' + pad(d.getDate()) + ' ' + MON[d.getMonth()]; }
  function fmtTime(iso) { var d = new Date(iso), h = d.getHours(), ap = h >= 12 ? 'PM' : 'AM'; return pad(h % 12 || 12) + ':' + pad(d.getMinutes()) + ' ' + ap; }
  function hm12(hm) { if (!hm) return ''; var p = hm.split(':'), h = +p[0]; return pad(h % 12 || 12) + ':' + p[1] + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function dayStart(s) { return parseYmd(s).toISOString(); }
  function ago(iso) {
    var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 1) return 'abhi'; if (m < 60) return m + ' min pehle'; var h = Math.round(m / 60); if (h < 24) return h + ' ghante pehle';
    var dd = Math.round(h / 24); return dd === 1 ? 'kal' : dd + ' din pehle';
  }
  function cleanMob(v) { var d = String(v || '').replace(/\D/g, ''); if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2); if (d.length === 11 && d[0] === '0') d = d.slice(1); if (d.length > 10) d = d.slice(-10); return d; }
  function initials(n) { n = String(n || '?').replace(/[^A-Za-z0-9\s]/g, ' ').trim() || '?'; var p = n.split(/\s+/); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase(); }
  function toast(msg, bad) { var t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, 2800); }
  function errMsg(e) { return (e && (e.message || e.error_description)) || String(e); }
  function debounce(fn, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }
  function by(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0] || null; }
  function waLink(m) { return 'https://wa.me/91' + cleanMob(m); }
  function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('Copy ho gaya ✓'); }, function () { prompt('Copy karein:', t); }); }

  var I = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    leads: '<path d="M4 4h16l-6 8v6l-4 2v-8z"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.6c1.8.7 3 2.5 3.5 5.4"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    repeat: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
    msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.3z"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
    wa: '<path d="M3 21l1.6-4.8A9 9 0 1 1 8 19.5z"/><path d="M9 9.5c.3 1.9 2.6 4.3 4.6 4.8l1.2-1.2 2 1-.4 1.6c-3.6.5-8-3.9-7.6-7.5l1.6-.4 1 2z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    left: '<path d="M15 18l-6-6 6-6"/>', right: '<path d="M9 18l6-6-6-6"/>',
    check: '<path d="M5 12l5 5 9-10"/>', more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
    grid: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 4v17M13 4v17M18 4v17M3 14h18"/>', link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
  };
  function ic(n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (I[n] || '') + '</svg>'; }

  var SOURCES = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['google', 'Google'], ['call', 'Call'], ['whatsapp', 'WhatsApp'], ['website', 'Online booking'], ['walkin', 'Walk-in'], ['referral', 'Referral'], ['other', 'Other']];
  var STAGES = [['new', 'New', ''], ['contacted', 'WhatsApp gaya', 'blue'], ['interested', 'Interested', 'violet'], ['booked', 'Appointment', 'amber'], ['visited', 'Aaya (Visited)', 'green'], ['lost', 'Not interested', 'grey']];
  var APPT_ST = { booked: ['Booked', 'blue'], arrived: ['Aa gaye', 'violet'], done: ['Done', 'green'], no_show: ['No-show', 'red'], cancelled: ['Cancelled', ''] };
  var ROLES = [['owner', 'Owner'], ['admin', 'Admin'], ['doctor', 'Doctor'], ['reception', 'Reception'], ['telecaller', 'Telecaller']];
  var FU_OPTS = [['7', '7 din'], ['15', '15 din'], ['30', '1 mahina'], ['custom', 'Custom date']];
  function srcName(s) { var x = SOURCES.filter(function (a) { return a[0] === s; })[0]; return x ? x[1] : (s || 'Other'); }
  function srcBadge(s) { return '<span class="src ' + esc(SOURCES.some(function (a) { return a[0] === s; }) ? s : 'other') + '">' + esc(srcName(s)) + '</span>'; }
  function stage(s) { return STAGES.filter(function (a) { return a[0] === s; })[0] || STAGES[0]; }
  function pill(t, c) { return '<span class="pill ' + (c || '') + '">' + esc(t) + '</span>'; }
  function apptPill(s) { var x = APPT_ST[s] || [s, '']; return pill(x[0], x[1]); }
  function contact(m) { m = cleanMob(m); if (m.length !== 10) return ''; return '<a class="iconbtn" href="tel:+91' + m + '" onclick="event.stopPropagation()" title="Call">' + ic('phone') + '</a><a class="iconbtn wa" href="' + waLink(m) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="WhatsApp">' + ic('wa') + '</a>'; }
  function slotMin() { return (S.clinic && S.clinic.settings && Number(S.clinic.settings.slot_minutes)) || 30; }
  function slots() { var o = [], st = slotMin(); for (var m = 7 * 60; m < 23 * 60; m += st) o.push(pad(Math.floor(m / 60)) + ':' + pad(m % 60)); return o; }
  function tmin(hm) { var p = String(hm || '0:0').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function mhm(m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }

  /* ---------------------------- state ---------------------------- */
  var S = { me: null, clinic: null, profile: null, branches: [], doctors: [], templates: [], tracked: [], branch: 'all', route: 'dashboard', sub: {} };
  try { S.branch = localStorage.getItem('zeta_branch') || 'all'; } catch (e) {}
  function role() { return S.profile ? S.profile.role : ''; }
  function isSuper() { return role() === 'superadmin'; }
  function canSettings() { return ['owner', 'admin', 'superadmin'].indexOf(role()) > -1; }
  function bName(id) { var b = by(S.branches, id); return b ? b.name : ''; }
  function dName(id) { var d = by(S.doctors, id); return d ? d.name : ''; }
  function bq(q) { q = q || {}; if (S.branch !== 'all') { q.eq = q.eq || {}; q.eq.branch_id = S.branch; } return q; }

  /* ---------------------------- shell ---------------------------- */
  var NAV = [
    ['admin', 'Zeta Admin (Clients)', 'shield'],
    ['dashboard', 'Dashboard', 'home'], ['leads', 'Leads CRM', 'leads'], ['patients', 'Patients', 'users'], ['calendar', 'Calendar', 'grid'], ['appointments', 'Appointments', 'cal'],
    ['followups', 'Follow-ups', 'repeat'], ['messages', 'WhatsApp', 'msg'], ['settings', 'Settings', 'gear']
  ];
  var TITLES = { calendar: 'Calendar', admin: 'Zeta Admin', dashboard: 'Dashboard', leads: 'Leads CRM', patients: 'Patients', appointments: 'Appointments', followups: 'Follow-ups', messages: 'WhatsApp Messages', settings: 'Settings', admin: 'Zeta Admin' };
  function navAllowed(r) {
    if (r === 'admin') return isSuper();
    if (!S.clinic || !S.clinic.id) return false;
    if (r === 'settings') return canSettings();
    if (role() === 'telecaller') return ['dashboard', 'leads', 'calendar', 'followups', 'messages'].indexOf(r) > -1;
    return true;
  }

  function shell() {
    var nav = NAV.filter(function (n) { return navAllowed(n[0]); });
    document.body.innerHTML =
      (DB.demo ? '<div class="demo">Demo mode: sample data. Supabase connect hone par asli data dikhega.</div>' : '') +
      (isSuper() && S.viewing ? '<div class="demo" style="background:#eef3ff;color:#1d4ed8;border-color:#d6e0ff">Aap <b>' + esc(S.clinic.name) + '</b> ka CRM dekh rahe ho (Super Admin). <a href="javascript:void 0" id="backAdmin">Apne clinic par wapas</a></div>' : '') +
      '<div class="app"><aside class="side"><div class="logo"><div class="mk">Z</div><div><b>' + esc(S.clinic.name) + '</b><small>' + esc(CFG.APP_NAME || 'Zeta Clinic CRM') + '</small></div></div><nav>' +
      nav.map(function (n) {
        var sec = isSuper() && n[0] === 'admin' ? '<div class="sec">Zeta Super Admin</div>' : isSuper() && n[0] === 'dashboard' ? '<div class="sec">' + esc(S.clinic.id ? S.clinic.name : 'Clinic CRM') + '</div>' : '';
        return sec + '<a href="' + (n[0] === 'admin' ? 'admin.html' : '#/' + n[0]) + '" data-r="' + n[0] + '">' + ic(n[2]) + esc(n[1]) + '</a>';
      }).join('') +
      '</nav><div class="me"><b>' + esc(S.profile.full_name || S.me.user.email) + '</b><span class="muted">' + esc(roleName(role())) + '</span><br><button id="logout">Logout</button></div></aside>' +
      '<div class="main"><header class="top"><div style="flex:1;min-width:0"><h1 id="title"></h1><div class="sub" id="subtitle"></div></div>' +
      '<select class="inp" id="branchSel" style="width:auto;max-width:210px">' + branchOpts(S.branch, true) + '</select>' +
      '<button class="btn pri addbtn" id="topAdd">' + ic('plus') + '<span>Naya</span></button></header>' +
      '<main class="content" id="view"></main></div></div>' +
      '<nav class="bnav">' + (isSuper() ? [['admin', 'Admin', 'shield']] : []).concat([['dashboard', 'Home', 'home'], ['leads', 'Leads', 'leads'], ['patients', 'Patients', 'users'], ['calendar', 'Calendar', 'grid'], ['more', 'More', 'more']]).filter(function (n) { return !(isSuper() && n[0] === 'patients'); })
        .filter(function (n) { return n[0] === 'more' || navAllowed(n[0]); })
        .map(function (n) { return '<a href="' + (n[0] === 'more' ? 'javascript:void 0' : n[0] === 'admin' ? 'admin.html' : '#/' + n[0]) + '" data-r="' + n[0] + '">' + ic(n[2]) + '<span>' + n[1] + '</span></a>'; }).join('') + '</nav>' +
      '<button class="fab" id="fab" aria-label="Naya">' + ic('plus') + '</button>' +
      '<div class="ov" id="ov"></div><div class="drawer" id="drawer"><div class="dh"><h2 id="dTitle"></h2><button class="iconbtn" id="dClose">' + ic('x') + '</button></div><div class="db" id="dBody"></div><div class="df" id="dFoot"></div></div>' +
      '<div class="toast" id="toast"></div>';
    $('#logout').onclick = function () { try { localStorage.removeItem('zeta_view_clinic'); } catch (e) {} DB.signOut().then(function () { location.hash = ''; location.reload(); }); };
    var ba = $('#backAdmin'); if (ba) ba.onclick = function () { try { localStorage.removeItem('zeta_view_clinic'); } catch (e) {} location.hash = '#/admin'; location.reload(); };
    $('#branchSel').onchange = function (e) { S.branch = e.target.value; try { localStorage.setItem('zeta_branch', S.branch); } catch (x) {} render(); };
    $('#topAdd').onclick = $('#fab').onclick = quickAdd;
    $('#dClose').onclick = closeDrawer; $('#ov').onclick = closeDrawer;
    $('.bnav [data-r="more"]').onclick = moreMenu;
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });
  }
  function loadAnnouncement() {
    DB.sel('announcements', { eq: { active: true }, order: ['created_at', false], limit: 1 }).then(function (a) {
      if (!a || !a[0]) return;
      var d = document.createElement('div'); d.className = 'demo';
      if (a[0].level !== 'warning') { d.style.background = 'var(--brand-soft)'; d.style.color = '#134e47'; d.style.borderColor = '#cfe9e4'; }
      d.textContent = a[0].message; document.body.insertBefore(d, document.body.firstChild);
    }).catch(function () {});
  }
  function roleName(r) { return r === 'superadmin' ? 'Zeta Super Admin' : ((ROLES.filter(function (x) { return x[0] === r; })[0] || [r, r])[1]); }
  function branchOpts(sel, all) { return (all ? '<option value="all">Saari branches</option>' : '<option value="">— Branch chunein —</option>') + S.branches.filter(function (b) { return b.active; }).map(function (b) { return '<option value="' + b.id + '"' + (b.id === sel ? ' selected' : '') + '>' + esc(b.name) + '</option>'; }).join(''); }
  function moreMenu() {
    var items = NAV.filter(function (n) { return navAllowed(n[0]) && ['appointments', 'followups', 'messages', 'settings', 'admin', 'patients'].indexOf(n[0]) > -1 && !document.querySelector('.bnav [data-r="' + n[0] + '"]'); });
    openDrawer('Aur options', '<div class="rows card">' + items.map(function (n) { return '<a class="row" href="#/' + n[0] + '" style="text-decoration:none;color:inherit"><div class="av">' + ic(n[2]) + '</div><div class="mid nm">' + esc(n[1]) + '</div></a>'; }).join('') +
      '<a class="row" href="javascript:void 0" id="mLogout" style="text-decoration:none;color:inherit"><div class="av">' + ic('out') + '</div><div class="mid nm">Logout</div></a></div>', '');
    $$('#dBody a[href^="#"]').forEach(function (a) { a.onclick = closeDrawer; });
    $('#mLogout').onclick = function () { DB.signOut().then(function () { location.hash = ''; location.reload(); }); };
  }
  function quickAdd() {
    var r = S.route;
    if (r === 'leads') return leadForm();
    if (r === 'patients') return patientForm();
    if (r === 'appointments') return apptForm({ date: S.sub.day });
    if (r === 'calendar') return apptForm({ date: S.sub.cd || today() });
    if (r === 'followups') return followupForm();
    openDrawer('Naya add karein', '<div class="rows card">' +
      [['lead', 'Nayi lead', 'leads'], ['patient', 'Naya patient', 'users'], ['appt', 'Appointment book karein', 'cal'], ['fu', 'Follow-up / checkup reminder', 'repeat']]
        .map(function (x) { return '<div class="row" data-q="' + x[0] + '"><div class="av">' + ic(x[2]) + '</div><div class="mid nm">' + x[1] + '</div></div>'; }).join('') + '</div>', '');
    $$('#dBody [data-q]').forEach(function (el) { el.onclick = function () { var q = el.dataset.q; ({ lead: leadForm, patient: patientForm, appt: apptForm, fu: followupForm })[q](); }; });
  }

  /* ---------------------------- drawer + forms ---------------------------- */
  function openDrawer(title, body, foot) {
    $('#dTitle').textContent = title; $('#dBody').innerHTML = body; $('#dFoot').innerHTML = foot || '';
    $('#dFoot').style.display = foot ? '' : 'none';
    $('#ov').classList.add('open'); $('#drawer').classList.add('open'); $('#dBody').scrollTop = 0;
  }
  function closeDrawer() { $('#ov').classList.remove('open'); $('#drawer').classList.remove('open'); }

  /* field: {k, l, t: text|tel|date|time|select|textarea|chips|switch|number, req, opts:[[v,l]], hint, ph, show(f)} */
  function fieldHtml(f, v) {
    v = v == null ? '' : v;
    var id = 'f_' + f.k, ctl;
    if (f.t === 'textarea') ctl = '<textarea class="inp" id="' + id + '" placeholder="' + esc(f.ph || '') + '">' + esc(v) + '</textarea>';
    else if (f.t === 'select' || f.t === 'time') {
      var opts = f.t === 'time' ? slots().map(function (s) { return [s, hm12(s)]; }) : f.opts;
      if (f.t === 'time' && v && !opts.some(function (o) { return o[0] === v; })) opts = [[v, hm12(v)]].concat(opts);
      ctl = '<select class="inp" id="' + id + '"><option value="">' + esc(f.ph || '— Chunein —') + '</option>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
    } else if (f.t === 'chips') ctl = '<div class="chips" id="' + id + '" data-v="' + esc(v) + '">' + f.opts.map(function (o) { return '<button type="button" class="chip' + (String(o[0]) === String(v) ? ' on' : '') + '" data-v="' + esc(o[0]) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>';
    else if (f.t === 'switch') ctl = '<label class="sw"><input type="checkbox" id="' + id + '"' + (v ? ' checked' : '') + '><span></span></label>';
    else ctl = '<input class="inp" id="' + id + '" type="' + (f.t === 'tel' ? 'tel' : f.t || 'text') + '"' + (f.t === 'tel' ? ' inputmode="numeric" placeholder="10 digit (paste bhi chalega)"' : '') + (f.ph && f.t !== 'tel' ? ' placeholder="' + esc(f.ph) + '"' : '') + ' value="' + esc(v) + '" autocomplete="off">';
    return '<div class="fld' + (f.show && !f.show(f._vals || {}) ? ' hide' : '') + '" id="w_' + f.k + '"><label for="' + id + '">' + esc(f.l) + (f.req ? ' <span class="req">*</span>' : '') + '</label>' + ctl + (f.hint ? '<div class="hint">' + f.hint + '</div>' : '') + '<div class="msg">Ye zaroori hai</div></div>';
  }
  function readVal(f) {
    var el = $('#f_' + f.k); if (!el) return '';
    if (f.t === 'chips') return el.dataset.v || '';
    if (f.t === 'switch') return el.checked;
    if (f.t === 'tel') return cleanMob(el.value);
    return el.value.trim();
  }
  function readForm(fields) { var o = {}; fields.forEach(function (f) { o[f.k] = readVal(f); }); return o; }
  function bindForm(fields, onChange) {
    fields.forEach(function (f) {
      var el = $('#f_' + f.k); if (!el) return;
      if (f.t === 'chips') el.onclick = function (e) { var c = e.target.closest('.chip'); if (!c) return; el.dataset.v = c.dataset.v; $$('.chip', el).forEach(function (x) { x.classList.toggle('on', x === c); }); $('#w_' + f.k).classList.remove('err'); refresh(); };
      else if (f.t === 'tel') el.addEventListener('input', function () { var c = cleanMob(el.value); if (c !== el.value) el.value = c; $('#w_' + f.k).classList.remove('err'); refresh(); });
      else el.addEventListener(f.t === 'switch' || f.t === 'select' || f.t === 'time' || f.t === 'date' ? 'change' : 'input', function () { $('#w_' + f.k).classList.remove('err'); refresh(); });
    });
    function refresh() { var v = readForm(fields); fields.forEach(function (f) { if (f.show) $('#w_' + f.k).classList.toggle('hide', !f.show(v)); }); if (onChange) onChange(v); }
    refresh();
  }
  function validate(fields) {
    var v = readForm(fields), bad = null;
    fields.forEach(function (f) {
      var w = $('#w_' + f.k); if (!w || w.classList.contains('hide')) return;
      var val = v[f.k], ok = !(f.req && (val === '' || val == null)), m = 'Ye zaroori hai';
      if (ok && f.t === 'tel' && val && !/^[6-9]\d{9}$/.test(val)) { ok = false; m = 'Sahi 10 digit mobile number daalein'; }
      w.querySelector('.msg').textContent = m; w.classList.toggle('err', !ok); if (!ok && !bad) bad = w;
    });
    if (bad) { bad.scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('Zaroori fields bharein', true); return null; }
    return v;
  }
  function formDrawer(title, fields, vals, onSave, extraFoot) {
    fields.forEach(function (f) { f._vals = vals || {}; });
    openDrawer(title, '<form id="frm" onsubmit="return false">' + fields.map(function (f) { return fieldHtml(f, (vals || {})[f.k] !== undefined ? vals[f.k] : (f.def !== undefined ? (typeof f.def === 'function' ? f.def() : f.def) : '')); }).join('') + '</form>',
      (extraFoot || '') + '<button class="btn" id="fCancel">Cancel</button><button class="btn pri" id="fSave">Save</button>');
    bindForm(fields);
    $('#fCancel').onclick = closeDrawer;
    $('#fSave').onclick = function () {
      var v = validate(fields); if (!v) return;
      var b = $('#fSave'); b.disabled = true; b.textContent = 'Saving…';
      Promise.resolve().then(function () { return onSave(v); }).then(function (keep) { if (keep !== false) closeDrawer(); }).catch(function (e) { toast(errMsg(e), true); }).then(function () { b.disabled = false; b.textContent = 'Save'; });
    };
  }

  /* ---------------------------- router ---------------------------- */
  function route() {
    closeDrawer();
    var h = (location.hash || '').replace(/^#\/?/, '').split('/');
    if (h[0] === 'admin' && isSuper()) { location.href = 'admin.html'; return; }
    S.route = NAV.some(function (n) { return n[0] === h[0]; }) && navAllowed(h[0]) && h[0] !== 'admin' ? h[0] : 'dashboard';
    S.routeArg = h[1] || '';
    render();
  }
  function render() {
    $$('.side nav a, .bnav a').forEach(function (a) { a.classList.toggle('on', a.dataset.r === S.route); });
    $('#title').textContent = TITLES[S.route];
    $('#subtitle').textContent = S.route === 'admin' ? 'Saare clients • plan • licence' : (S.branch === 'all' ? S.clinic.name + ' • saari branches' : bName(S.branch));
    $('#topAdd').style.display = ['messages', 'settings', 'admin'].indexOf(S.route) > -1 ? 'none' : '';
    $('#branchSel').style.display = S.route === 'admin' || !S.clinic.id ? 'none' : '';
    $('#fab').style.display = $('#topAdd').style.display;
    $('#view').innerHTML = '<div class="loader"><div class="spin"></div></div>';
    var fn = { calendar: viewCalendar, dashboard: viewDashboard, leads: viewLeads, patients: viewPatients, appointments: viewAppointments, followups: viewFollowups, messages: viewMessages, settings: viewSettings, admin: viewAdmin }[S.route];
    Promise.resolve().then(fn).catch(function (e) { $('#view').innerHTML = '<div class="card"><div class="empty">Data load nahi hua.<br>' + esc(errMsg(e)) + '</div></div>'; });
  }
  function reloadRefs() {
    var cid = S.clinic.id;
    return Promise.all([
      DB.sel('branches', { eq: { clinic_id: cid }, order: ['sort'] }), DB.sel('doctors', { eq: { clinic_id: cid }, order: ['name'] }),
      DB.sel('templates', { eq: { clinic_id: cid }, order: ['key'] }), DB.sel('tracked_numbers', { eq: { clinic_id: cid }, order: ['created_at'] })
    ]).then(function (r) { S.branches = r[0]; S.doctors = r[1]; S.templates = r[2]; S.tracked = r[3]; });
  }

  /* =====================================================================
     DASHBOARD
     ===================================================================== */
  function rangeFrom(r) { var t = today(); if (r === 'today') return t; if (r === '7') return addDays(t, -6); if (r === '30') return addDays(t, -29); var d = parseYmd(t); d.setDate(1); return ymd(d); }
  function viewDashboard() {
    var mode = S.sub.dash || (role() === 'telecaller' ? 'leads' : 'patients'), rng = S.sub.range || '7';
    var head = '<div class="toolbar"><div class="seg" id="dMode"><button data-m="patients"' + (mode === 'patients' ? ' class="on"' : '') + '>Patients</button><button data-m="leads"' + (mode === 'leads' ? ' class="on"' : '') + '>Leads</button></div>' +
      '<div class="chips scroll" id="dRange">' + [['today', 'Aaj'], ['7', '7 din'], ['30', '30 din'], ['month', 'Is mahine']].map(function (x) { return '<button class="chip' + (x[0] === rng ? ' on' : '') + '" data-r="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div></div><div id="dash"><div class="loader"><div class="spin"></div></div></div>';
    $('#view').innerHTML = head;
    $('#dMode').onclick = function (e) { var b = e.target.closest('button'); if (b) { S.sub.dash = b.dataset.m; viewDashboard(); } };
    $('#dRange').onclick = function (e) { var b = e.target.closest('.chip'); if (b) { S.sub.range = b.dataset.r; viewDashboard(); } };
    return mode === 'leads' ? dashLeads(rangeFrom(rng)) : dashPatients(rangeFrom(rng));
  }

  function kpi(label, val, sub, color) { return '<div class="card kpi"><div class="l"><span class="dot" style="background:' + (color || 'var(--brand)') + '"></span>' + esc(label) + '</div><div class="v">' + esc(val) + '</div><div class="s">' + (sub || '') + '</div></div>'; }
  function bars(items, total, cls) {
    var mx = Math.max.apply(null, items.map(function (x) { return x[1]; }).concat([1]));
    return '<div class="bars ' + (cls || '') + '">' + items.map(function (x) { return '<div class="bar"><div class="t"><span>' + esc(x[0]) + '</span><b>' + x[1] + (total ? ' <span class="muted" style="font-weight:500">(' + Math.round(x[1] * 100 / Math.max(total, 1)) + '%)</span>' : '') + '</b></div><div class="track"><div class="fill" style="width:' + Math.max(2, x[1] * 100 / mx) + '%;background:' + (x[2] || 'var(--brand)') + '"></div></div></div>'; }).join('') + '</div>';
  }

  function dashPatients(from) {
    var t = today(), cid = S.clinic.id, n = periodDays(from), prevFrom = addDays(from, -n), trendN = Math.max(n, 14), trendFrom = addDays(t, -(trendN - 1));
    var q0 = prevFrom < trendFrom ? prevFrom : trendFrom;
    return Promise.all([
      DB.sel('appointments', bq({ eq: { clinic_id: cid }, gte: { starts_at: dayStart(t) }, lt: { starts_at: dayStart(addDays(t, 1)) }, order: ['starts_at'], join: { patient: ['patients', 'patient_id'] } })),
      DB.sel('appointments', bq({ eq: { clinic_id: cid }, gte: { starts_at: dayStart(q0) }, lt: { starts_at: dayStart(addDays(t, 8)) }, limit: 5000 })),
      DB.sel('followups', bq({ eq: { clinic_id: cid, status: 'pending' }, lte: { due_date: addDays(t, 1) }, order: ['due_date'], join: { patient: ['patients', 'patient_id'] } })),
      DB.sel('patients', bq({ eq: { clinic_id: cid }, gte: { created_at: dayStart(q0) }, limit: 5000 })),
      DB.sel('message_queue', { eq: { clinic_id: cid }, gte: { created_at: dayStart(from) }, limit: 5000 }),
      DB.sel('leads', bq({ eq: { clinic_id: cid }, gte: { created_at: dayStart(trendFrom) }, limit: 5000 }))
    ]).then(function (r) {
      var todayA = r[0].filter(function (a) { return a.status !== 'cancelled'; }), all = r[1], fu = r[2], P = r[3], msgs = r[4], L = r[5];
      var inR = function (iso, a, b) { var k = dayKey(iso); return k >= a && k <= b; };
      var rangeA = all.filter(function (a) { return inR(a.starts_at, from, t); }), prevA = all.filter(function (a) { return inR(a.starts_at, prevFrom, addDays(from, -1)); });
      var live = function (x) { return x.filter(function (a) { return a.status !== 'cancelled'; }); };
      var np = P.filter(function (p) { return inR(p.created_at, from, t); }), npPrev = P.filter(function (p) { return inR(p.created_at, prevFrom, addDays(from, -1)); });
      var show = function (x) { var d = x.filter(function (a) { return a.status === 'done' || a.status === 'arrived'; }).length, ns = x.filter(function (a) { return a.status === 'no_show'; }).length; return d + ns ? Math.round(d * 100 / (d + ns)) : null; };
      var sr = show(rangeA), srPrev = show(prevA);
      var online = rangeA.filter(function (a) { return a.source === 'online'; }).length, onlinePrev = prevA.filter(function (a) { return a.source === 'online'; }).length;
      var done = todayA.filter(function (a) { return a.status === 'done'; }).length, ns = todayA.filter(function (a) { return a.status === 'no_show'; }).length;
      var overdue = fu.filter(function (f) { return f.due_date < t; }), fuToday = fu.filter(function (f) { return f.due_date === t; }), fuTom = fu.filter(function (f) { return f.due_date === addDays(t, 1); });
      var sent = msgs.filter(function (m) { return m.status === 'sent'; }).length, failed = msgs.filter(function (m) { return m.status === 'failed'; }).length;
      var st = {}; rangeA.forEach(function (a) { st[a.status] = (st[a.status] || 0) + 1; });
      // trend
      var days = daysList(trendFrom, t), cnt = function (list, k) { var o = {}; list.forEach(function (x) { var d = dayKey(x[k]); o[d] = (o[d] || 0) + 1; }); return o; };
      var ca = cnt(live(all), 'starts_at'), cl = cnt(L, 'created_at'), cp = cnt(P, 'created_at');
      var trend = lineChart('chTrend', days.map(shortDay), [
        { name: 'Appointments', color: CH.blue, values: days.map(function (d) { return ca[d] || 0; }) },
        { name: 'Nayi leads', color: CH.orange, values: days.map(function (d) { return cl[d] || 0; }) },
        { name: 'Naye patients', color: CH.aqua, values: days.map(function (d) { return cp[d] || 0; }) }]);
      // next 7 days load
      var next = daysList(t, addDays(t, 6)).map(function (d) { var c = live(all).filter(function (a) { return dayKey(a.starts_at) === d; }).length; return [d === t ? 'Aaj' : DOW[parseYmd(d).getDay()], c, 'appointments • ' + shortDay(d)]; });
      // busy hours
      var hrs = {}; live(rangeA).forEach(function (a) { var h = new Date(a.starts_at).getHours(); hrs[h] = (hrs[h] || 0) + 1; });
      var hk = Object.keys(hrs).map(Number), h0 = hk.length ? Math.min.apply(null, hk.concat([10])) : 9, h1 = hk.length ? Math.max.apply(null, hk.concat([19])) : 20, hItems = [];
      for (var h = h0; h <= h1; h++) hItems.push([(h % 12 || 12) + (h >= 12 ? 'pm' : 'am'), hrs[h] || 0, 'appointments ' + (h % 12 || 12) + '–' + ((h + 1) % 12 || 12) + (h + 1 >= 12 ? ' PM' : ' AM')]);
      var peak = hItems.slice().sort(function (a, b) { return b[1] - a[1]; })[0];
      var rn = { today: 'aaj', '7': '7 din', '30': '30 din', month: 'is mahine' }[S.sub.range || '7'];
      var html = '<div class="grid g3">' +
        kpi2('Aaj ke appointments', todayA.length, done + ' done • ' + (todayA.length - done - ns) + ' baaki' + (ns ? ' • ' + ns + ' no-show' : ''), CH.blue, '', 'cal') +
        kpi2('Appointments (' + rn + ')', live(rangeA).length, '', CH.blue, delta(live(rangeA).length, live(prevA).length), 'grid') +
        kpi2('Naye patients', np.length, '', CH.aqua, delta(np.length, npPrev.length), 'users') +
        kpi2('Show-up rate', sr == null ? '—' : sr + '%', 'aaye / (aaye + no-show)', '#15803d', sr != null && srPrev != null ? '<span class="dl ' + (sr >= srPrev ? 'up' : 'down') + '">' + (sr >= srPrev ? '▲ ' : '▼ ') + Math.abs(sr - srPrev) + ' pts <span>vs pichhla</span></span>' : '', 'check') +
        kpi2('Online bookings', online, 'patient ne khud book kiya', '#6a4ce2', delta(online, onlinePrev), 'link') +
        kpi2('Follow-ups due', overdue.length + fuToday.length, fuToday.length + ' aaj • <span style="color:var(--red)">' + overdue.length + ' overdue</span> • ' + fuTom.length + ' kal', '#b45309', '', 'repeat') + '</div><div class="sp"></div>' +
        '<div class="grid g21"><div class="card"><div class="hd"><h3>Trend — pichhle ' + trendN + ' din</h3></div><div class="bd">' + trend + '</div></div>' +
        '<div class="card"><div class="hd"><h3>Agle 7 din ki booking</h3><a class="btn sm" href="#/calendar">Calendar</a></div><div class="bd">' + barChart('chNext', next, CH.blue, 250, 340) + '</div></div></div><div class="sp"></div>' +
        '<div class="grid g2"><div class="card"><div class="hd"><h3>Aaj ke appointments</h3><a class="btn sm" href="#/calendar">Calendar</a></div><div class="rows">' +
        (todayA.length ? todayA.map(apptRow).join('') : '<div class="empty">Aaj koi appointment nahi</div>') + '</div></div>' +
        '<div class="card"><div class="hd"><h3>Follow-ups (overdue, aaj, kal)</h3><a class="btn sm" href="#/followups">Sab dekho</a></div><div class="rows">' +
        (fu.length ? fu.slice(0, 12).map(fuRow).join('') : '<div class="empty">Koi follow-up due nahi</div>') + '</div></div></div><div class="sp"></div>' +
        '<div class="grid g2"><div class="card"><div class="hd"><h3>Sabse busy time</h3>' + (peak && peak[1] ? '<span class="pill teal">Peak: ' + peak[0] + '</span>' : '') + '</div><div class="bd">' + barChart('chHours', hItems, CH.blue) + '</div></div>' +
        '<div class="card"><div class="hd"><h3>Appointments ka status (' + rn + ')</h3></div><div class="bd">' +
        donut('chStatus', [{ name: 'Done', value: st.done || 0, color: '#15803d' }, { name: 'Booked', value: st.booked || 0, color: '#257de0' }, { name: 'Aa gaye', value: st.arrived || 0, color: '#6a4ce2' }, { name: 'No-show', value: st.no_show || 0, color: '#dc3c3d' }, { name: 'Cancelled', value: st.cancelled || 0, color: '#a3aba8' }].filter(function (x) { return x.value; }), 'appointments') + '</div></div></div><div class="sp"></div>' +
        '<div class="card"><div class="hd"><h3>Branch-wise (' + rn + ')</h3></div><div class="tblwrap"><table class="tbl"><thead><tr><th>Branch</th><th>Appointments</th><th>Online</th><th>Naye patients</th><th>Show-up</th><th>Follow-ups due</th></tr></thead><tbody>' +
        (function () {
          var bs = S.branches.filter(function (b) { return b.active && (S.branch === 'all' || S.branch === b.id); }), mx = 1;
          var rows = bs.map(function (b) { var a = live(rangeA).filter(function (x) { return x.branch_id === b.id; }); mx = Math.max(mx, a.length); return { b: b, a: a }; });
          return rows.map(function (x) {
            var s2 = show(rangeA.filter(function (a) { return a.branch_id === x.b.id; }));
            return '<tr><td><b>' + esc(x.b.name) + '</b></td><td><div class="cellbar"><i style="width:' + Math.round(x.a.length * 100 / mx) + '%"></i><span>' + x.a.length + '</span></div></td><td>' + x.a.filter(function (a) { return a.source === 'online'; }).length + '</td><td>' + np.filter(function (p) { return p.branch_id === x.b.id; }).length + '</td><td>' + (s2 == null ? '—' : s2 + '%') + '</td><td>' + fu.filter(function (f) { return f.branch_id === x.b.id; }).length + '</td></tr>';
          }).join('');
        })() + '</tbody></table></div></div>' +
        '<p class="muted">WhatsApp (' + rn + '): ' + sent + ' bheje' + (failed ? ' • <span style="color:var(--red)">' + failed + ' fail</span>' : '') + '. Graph par mouse le jao (ya tap karo) = exact number.</p>';
      $('#dash').innerHTML = html;
      bindRows($('#dash'), { appt: todayA, fu: fu });
    });
  }

  function dashLeads(from) {
    var cid = S.clinic.id, t = today(), n = periodDays(from), prevFrom = addDays(from, -n), trendN = Math.max(n, 14), trendFrom = addDays(t, -(trendN - 1)), q0 = prevFrom < trendFrom ? prevFrom : trendFrom;
    return DB.sel('leads', bq({ eq: { clinic_id: cid }, gte: { created_at: dayStart(q0) }, order: ['created_at', false], limit: 5000 })).then(function (ALL) {
      var inR = function (iso, a, b) { var k = dayKey(iso); return k >= a && k <= b; };
      var L = ALL.filter(function (l) { return inR(l.created_at, from, t); }), LP = ALL.filter(function (l) { return inR(l.created_at, prevFrom, addDays(from, -1)); });
      var nL = L.length, cnt = function (f, X) { return (X || L).filter(f).length; };
      var isConv = function (l) { return l.stage === 'booked' || l.stage === 'visited'; };
      var fresh = L.filter(function (l) { return l.stage === 'new'; });
      var conv = cnt(isConv), convP = cnt(isConv, LP), rate = nL ? Math.round(conv * 100 / nL) : 0, rateP = LP.length ? Math.round(convP * 100 / LP.length) : null;
      var order = ['new', 'contacted', 'interested', 'booked', 'visited'];
      var reached = function (s) { var i = order.indexOf(s); return cnt(function (l) { return order.indexOf(l.stage) >= i; }); };
      var srcItems = SOURCES.map(function (s) { return { name: s[1], value: cnt(function (l) { return l.source === s[0]; }), color: SRC_COL[s[0]] || SRC_COL.other }; }).filter(function (x) { return x.value; });
      var days = daysList(trendFrom, t), byDay = function (f) { var o = {}; ALL.filter(f).forEach(function (l) { var d = dayKey(l.created_at); o[d] = (o[d] || 0) + 1; }); return days.map(function (d) { return o[d] || 0; }); };
      var html = '<div class="grid g4">' +
        kpi2('Total leads', nL, '', CH.orange, delta(nL, LP.length), 'leads') +
        kpi2('Abhi baat nahi hui', fresh.length, 'Inko pehle call karein', '#dc3c3d', '', 'phone') +
        kpi2('Interested', cnt(function (l) { return l.stage === 'interested'; }), 'Follow-up karte raho', '#6a4ce2', '', 'repeat') +
        kpi2('Patient bane', conv, rate + '% conversion', '#15803d', rateP == null ? '' : '<span class="dl ' + (rate >= rateP ? 'up' : 'down') + '">' + (rate >= rateP ? '▲ ' : '▼ ') + Math.abs(rate - rateP) + ' pts <span>vs pichhla</span></span>', 'check') + '</div><div class="sp"></div>' +
        '<div class="grid g21"><div class="card"><div class="hd"><h3>Leads — pichhle ' + trendN + ' din</h3></div><div class="bd">' +
        lineChart('chLeads', days.map(shortDay), [{ name: 'Nayi leads', color: CH.orange, values: byDay(function () { return true; }) }, { name: 'Jo patient bane', color: CH.aqua, values: byDay(isConv) }]) + '</div></div>' +
        '<div class="card"><div class="hd"><h3>Leads kahan se aayi</h3></div><div class="bd">' + (srcItems.length ? donut('chSrc', srcItems, 'leads') : '<div class="empty">Abhi koi lead nahi</div>') + '</div></div></div><div class="sp"></div>' +
        '<div class="grid g2"><div class="card"><div class="hd"><h3>Funnel</h3></div><div class="bd">' + bars([['Lead aayi', nL, '#94a3b8'], ['WhatsApp gaya', reached('contacted'), 'var(--blue)'], ['Interested', reached('interested'), 'var(--violet)'], ['Appointment', reached('booked'), 'var(--amber)'], ['Aaya (Visited)', reached('visited'), 'var(--green)']], nL, 'funnel') + '</div></div>' +
        '<div class="card"><div class="hd"><h3>Ad numbers / campaigns</h3></div><div class="tblwrap"><table class="tbl"><thead><tr><th>Number / campaign</th><th>Leads</th><th>Patient bane</th></tr></thead><tbody>' +
        campaignRows(L) + '</tbody></table></div></div></div><div class="sp"></div>' +
        '<div class="card"><div class="hd"><h3>Call back list (abhi tak baat nahi hui)</h3><a class="btn sm" href="#/leads">Leads CRM</a></div><div class="rows">' +
        (fresh.length ? fresh.slice(0, 12).map(leadRow).join('') : '<div class="empty">Sab leads se baat ho chuki hai</div>') + '</div></div>';
      $('#dash').innerHTML = html;
      bindRows($('#dash'), { lead: fresh });
    });
  }
  function campaignRows(L) {
    var g = {};
    L.forEach(function (l) { var k = l.tracked_number_id ? 'tn:' + l.tracked_number_id : (l.campaign ? 'c:' + l.campaign : 's:' + l.source); g[k] = g[k] || { n: 0, c: 0, l: l }; g[k].n++; if (l.stage === 'booked' || l.stage === 'visited') g[k].c++; });
    var keys = Object.keys(g).sort(function (a, b) { return g[b].n - g[a].n; });
    if (!keys.length) return '<tr><td colspan="3" class="muted">Abhi koi lead nahi</td></tr>';
    return keys.map(function (k) {
      var x = g[k], tn = k.indexOf('tn:') === 0 ? by(S.tracked, k.slice(3)) : null;
      var label = tn ? '<b>' + esc(tn.label) + '</b><br><span class="muted">' + esc(tn.number) + '</span>' : (k.indexOf('c:') === 0 ? esc(k.slice(2)) : srcName(k.slice(2)));
      return '<tr><td>' + label + '</td><td>' + x.n + '</td><td>' + x.c + ' <span class="muted">(' + Math.round(x.c * 100 / x.n) + '%)</span></td></tr>';
    }).join('');
  }

  /* rows shared by pages */
  function apptRow(a) {
    var p = a.patient || {};
    return '<div class="row" data-appt="' + a.id + '"><div class="time">' + fmtTime(a.starts_at) + '</div><div class="mid"><div class="nm">' + esc(p.name || 'Patient') + '</div><div class="meta">' +
      esc([cleanMob(p.mobile), dName(a.doctor_id), S.branch === 'all' ? bName(a.branch_id) : '', a.reason].filter(Boolean).join(' • ')) + '</div></div><div class="right">' + apptPill(a.status) + contact(p.mobile) + '</div></div>';
  }
  function fuRow(f) {
    var p = f.patient || {}, t = today(), cls = f.due_date < t ? 'red' : f.due_date === t ? 'amber' : 'blue';
    return '<div class="row" data-fu="' + f.id + '"><div class="av">' + esc(initials(p.name)) + '</div><div class="mid"><div class="nm">' + esc(p.name || 'Patient') + '</div><div class="meta">' +
      esc([cleanMob(p.mobile), f.every_days ? 'Har ' + everyName(f.every_days) : 'Ek baar', S.branch === 'all' ? bName(f.branch_id) : '', f.note].filter(Boolean).join(' • ')) + '</div></div><div class="right">' +
      pill((f.due_date < t ? 'Overdue ' : '') + niceDay(f.due_date), cls) + contact(p.mobile) + '</div></div>';
  }
  function everyName(n) { return n === 30 ? '1 mahina' : n + ' din'; }
  function leadRow(l) {
    var st = stage(l.stage);
    return '<div class="row" data-lead="' + l.id + '"><div class="av">' + esc(initials(l.name || l.mobile)) + '</div><div class="mid"><div class="nm">' + esc(l.name || cleanMob(l.mobile)) + '</div><div class="meta">' +
      esc([l.name ? cleanMob(l.mobile) : '', l.campaign, S.branch === 'all' ? bName(l.branch_id) : '', ago(l.last_activity_at || l.created_at)].filter(Boolean).join(' • ')) + '</div></div><div class="right">' +
      srcBadge(l.source) + pill(st[1], st[2]) + (l.contacts > 1 ? pill(l.contacts + 'x', 'amber') : '') + contact(l.mobile) + '</div></div>';
  }
  function bindRows(root, data) {
    $$('[data-appt]', root).forEach(function (el) { el.onclick = function () { apptDetail(by(data.appt, el.dataset.appt)); }; });
    $$('[data-fu]', root).forEach(function (el) { el.onclick = function () { fuDetail(by(data.fu, el.dataset.fu)); }; });
    $$('[data-lead]', root).forEach(function (el) { el.onclick = function () { leadDetail(el.dataset.lead); }; });
    $$('[data-pt]', root).forEach(function (el) { el.onclick = function () { patientDetail(el.dataset.pt); }; });
  }

  /* =====================================================================
     LEADS CRM
     ===================================================================== */
  function viewLeads() {
    var v = S.sub.lview || 'list', src = S.sub.lsrc || 'all', stg = S.sub.lstage || 'all', tn = S.sub.ltn || 'all';
    $('#view').innerHTML = '<div class="toolbar"><div class="search grow">' + ic('search') + '<input class="inp" id="lq" placeholder="Naam, mobile ya campaign" value="' + esc(S.sub.lq || '') + '"></div>' +
      '<div class="seg" id="lView"><button data-v="list"' + (v === 'list' ? ' class="on"' : '') + '>List</button><button data-v="board"' + (v === 'board' ? ' class="on"' : '') + '>Pipeline</button></div>' +
      '<select class="inp" id="lStage" style="width:auto"><option value="all">Saare stage</option>' + STAGES.map(function (s) { return '<option value="' + s[0] + '"' + (stg === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select>' +
      '<select class="inp" id="lTn" style="width:auto"><option value="all">Saare numbers</option>' + S.tracked.map(function (t) { return '<option value="' + t.id + '"' + (tn === t.id ? ' selected' : '') + '>' + esc(t.label) + '</option>'; }).join('') + '</select></div>' +
      '<div class="chips scroll" id="lSrc" style="margin-bottom:14px">' + [['all', 'Sab']].concat(SOURCES).map(function (s) { return '<button class="chip' + (src === s[0] ? ' on' : '') + '" data-s="' + s[0] + '">' + s[1] + '</button>'; }).join('') + '</div><div id="lBody"><div class="loader"><div class="spin"></div></div></div>';
    $('#lView').onclick = function (e) { var b = e.target.closest('button'); if (b) { S.sub.lview = b.dataset.v; viewLeads(); } };
    $('#lSrc').onclick = function (e) { var b = e.target.closest('.chip'); if (b) { S.sub.lsrc = b.dataset.s; viewLeads(); } };
    $('#lStage').onchange = function (e) { S.sub.lstage = e.target.value; viewLeads(); };
    $('#lTn').onchange = function (e) { S.sub.ltn = e.target.value; viewLeads(); };
    $('#lq').oninput = debounce(function (e) { S.sub.lq = e.target.value; loadLeads(); }, 300);
    return loadLeads();
  }
  function loadLeads() {
    var q = bq({ eq: { clinic_id: S.clinic.id }, order: ['last_activity_at', false], limit: 500 });
    if (S.sub.lsrc && S.sub.lsrc !== 'all') q.eq.source = S.sub.lsrc;
    if (S.sub.lstage && S.sub.lstage !== 'all' && S.sub.lview !== 'board') q.eq.stage = S.sub.lstage;
    if (S.sub.ltn && S.sub.ltn !== 'all') q.eq.tracked_number_id = S.sub.ltn;
    if (S.sub.lq) q.search = { cols: ['name', 'mobile', 'campaign'], q: S.sub.lq };
    return DB.sel('leads', q).then(function (L) {
      S.leadsCache = L;
      var box = $('#lBody'); if (!box) return;
      if (S.sub.lview === 'board') {
        box.innerHTML = '<div class="board">' + STAGES.map(function (s) {
          var items = L.filter(function (l) { return l.stage === s[0]; });
          return '<div class="col" data-stage="' + s[0] + '"><h4>' + s[1] + ' <span class="pill">' + items.length + '</span></h4>' + items.map(function (l) {
            return '<div class="lcard" draggable="true" data-lead="' + l.id + '"><div class="nm">' + esc(l.name || cleanMob(l.mobile)) + '</div><div class="meta">' + esc([cleanMob(l.mobile), ago(l.last_activity_at)].join(' • ')) + '</div>' + srcBadge(l.source) + '</div>';
          }).join('') + '</div>';
        }).join('') + '</div><p class="muted">Card ko kheench kar dusre column mein chhodo, stage badal jayega. Phone par card kholkar stage badlo.</p>';
        bindRows(box, {});
        $$('.lcard', box).forEach(function (c) { c.ondragstart = function (e) { e.dataTransfer.setData('text/plain', c.dataset.lead); }; });
        $$('.col', box).forEach(function (col) {
          col.ondragover = function (e) { e.preventDefault(); col.classList.add('over'); };
          col.ondragleave = function () { col.classList.remove('over'); };
          col.ondrop = function (e) { e.preventDefault(); col.classList.remove('over'); setStage(e.dataTransfer.getData('text/plain'), col.dataset.stage).then(loadLeads); };
        });
      } else {
        box.innerHTML = '<div class="card"><div class="hd"><h3>' + L.length + ' leads</h3><button class="btn sm" id="lExp">' + ic('download') + 'Excel</button></div><div class="rows">' + (L.length ? L.map(leadRow).join('') : '<div class="empty">Koi lead nahi mili</div>') + '</div></div>';
        bindRows(box, {});
        $('#lExp').onclick = function () { exportCsv('leads', L, ['created_at', 'name', 'mobile', 'source', 'campaign', 'stage', 'contacts', 'branch', 'notes']); };
      }
    });
  }
  function setStage(id, st) {
    var patch = { stage: st, last_activity_at: new Date().toISOString() };
    return DB.upd('leads', id, patch).then(function () {
      return DB.ins('lead_events', { clinic_id: S.clinic.id, lead_id: id, kind: 'stage', detail: 'Stage: ' + stage(st)[1] });
    }).then(function () { toast('Stage: ' + stage(st)[1] + ' ✓'); }).catch(function (e) { toast(errMsg(e), true); });
  }
  function leadFields() {
    return [
      { k: 'name', l: 'Naam', t: 'text' },
      { k: 'mobile', l: 'Mobile', t: 'tel', req: true },
      { k: 'source', l: 'Lead kahan se aayi?', t: 'chips', req: true, opts: SOURCES, def: 'facebook' },
      { k: 'campaign', l: 'Campaign / ad ka naam', t: 'text', ph: 'Jaise: Health Camp Dec' },
      { k: 'branch_id', l: 'Branch', t: 'select', req: true, opts: S.branches.filter(function (b) { return b.active; }).map(function (b) { return [b.id, b.name]; }), def: S.branch !== 'all' ? S.branch : (S.branches[0] || {}).id },
      { k: 'notes', l: 'Notes', t: 'textarea' }
    ];
  }
  function leadForm(l) {
    formDrawer(l ? 'Lead edit' : 'Nayi lead', leadFields(), l || null, function (v) {
      if (l) return DB.upd('leads', l.id, v).then(function () { toast('Update ho gaya ✓'); render(); });
      return DB.sel('leads', { eq: { clinic_id: S.clinic.id, mobile: v.mobile } }).then(function (ex) {
        if (ex.length && !confirm('Is number ki lead pehle se hai (' + (ex[0].name || ex[0].mobile) + '). Phir bhi nayi banayein?')) return false;
        v.clinic_id = S.clinic.id;
        return DB.ins('leads', v).then(function (x) { return DB.ins('lead_events', { clinic_id: S.clinic.id, lead_id: x.id, kind: 'note', detail: 'Lead haath se add ki' }); }).then(function () { toast('Lead add ho gayi ✓ Welcome WhatsApp queue mein'); if (S.route === 'leads' || S.route === 'dashboard') render(); });
      });
    });
  }
  function leadDetail(id) {
    openDrawer('Lead', '<div class="loader"><div class="spin"></div></div>', '');
    Promise.all([DB.sel('leads', { eq: { id: id } }), DB.sel('lead_events', { eq: { lead_id: id }, order: ['created_at', false] }), DB.sel('message_queue', { eq: { ref_id: id }, order: ['created_at', false] })]).then(function (r) {
      var l = r[0][0]; if (!l) return closeDrawer();
      var ev = r[1].map(function (e) { return { t: e.created_at, d: e.detail || e.kind }; }).concat(r[2].map(function (m) { return { t: m.created_at, d: 'WhatsApp: ' + tplName(m.template_key) + ' (' + m.status + ')' }; })).sort(function (a, b) { return a.t < b.t ? 1 : -1; });
      var tn = by(S.tracked, l.tracked_number_id);
      $('#dTitle').textContent = l.name || cleanMob(l.mobile);
      $('#dBody').innerHTML = '<div class="chips" style="margin-bottom:12px">' + srcBadge(l.source) + pill(stage(l.stage)[1], stage(l.stage)[2]) + (l.contacts > 1 ? pill(l.contacts + ' baar contact kiya', 'amber') : '') + '</div>' +
        '<dl class="kv"><dt>Mobile</dt><dd>' + esc(cleanMob(l.mobile)) + '</dd><dt>Branch</dt><dd>' + esc(bName(l.branch_id) || '—') + '</dd><dt>Campaign</dt><dd>' + esc(l.campaign || '—') + '</dd>' +
        (tn ? '<dt>Ad number</dt><dd>' + esc(tn.label + ' (' + tn.number + ')') + '</dd>' : '') + '<dt>Aayi</dt><dd>' + esc(fmtDate(l.created_at) + ' ' + fmtTime(l.created_at)) + '</dd>' + (l.notes ? '<dt>Notes</dt><dd>' + esc(l.notes) + '</dd>' : '') + '</dl>' +
        '<div class="mt"><label class="muted" style="font-size:12.5px;font-weight:650">Stage badlo</label><div class="chips" id="lStg" style="margin-top:6px">' + STAGES.map(function (s) { return '<button class="chip' + (s[0] === l.stage ? ' on' : '') + '" data-s="' + s[0] + '">' + s[1] + '</button>'; }).join('') + '</div></div>' +
        '<div class="mt" style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="tel:+91' + cleanMob(l.mobile) + '">' + ic('phone') + 'Call</a><a class="btn" href="' + waLink(l.mobile) + '" target="_blank" rel="noopener">' + ic('wa') + 'WhatsApp</a>' +
        '<button class="btn" id="lWa">' + ic('wa') + 'Template bhejo</button><button class="btn pri" id="lBook">' + ic('cal') + 'Appointment book karo</button><button class="btn" id="lEdit">Edit</button></div>' +
        '<div class="mt"><div class="frow" style="grid-template-columns:1fr auto"><input class="inp" id="lNote" placeholder="Note likho (jaise: kal call karna)"><button class="btn" id="lNoteBtn">Add</button></div></div>' +
        '<h4 style="margin:18px 0 10px">Timeline</h4><div class="timeline">' + (ev.length ? ev.map(function (e) { return '<div class="tl">' + esc(e.d) + '<small>' + esc(fmtDate(e.t) + ' ' + fmtTime(e.t)) + '</small></div>'; }).join('') : '<div class="muted">Kuch nahi</div>') + '</div>';
      $('#lStg').onclick = function (e) { var b = e.target.closest('.chip'); if (!b) return; setStage(l.id, b.dataset.s).then(function () { leadDetail(l.id); if (S.route === 'leads') loadLeads(); }); };
      $('#lEdit').onclick = function () { leadForm(l); };
      $('#lWa').onclick = function () { waSendDrawer({ mobile: l.mobile, name: l.name, ref_type: 'lead', ref_id: l.id }); };
      $('#lNoteBtn').onclick = function () { var t = $('#lNote').value.trim(); if (!t) return; DB.ins('lead_events', { clinic_id: S.clinic.id, lead_id: l.id, kind: 'note', detail: t }).then(function () { return DB.upd('leads', l.id, { last_activity_at: new Date().toISOString() }); }).then(function () { leadDetail(l.id); }); };
      $('#lBook').onclick = function () { bookFromLead(l); };
    }).catch(function (e) { $('#dBody').innerHTML = '<div class="empty">' + esc(errMsg(e)) + '</div>'; });
  }
  function bookFromLead(l) {
    var p0 = l.patient_id ? DB.sel('patients', { eq: { id: l.patient_id } }) : DB.sel('patients', { eq: { clinic_id: S.clinic.id, mobile: cleanMob(l.mobile) } });
    p0.then(function (ps) {
      if (ps[0]) return ps[0];
      return DB.ins('patients', { clinic_id: S.clinic.id, name: l.name || 'Patient ' + cleanMob(l.mobile).slice(-4), mobile: l.mobile, branch_id: l.branch_id || (S.branches[0] || {}).id, source: l.source, lead_id: l.id });
    }).then(function (p) {
      return DB.upd('leads', l.id, { patient_id: p.id }).then(function () { return p; });
    }).then(function (p) { apptForm({ patient: p, branch_id: l.branch_id, onSaved: function () { setStage(l.id, 'booked'); } }); }).catch(function (e) { toast(errMsg(e), true); });
  }
  function tplName(k) { if (String(k).indexOf('gg:') === 0) return String(k).slice(3) + ' (Getgabs)'; var t = S.templates.filter(function (x) { return x.key === k; })[0]; return t ? t.name : k; }

  /* =====================================================================
     PATIENTS
     ===================================================================== */
  function viewPatients() {
    $('#view').innerHTML = '<div class="toolbar"><div class="search grow">' + ic('search') + '<input class="inp" id="pq" placeholder="Naam, mobile ya patient ID" value="' + esc(S.sub.pq || '') + '"></div><button class="btn" id="pExp">' + ic('download') + 'Excel</button></div><div id="pBody"><div class="loader"><div class="spin"></div></div></div>';
    $('#pq').oninput = debounce(function (e) { S.sub.pq = e.target.value; loadPatients(); }, 300);
    $('#pExp').onclick = function () { exportCsv('patients', S.ptCache || [], ['code', 'name', 'mobile', 'gender', 'age', 'city', 'branch', 'source', 'created_at', 'notes']); };
    return loadPatients();
  }
  function loadPatients() {
    var q = bq({ eq: { clinic_id: S.clinic.id }, order: ['created_at', false], limit: 500 });
    if (S.sub.pq) q.search = { cols: ['name', 'mobile', 'code'], q: S.sub.pq };
    return DB.sel('patients', q).then(function (P) {
      S.ptCache = P;
      $('#pBody').innerHTML = '<div class="card"><div class="hd"><h3>' + P.length + ' patients</h3></div><div class="rows">' + (P.length ? P.map(function (p) {
        return '<div class="row" data-pt="' + p.id + '"><div class="av">' + esc(initials(p.name)) + '</div><div class="mid"><div class="nm">' + esc(p.name) + ' <span class="muted" style="font-weight:500">' + esc(p.code || '') + '</span></div><div class="meta">' +
          esc([cleanMob(p.mobile), [p.gender, p.age ? p.age + ' yr' : ''].filter(Boolean).join(', '), bName(p.branch_id), 'Added ' + fmtDate(p.created_at)].filter(Boolean).join(' • ')) + '</div></div><div class="right">' + (p.source ? srcBadge(p.source) : '') + contact(p.mobile) + '</div></div>';
      }).join('') : '<div class="empty">Koi patient nahi mila</div>') + '</div></div>';
      bindRows($('#pBody'), {});
    });
  }
  function patientFields() {
    return [
      { k: 'name', l: 'Patient ka naam', t: 'text', req: true },
      { k: 'mobile', l: 'Mobile', t: 'tel', req: true },
      { k: 'branch_id', l: 'Branch', t: 'select', req: true, opts: S.branches.filter(function (b) { return b.active; }).map(function (b) { return [b.id, b.name]; }), def: S.branch !== 'all' ? S.branch : (S.branches[0] || {}).id },
      { k: 'gender', l: 'Gender', t: 'chips', opts: [['Male', 'Male'], ['Female', 'Female'], ['Other', 'Other']] },
      { k: 'age', l: 'Umar', t: 'number' },
      { k: 'city', l: 'City / Area', t: 'text' },
      { k: 'source', l: 'Kaise pata chala?', t: 'select', opts: SOURCES },
      { k: 'notes', l: 'Notes (bimari, allergy)', t: 'textarea' }
    ];
  }
  function patientForm(p, after) {
    formDrawer(p ? 'Patient edit' : 'Naya patient', patientFields(), p || null, function (v) {
      v.age = v.age ? parseInt(v.age, 10) : null;
      if (p) return DB.upd('patients', p.id, v).then(function (x) { toast('Update ho gaya ✓'); if (after) after(x); else render(); });
      return DB.sel('patients', { eq: { clinic_id: S.clinic.id, mobile: v.mobile } }).then(function (ex) {
        if (ex.length && !confirm('Is mobile par pehle se patient hai: ' + ex.map(function (x) { return x.name + ' (' + x.code + ')'; }).join(', ') + '.\nFamily member ho to OK dabayein.')) return false;
        v.clinic_id = S.clinic.id;
        return DB.ins('patients', v).then(function (x) { toast('Patient add ho gaya ✓ ' + (x.code || '')); if (after) after(x); else if (S.route === 'patients') render(); });
      });
    });
  }
  function patientDetail(id) {
    openDrawer('Patient', '<div class="loader"><div class="spin"></div></div>', '');
    Promise.all([DB.sel('patients', { eq: { id: id } }), DB.sel('appointments', { eq: { patient_id: id }, order: ['starts_at', false] }), DB.sel('followups', { eq: { patient_id: id }, order: ['due_date', false] })]).then(function (r) {
      var p = r[0][0]; if (!p) return closeDrawer();
      $('#dTitle').textContent = p.name;
      $('#dBody').innerHTML = '<dl class="kv"><dt>Patient ID</dt><dd>' + esc(p.code || '—') + '</dd><dt>Mobile</dt><dd>' + esc(cleanMob(p.mobile)) + '</dd><dt>Branch</dt><dd>' + esc(bName(p.branch_id) || '—') + '</dd>' +
        '<dt>Gender / umar</dt><dd>' + esc([p.gender, p.age].filter(Boolean).join(', ') || '—') + '</dd><dt>City</dt><dd>' + esc(p.city || '—') + '</dd><dt>Source</dt><dd>' + esc(srcName(p.source)) + '</dd>' + (p.notes ? '<dt>Notes</dt><dd>' + esc(p.notes) + '</dd>' : '') + '</dl>' +
        '<div class="mt" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" id="pBook">' + ic('cal') + 'Appointment</button><button class="btn" id="pFu">' + ic('repeat') + 'Follow-up</button><button class="btn" id="pEdit">Edit</button><button class="btn" id="pWa">' + ic('wa') + 'Template bhejo</button>' + contact(p.mobile) + '</div>' +
        '<h4 style="margin:18px 0 8px">Appointments</h4><div class="card rows">' + (r[1].length ? r[1].map(function (a) { return '<div class="row" data-appt="' + a.id + '"><div class="mid"><div class="nm">' + esc(fmtDate(a.starts_at) + ' • ' + fmtTime(a.starts_at)) + '</div><div class="meta">' + esc([bName(a.branch_id), dName(a.doctor_id), a.reason].filter(Boolean).join(' • ')) + '</div></div>' + apptPill(a.status) + '</div>'; }).join('') : '<div class="empty">Abhi koi appointment nahi</div>') + '</div>' +
        '<h4 style="margin:18px 0 8px">Follow-ups</h4><div class="card rows">' + (r[2].length ? r[2].map(function (f) { return '<div class="row" data-fu="' + f.id + '"><div class="mid"><div class="nm">' + esc(fmtDate(f.due_date)) + '</div><div class="meta">' + esc([f.every_days ? 'Har ' + everyName(f.every_days) : 'Ek baar', f.note].filter(Boolean).join(' • ')) + '</div></div>' + pill(f.status === 'pending' ? 'Pending' : f.status === 'done' ? 'Done' : f.status, f.status === 'done' ? 'green' : f.status === 'pending' ? 'amber' : '') + '</div>'; }).join('') : '<div class="empty">Koi follow-up nahi</div>') + '</div>';
      r[1].forEach(function (a) { a.patient = p; }); r[2].forEach(function (f) { f.patient = p; });
      bindRows($('#dBody'), { appt: r[1], fu: r[2] });
      $('#pBook').onclick = function () { apptForm({ patient: p }); };
      $('#pFu').onclick = function () { followupForm({ patient: p }); };
      $('#pEdit').onclick = function () { patientForm(p, function () { patientDetail(p.id); }); };
      $('#pWa').onclick = function () { waSendDrawer({ mobile: p.mobile, name: p.name, ref_type: 'patient', ref_id: p.id }); };
    });
  }

  /* patient picker used by appointment + follow-up forms */
  function pickerHtml(p) {
    return '<div class="fld" id="w_patient"><label>Patient <span class="req">*</span></label><div id="pkSel">' + (p ? pickedHtml(p) : '') + '</div>' +
      '<div id="pkFind"' + (p ? ' class="hide"' : '') + '><div class="search">' + ic('search') + '<input class="inp" id="pkQ" placeholder="Naam ya mobile se dhundho" autocomplete="off"></div><div id="pkRes" class="card rows" style="margin-top:6px;max-height:220px;overflow:auto"></div>' +
      '<button type="button" class="btn sm mt" id="pkNew">' + ic('plus') + 'Naya patient yahin banao</button></div><div class="msg">Patient chunein</div></div>';
  }
  function pickedHtml(p) { return '<div class="info" style="display:flex;align-items:center;gap:10px"><div class="av">' + esc(initials(p.name)) + '</div><div style="flex:1"><b>' + esc(p.name) + '</b><br><span class="muted">' + esc([p.code, cleanMob(p.mobile)].join(' • ')) + '</span></div><button type="button" class="btn sm" id="pkChange">Badlo</button></div>'; }
  function bindPicker(state, onPick) {
    function setP(p) { state.patient = p; $('#pkSel').innerHTML = pickedHtml(p); $('#pkFind').classList.add('hide'); $('#w_patient').classList.remove('err'); $('#pkChange').onclick = function () { state.patient = null; $('#pkSel').innerHTML = ''; $('#pkFind').classList.remove('hide'); $('#pkQ').focus(); }; if (onPick) onPick(p); }
    if (state.patient) setP(state.patient);
    var q = $('#pkQ'); if (!q) return;
    q.oninput = debounce(function () {
      var s = q.value.trim(); if (s.length < 2) { $('#pkRes').innerHTML = ''; return; }
      var digits = cleanMob(s);
      DB.sel('patients', { eq: { clinic_id: S.clinic.id }, search: { cols: ['name', 'mobile', 'code'], q: /^\d{3,}$/.test(digits) && digits.length >= 3 && !/[a-z]/i.test(s) ? digits : s }, limit: 8 }).then(function (P) {
        $('#pkRes').innerHTML = P.length ? P.map(function (p) { return '<div class="row" data-pick="' + p.id + '"><div class="av">' + esc(initials(p.name)) + '</div><div class="mid"><div class="nm">' + esc(p.name) + '</div><div class="meta">' + esc([p.code, cleanMob(p.mobile), bName(p.branch_id)].join(' • ')) + '</div></div></div>'; }).join('') : '<div class="empty" style="padding:12px">Nahi mila. Naya patient banao.</div>';
        $$('[data-pick]', $('#pkRes')).forEach(function (el) { el.onclick = function () { setP(by(P, el.dataset.pick)); }; });
      });
    }, 250);
    $('#pkNew').onclick = function () {
      var s = q.value.trim(), pre = /\d{6,}/.test(s) ? { mobile: cleanMob(s) } : { name: s };
      formDrawer('Naya patient', patientFields(), pre, function (v) {
        v.clinic_id = S.clinic.id; v.age = v.age ? parseInt(v.age, 10) : null;
        return DB.ins('patients', v).then(function (p) { toast('Patient add ho gaya ✓ ' + (p.code || '')); state.reopen(p); return false; });
      });
    };
  }

  /* =====================================================================
     APPOINTMENTS
     ===================================================================== */
  function viewAppointments() {
    var d = S.sub.day || today(), doc = S.sub.doc || 'all';
    S.sub.day = d;
    $('#view').innerHTML = '<div class="toolbar"><div class="daynav"><button class="iconbtn" id="aPrev">' + ic('left') + '</button><b class="big">' + esc(niceDay(d)) + ' <span class="muted" style="font-weight:500">' + esc(fmtDate(d)) + '</span></b><button class="iconbtn" id="aNext">' + ic('right') + '</button></div>' +
      '<input type="date" class="inp" id="aDate" value="' + d + '" style="width:auto"><button class="btn sm" id="aToday">Aaj</button><div class="grow"></div>' +
      '<select class="inp" id="aDoc" style="width:auto"><option value="all">Saare doctors</option>' + S.doctors.filter(function (x) { return x.active; }).map(function (x) { return '<option value="' + x.id + '"' + (doc === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></div><div id="aBody"><div class="loader"><div class="spin"></div></div></div>';
    $('#aPrev').onclick = function () { S.sub.day = addDays(d, -1); viewAppointments(); };
    $('#aNext').onclick = function () { S.sub.day = addDays(d, 1); viewAppointments(); };
    $('#aToday').onclick = function () { S.sub.day = today(); viewAppointments(); };
    $('#aDate').onchange = function (e) { if (e.target.value) { S.sub.day = e.target.value; viewAppointments(); } };
    $('#aDoc').onchange = function (e) { S.sub.doc = e.target.value; viewAppointments(); };
    var q = bq({ eq: { clinic_id: S.clinic.id }, gte: { starts_at: dayStart(d) }, lt: { starts_at: dayStart(addDays(d, 1)) }, order: ['starts_at'], join: { patient: ['patients', 'patient_id'] } });
    if (doc !== 'all') q.eq.doctor_id = doc;
    return DB.sel('appointments', q).then(function (A) {
      var live = A.filter(function (a) { return a.status !== 'cancelled'; }), c = function (s) { return A.filter(function (a) { return a.status === s; }).length; };
      $('#aBody').innerHTML = '<div class="chips" style="margin-bottom:12px">' + pill(live.length + ' appointments', 'teal') + pill(c('done') + ' done', 'green') + pill(c('booked') + ' booked', 'blue') + (c('no_show') ? pill(c('no_show') + ' no-show', 'red') : '') + (c('cancelled') ? pill(c('cancelled') + ' cancelled') : '') + '</div>' +
        '<div class="card"><div class="rows">' + (A.length ? A.map(apptRow).join('') : '<div class="empty">Is din koi appointment nahi.<br><button class="btn pri mt" id="aAdd">' + ic('plus') + 'Appointment book karo</button></div>') + '</div></div>';
      bindRows($('#aBody'), { appt: A });
      var b = $('#aAdd'); if (b) b.onclick = function () { apptForm({ date: d }); };
    });
  }
  function apptForm(o) {
    o = o || {};
    var a = o.appt || null, state = { patient: o.patient || (a && a.patient) || null };
    var dt = a ? new Date(a.starts_at) : null;
    var vals = {
      branch_id: a ? a.branch_id : (o.branch_id || (state.patient && state.patient.branch_id) || (S.branch !== 'all' ? S.branch : (S.branches[0] || {}).id)),
      doctor_id: a ? a.doctor_id : (o.doctor_id !== undefined ? o.doctor_id : (S.doctors.filter(function (x) { return x.active; })[0] || {}).id),
      date: a ? ymd(dt) : (o.date || today()), time: a ? pad(dt.getHours()) + ':' + pad(dt.getMinutes()) : (o.time || ''), reason: a ? a.reason : '', notes: a ? a.notes : ''
    };
    var fields = [
      { k: 'branch_id', l: 'Branch', t: 'select', req: true, opts: S.branches.filter(function (b) { return b.active; }).map(function (b) { return [b.id, b.name]; }) },
      { k: 'doctor_id', l: 'Doctor', t: 'select', opts: S.doctors.filter(function (x) { return x.active; }).map(function (x) { return [x.id, x.name]; }) },
      { k: 'date', l: 'Date', t: 'date', req: true },
      { k: 'time', l: 'Time', t: 'time', req: true, ph: '— Time chunein —' },
      { k: 'reason', l: 'Problem / reason', t: 'text', ph: 'Jaise: Back pain' },
      { k: 'notes', l: 'Notes', t: 'textarea' }
    ];
    function draw() {
      fields.forEach(function (f) { f._vals = vals; });
      openDrawer(a ? 'Appointment edit' : 'Appointment book karo', pickerHtml(state.patient) + '<div id="slotInfo"></div>' + fields.map(function (f) { return fieldHtml(f, vals[f.k]); }).join(''),
        '<button class="btn" id="fCancel">Cancel</button><button class="btn pri" id="fSave">' + (a ? 'Update' : 'Book karo') + '</button>');
      state.reopen = function (p) { vals = Object.assign(vals, readForm(fields)); state.patient = p; vals.branch_id = vals.branch_id || p.branch_id; draw(); };
      bindPicker(state, function (p) { if (!a && p.branch_id) { var bs = $('#f_branch_id'); if (bs && !bs.value) bs.value = p.branch_id; } });
      bindForm(fields, debounce(slotCheck, 250));
      $('#fCancel').onclick = closeDrawer;
      $('#fSave').onclick = save;
    }
    function slotCheck(v) {
      var box = $('#slotInfo'); if (!box || !v.date || !v.time) { if (box) box.innerHTML = ''; return; }
      var st = new Date(v.date + 'T' + v.time + ':00');
      DB.sel('appointments', { eq: { clinic_id: S.clinic.id, branch_id: v.branch_id }, gte: { starts_at: new Date(st.getTime() - 14 * 60000).toISOString() }, lte: { starts_at: new Date(st.getTime() + 14 * 60000).toISOString() } }).then(function (A) {
        var clash = A.filter(function (x) { return x.status !== 'cancelled' && (!a || x.id !== a.id) && (!v.doctor_id || !x.doctor_id || x.doctor_id === v.doctor_id); });
        box.innerHTML = clash.length ? '<div class="warn" style="margin-bottom:12px">Is time ke aas-paas ' + clash.length + ' appointment pehle se hai. Phir bhi book kar sakte ho.</div>' : '';
      }).catch(function () {});
    }
    function save() {
      var v = validate(fields); if (!state.patient) { $('#w_patient').classList.add('err'); toast('Patient chunein', true); return; } if (!v) return;
      var row = { branch_id: v.branch_id, doctor_id: v.doctor_id || null, starts_at: new Date(v.date + 'T' + v.time + ':00').toISOString(), reason: v.reason, notes: v.notes, patient_id: state.patient.id };
      var b = $('#fSave'); b.disabled = true; b.textContent = 'Saving…';
      (a ? DB.upd('appointments', a.id, row) : DB.ins('appointments', Object.assign(row, { clinic_id: S.clinic.id, status: 'booked', duration_min: slotMin() }))).then(function () {
        closeDrawer(); toast(a ? 'Appointment update ho gaya ✓' : 'Appointment book ✓ Confirm WhatsApp queue mein');
        if (o.onSaved) o.onSaved();
        if (!a && S.route === 'appointments') S.sub.day = v.date;
        render();
      }).catch(function (e) { b.disabled = false; b.textContent = a ? 'Update' : 'Book karo'; toast(errMsg(e), true); });
    }
    draw();
  }
  function apptDetail(a) {
    if (!a) return;
    var p = a.patient || {};
    openDrawer(p.name || 'Appointment', '<div class="chips" style="margin-bottom:12px">' + apptPill(a.status) + '</div><dl class="kv"><dt>Date</dt><dd>' + esc(niceDay(ymd(new Date(a.starts_at))) + ', ' + fmtDate(a.starts_at)) + '</dd><dt>Time</dt><dd>' + esc(fmtTime(a.starts_at)) + '</dd>' +
      '<dt>Patient</dt><dd>' + esc((p.name || '') + ' • ' + cleanMob(p.mobile)) + '</dd><dt>Branch</dt><dd>' + esc(bName(a.branch_id)) + '</dd><dt>Doctor</dt><dd>' + esc(dName(a.doctor_id) || '—') + '</dd><dt>Reason</dt><dd>' + esc(a.reason || '—') + '</dd></dl>' +
      '<h4 style="margin:18px 0 8px">Status badlo</h4><div class="chips" id="aSt">' +
      [['arrived', 'Aa gaye'], ['done', 'Done (checkup ho gaya)'], ['no_show', 'Nahi aaye (No-show)'], ['cancelled', 'Cancel'], ['booked', 'Booked']].map(function (s) { return '<button class="chip' + (a.status === s[0] ? ' on' : '') + '" data-s="' + s[0] + '">' + s[1] + '</button>'; }).join('') + '</div>' +
      '<div class="mt" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="aEdit">Edit / time badlo</button><button class="btn" id="aPt">Patient profile</button>' + contact(p.mobile) + '</div>', '');
    $('#aSt').onclick = function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      var s = b.dataset.s;
      DB.upd('appointments', a.id, { status: s }).then(function () {
        toast('Status: ' + APPT_ST[s][0] + ' ✓' + (s === 'no_show' ? ' • Missed WhatsApp queue mein' : ''));
        a.status = s;
        if (s === 'done') nextFollowup(a); else { closeDrawer(); render(); }
      }).catch(function (er) { toast(errMsg(er), true); });
    };
    $('#aEdit').onclick = function () { apptForm({ appt: a }); };
    $('#aPt').onclick = function () { patientDetail(a.patient_id); };
  }
  /* after "Done": choose the next follow-up 7 / 15 / 30 days / custom */
  function nextFollowup(a) {
    var doc = by(S.doctors, a.doctor_id), def = doc && doc.default_followup_days ? String(doc.default_followup_days) : '';
    var fields = [
      { k: 'when', l: 'Agla checkup kab? (1 din pehle WhatsApp jayega)', t: 'chips', opts: [['none', 'Nahi chahiye']].concat(FU_OPTS), def: def && ['7', '15', '30'].indexOf(def) > -1 ? def : 'none' },
      { k: 'date', l: 'Date chunein', t: 'date', req: true, def: addDays(today(), 7), show: function (v) { return v.when === 'custom'; } },
      { k: 'repeat', l: 'Har baar repeat karo (jab tak Stop na karo)', t: 'switch', def: false, show: function (v) { return v.when && v.when !== 'none' && v.when !== 'custom'; } },
      { k: 'note', l: 'Note', t: 'text', show: function (v) { return v.when && v.when !== 'none'; } }
    ];
    formDrawer('Checkup ho gaya ✓ Agla follow-up?', fields, null, function (v) {
      if (v.when === 'none') { render(); return; }
      var days = v.when === 'custom' ? null : parseInt(v.when, 10);
      return DB.ins('followups', { clinic_id: S.clinic.id, patient_id: a.patient_id, branch_id: a.branch_id, doctor_id: a.doctor_id, appointment_id: a.id,
        due_date: days ? addDays(today(), days) : v.date, every_days: days && v.repeat ? days : null, note: v.note || null })
        .then(function (f) { toast('Follow-up set: ' + fmtDate(f.due_date) + ' ✓'); render(); });
    });
  }

  /* =====================================================================
     FOLLOW-UPS
     ===================================================================== */
  function viewFollowups() {
    var f = S.sub.fu || 'due', t = today();
    var tabs = [['due', 'Overdue + aaj'], ['tomorrow', 'Kal'], ['week', 'Agle 7 din'], ['pending', 'Saare pending'], ['done', 'Done / band']];
    $('#view').innerHTML = '<div class="chips scroll" id="fTabs" style="margin-bottom:14px">' + tabs.map(function (x) { return '<button class="chip' + (x[0] === f ? ' on' : '') + '" data-f="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div><div id="fBody"><div class="loader"><div class="spin"></div></div></div>';
    $('#fTabs').onclick = function (e) { var b = e.target.closest('.chip'); if (b) { S.sub.fu = b.dataset.f; viewFollowups(); } };
    var q = bq({ eq: { clinic_id: S.clinic.id }, order: ['due_date', f !== 'done'], join: { patient: ['patients', 'patient_id'] }, limit: 500 });
    if (f === 'done') q.in = { status: ['done', 'skipped', 'stopped'] }; else q.eq.status = 'pending';
    if (f === 'due') q.lte = { due_date: t };
    if (f === 'tomorrow') q.eq.due_date = addDays(t, 1);
    if (f === 'week') { q.gte = { due_date: t }; q.lte = { due_date: addDays(t, 7) }; }
    return DB.sel('followups', q).then(function (F) {
      $('#fBody').innerHTML = '<div class="card"><div class="hd"><h3>' + F.length + ' follow-ups</h3><button class="btn sm" id="fExp">' + ic('download') + 'Excel</button></div><div class="rows">' + (F.length ? F.map(fuRow).join('') : '<div class="empty">Yahan koi follow-up nahi</div>') + '</div></div>' +
        '<p class="muted">WhatsApp reminder checkup se 1 din pehle ' + sendHourLabel() + ' baje apne aap jata hai. Repeat wale follow-up "Done" karte hi agli date par set ho jate hain.</p>';
      bindRows($('#fBody'), { fu: F });
      $('#fExp').onclick = function () { exportCsv('followups', F, ['due_date', 'patient', 'mobile', 'every_days', 'status', 'branch', 'note']); };
    });
  }
  function sendHourLabel() { var h = (S.clinic.settings || {}).send_hour || 10; return pad(h % 12 || 12) + ':00 ' + (h >= 12 ? 'PM' : 'AM'); }
  function fuDetail(f) {
    if (!f) return;
    var p = f.patient || {};
    openDrawer(p.name || 'Follow-up', '<dl class="kv"><dt>Checkup date</dt><dd>' + esc(niceDay(f.due_date) + ', ' + fmtDate(f.due_date)) + '</dd><dt>Repeat</dt><dd>' + esc(f.every_days ? 'Har ' + everyName(f.every_days) : 'Ek baar') + '</dd>' +
      '<dt>Patient</dt><dd>' + esc((p.name || '') + ' • ' + cleanMob(p.mobile)) + '</dd><dt>Branch</dt><dd>' + esc(bName(f.branch_id) || '—') + '</dd><dt>Doctor</dt><dd>' + esc(dName(f.doctor_id) || '—') + '</dd><dt>Status</dt><dd>' + esc(f.status) + '</dd>' + (f.note ? '<dt>Note</dt><dd>' + esc(f.note) + '</dd>' : '') + '</dl>' +
      '<div class="info mt">WhatsApp reminder: ' + esc(fmtDate(addDays(f.due_date, -1))) + ' ko ' + sendHourLabel() + '</div>' +
      (f.status === 'pending' ? '<div class="mt" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" id="fDone">' + ic('check') + 'Checkup ho gaya</button><button class="btn" id="fBook">Appointment book karo</button><button class="btn" id="fDate">Date badlo</button><button class="btn" id="fSkip">Skip</button><button class="btn red" id="fStop">Band karo (Stop)</button></div>' : '') +
      '<div class="mt">' + contact(p.mobile) + '</div>', '');
    function done(st) { DB.rpc('complete_followup', { p_id: f.id, p_status: st }).then(function (nid) { toast(st === 'stopped' ? 'Follow-up band ✓' : nid ? 'Ho gaya ✓ Agla follow-up set' : 'Ho gaya ✓'); closeDrawer(); render(); }).catch(function (e) { toast(errMsg(e), true); }); }
    if (f.status !== 'pending') return;
    $('#fDone').onclick = function () { done('done'); };
    $('#fSkip').onclick = function () { done('skipped'); };
    $('#fStop').onclick = function () { if (confirm('Is patient ke reminders band karein?')) done('stopped'); };
    $('#fBook').onclick = function () { apptForm({ patient: p, date: f.due_date, branch_id: f.branch_id }); };
    $('#fDate').onclick = function () { formDrawer('Follow-up date badlo', [{ k: 'due_date', l: 'Nayi date', t: 'date', req: true }], { due_date: f.due_date }, function (v) { return DB.upd('followups', f.id, v).then(function () { toast('Date badal di ✓'); render(); }); }); };
  }
  function followupForm(o) {
    o = o || {};
    var state = { patient: o.patient || null };
    var fields = [
      { k: 'branch_id', l: 'Branch', t: 'select', req: true, opts: S.branches.filter(function (b) { return b.active; }).map(function (b) { return [b.id, b.name]; }) },
      { k: 'doctor_id', l: 'Doctor', t: 'select', opts: S.doctors.filter(function (x) { return x.active; }).map(function (x) { return [x.id, x.name]; }) },
      { k: 'when', l: 'Checkup kitne din baad?', t: 'chips', req: true, opts: FU_OPTS },
      { k: 'date', l: 'Date', t: 'date', req: true, show: function (v) { return v.when === 'custom'; } },
      { k: 'repeat', l: 'Har baar repeat karo (har 7 / 15 din / mahine)', t: 'switch', show: function (v) { return v.when && v.when !== 'custom'; } },
      { k: 'time', l: 'Time (optional)', t: 'time' },
      { k: 'note', l: 'Note', t: 'text', ph: 'Jaise: Sugar check' }
    ];
    var vals = { branch_id: (state.patient && state.patient.branch_id) || (S.branch !== 'all' ? S.branch : (S.branches[0] || {}).id), doctor_id: (S.doctors[0] || {}).id, when: '15', date: addDays(today(), 7), repeat: true };
    function draw() {
      fields.forEach(function (f) { f._vals = vals; });
      openDrawer('Follow-up / checkup reminder', pickerHtml(state.patient) + fields.map(function (f) { return fieldHtml(f, vals[f.k]); }).join('') + '<div class="info" id="fuInfo"></div>',
        '<button class="btn" id="fCancel">Cancel</button><button class="btn pri" id="fSave">Save</button>');
      state.reopen = function (p) { vals = Object.assign(vals, readForm(fields)); state.patient = p; draw(); };
      bindPicker(state);
      bindForm(fields, function (v) {
        var d = v.when === 'custom' ? v.date : (v.when ? addDays(today(), parseInt(v.when, 10)) : '');
        $('#fuInfo').innerHTML = d ? 'Checkup: <b>' + esc(niceDay(d) + ', ' + fmtDate(d)) + '</b> • WhatsApp reminder ' + esc(fmtDate(addDays(d, -1))) + ' ko ' + sendHourLabel() + (v.repeat && v.when !== 'custom' ? ' • phir har ' + everyName(parseInt(v.when, 10)) : '') : 'Din chunein';
      });
      $('#fCancel').onclick = closeDrawer;
      $('#fSave').onclick = function () {
        var v = validate(fields); if (!state.patient) { $('#w_patient').classList.add('err'); toast('Patient chunein', true); return; } if (!v) return;
        var days = v.when === 'custom' ? null : parseInt(v.when, 10);
        DB.ins('followups', { clinic_id: S.clinic.id, patient_id: state.patient.id, branch_id: v.branch_id, doctor_id: v.doctor_id || null, due_date: days ? addDays(today(), days) : v.date,
          due_time: v.time || null, every_days: days && v.repeat ? days : null, note: v.note || null }).then(function (x) { closeDrawer(); toast('Follow-up set: ' + fmtDate(x.due_date) + ' ✓'); render(); }).catch(function (e) { toast(errMsg(e), true); });
      };
    }
    draw();
  }

  /* =====================================================================
     WHATSAPP MESSAGES
     ===================================================================== */
  function viewMessages() {
    var tab = S.sub.mtab || 'log', st = S.sub.mst || 'all';
    $('#view').innerHTML = '<div class="tabs"><a href="javascript:void 0" data-t="log"' + (tab === 'log' ? ' class="on"' : '') + '>Message log</a><a href="javascript:void 0" data-t="tpl"' + (tab === 'tpl' ? ' class="on"' : '') + '>Templates</a></div><div id="mBody"></div>';
    $$('.tabs a').forEach(function (a) { a.onclick = function () { S.sub.mtab = a.dataset.t; viewMessages(); }; });
    if (tab === 'tpl') return msgTemplates();
    $('#mBody').innerHTML = '<div class="chips scroll" id="mSt" style="margin-bottom:14px">' + [['all', 'Sab'], ['queued', 'Queue mein'], ['sent', 'Bhej diye'], ['failed', 'Fail'], ['cancelled', 'Cancelled']].map(function (x) { return '<button class="chip' + (st === x[0] ? ' on' : '') + '" data-s="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div><div id="mList"><div class="loader"><div class="spin"></div></div></div>';
    $('#mSt').onclick = function (e) { var b = e.target.closest('.chip'); if (b) { S.sub.mst = b.dataset.s; viewMessages(); } };
    var q = { eq: { clinic_id: S.clinic.id }, order: ['created_at', false], limit: 300 };
    if (st !== 'all') q.eq.status = st;
    return DB.sel('message_queue', q).then(function (M) {
      var cls = { queued: 'amber', sending: 'amber', sent: 'green', failed: 'red', cancelled: '' };
      $('#mList').innerHTML = '<div class="card"><div class="rows">' + (M.length ? M.map(function (m) {
        return '<div class="row" style="cursor:default"><div class="av" style="color:var(--wa);background:#eafaf0">' + ic('wa') + '</div><div class="mid"><div class="nm">' + esc(tplName(m.template_key)) + '</div><div class="meta">' + esc([m.to_name, cleanMob(m.to_mobile), fmtDate(m.created_at) + ' ' + fmtTime(m.created_at), m.error].filter(Boolean).join(' • ')) + '</div></div>' + pill(m.status, cls[m.status]) + '</div>';
      }).join('') : '<div class="empty">Koi message nahi</div>') + '</div></div><p class="muted">"Queue mein" wale messages WhatsApp connector (Getgabs / Sheet bridge) har minute utha kar bhejta hai.</p>';
    });
  }
  function msgTemplates() {
    $('#mBody').innerHTML = '<div class="loader"><div class="spin"></div></div>';
    return waCfg(true).catch(function () { return {}; }).then(function (cfg) {
      var list = waRemote(cfg);
      if (list.length) {
        var ro = !canEditWa();
        $('#mBody').innerHTML = '<div class="toolbar"><div class="info" style="flex:1;margin:0">Ye aapke <b>Getgabs</b> ke templates hain. Kisi ko bhi bhejne ke liye "Bhejo" dabao. Kaunsa template apne aap (confirm / reminder / follow-up) jaye — <a href="#/settings/whatsapp">Settings › WhatsApp</a>.</div><button class="btn pri" id="mSend">' + ic('wa') + 'Template bhejo</button></div>' + waGallery(list, ro);
        $('#mSend').onclick = function () { waSendDrawer({}); };
        waGalleryBind($('#mBody'), list, function () { msgTemplates(); });
        return;
      }
      msgTemplatesOld();
    });
  }
  function msgTemplatesOld() {
    $('#mBody').innerHTML = '<div class="info" style="margin-bottom:14px">Asli WhatsApp template Getgabs / Meta mein approve hota hai. Yahan har template ko ON / OFF karo aur batao ki Sheet bridge kis tab mein row daale.</div><div class="card"><div class="rows">' +
      S.templates.map(function (t) {
        return '<div class="row" data-tpl="' + t.id + '"><div class="mid"><div class="nm">' + esc(t.name) + ' <span class="muted" style="font-weight:500">' + esc(t.key) + '</span></div><div class="meta">' + esc((t.sheet_tab ? 'Sheet tab: ' + t.sheet_tab + ' • ' : '') + (t.body || '')) + '</div></div>' + pill(t.active ? 'ON' : 'OFF', t.active ? 'green' : '') + '</div>';
      }).join('') + '</div></div>';
    $$('[data-tpl]').forEach(function (el) {
      el.onclick = function () {
        var t = by(S.templates, el.dataset.tpl);
        formDrawer('Template: ' + t.name, [{ k: 'name', l: 'Naam', t: 'text', req: true }, { k: 'body', l: 'Message ka text (preview)', t: 'textarea', hint: 'Variables: {name} {date} {time} {branch} {map} {doctor} {clinic}' },
          { k: 'sheet_tab', l: 'Sheet bridge tab ka naam', t: 'text' }, { k: 'active', l: 'Ye message bhejna hai (ON)', t: 'switch' }], t, function (v) {
          return DB.upd('templates', t.id, v).then(reloadRefs).then(function () { toast('Template save ✓'); viewMessages(); });
        });
      };
    });
  }

  /* =====================================================================
     CHARTS (hand-made SVG, no library) - one axis, thin marks, hover tooltips
     ===================================================================== */
  var CH = { blue: '#257de0', orange: '#f47230', aqua: '#00b894', grid: '#e8eeec', ink: '#5d6f6b' };
  var SRC_COL = { facebook: '#257de0', google: '#f47230', call: '#00b894', walkin: '#f2a600', instagram: '#ee7fac', whatsapp: '#008a17', website: '#6a4ce2', referral: '#ec4647', other: '#8a948f' };
  function niceMax(v) { if (v <= 4) return 4; var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p; return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
  function tipHost(id) { return '<div class="chart" id="' + id + '"><div class="ctip"></div>'; }
  function bindTips(id, tips) {
    var host = $('#' + id); if (!host) return;
    var tip = $('.ctip', host);
    $$('[data-tip]', host).forEach(function (el) {
      el.addEventListener('mouseenter', show); el.addEventListener('click', show);
      el.addEventListener('mouseleave', function () { tip.style.opacity = 0; $$('.hl', host).forEach(function (x) { x.classList.remove('hl'); }); });
      function show() {
        var i = +el.dataset.tip, hr = host.getBoundingClientRect(), r = el.getBoundingClientRect();
        tip.innerHTML = tips[i]; tip.style.opacity = 1;
        var x = r.left - hr.left + r.width / 2, w = tip.offsetWidth;
        tip.style.left = Math.max(0, Math.min(hr.width - w, x - w / 2)) + 'px'; tip.style.top = Math.max(0, r.top - hr.top - tip.offsetHeight - 6) + 'px';
        $$('.hl', host).forEach(function (x) { x.classList.remove('hl'); }); $$('[data-i="' + i + '"]', host).forEach(function (x) { x.classList.add('hl'); });
      }
    });
  }
  function legend(items) { return '<div class="clegend">' + items.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + (s.value != null ? ' <b>' + s.value + '</b>' : '') + '</span>'; }).join('') + '</div>'; }
  /* line chart: labels[], series [{name,color,values[]}] */
  function lineChart(id, labels, series) {
    var W = 640, H = 210, L = 34, R = 10, T = 12, B = 26, n = labels.length;
    var mx = niceMax(Math.max.apply(null, [1].concat.apply([], series.map(function (s) { return s.values; }))));
    var x = function (i) { return L + (n < 2 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)); }, y = function (v) { return T + (H - T - B) * (1 - v / mx); };
    var g = '';
    for (var k = 0; k <= 4; k++) { var v = mx * k / 4, yy = y(v); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="' + CH.grid + '"/><text x="' + (L - 6) + '" y="' + (yy + 4) + '" text-anchor="end" class="ax">' + Math.round(v) + '</text>'; }
    var every = Math.ceil(n / 8);
    labels.forEach(function (lb, i) { if (i % every === 0 || i === n - 1) g += '<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle" class="ax">' + esc(lb) + '</text>'; });
    series.forEach(function (s) {
      g += '<path d="' + s.values.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join('') + '" fill="none" stroke="' + s.color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
      s.values.forEach(function (v, i) { g += '<circle class="pt" data-i="' + i + '" cx="' + x(i) + '" cy="' + y(v) + '" r="4" fill="' + s.color + '" stroke="#fff" stroke-width="2"/>'; });
    });
    var cw = (W - L - R) / Math.max(n - 1, 1), tips = [];
    labels.forEach(function (lb, i) {
      g += '<line class="xh" data-i="' + i + '" x1="' + x(i) + '" x2="' + x(i) + '" y1="' + T + '" y2="' + (H - B) + '"/><rect data-tip="' + i + '" x="' + (x(i) - cw / 2) + '" y="0" width="' + cw + '" height="' + H + '" fill="transparent"/>';
      tips.push('<b>' + esc(lb) + '</b>' + series.map(function (s) { return '<div><i style="background:' + s.color + '"></i>' + esc(s.name) + ': <b>' + s.values[i] + '</b></div>'; }).join(''));
    });
    setTimeout(function () { bindTips(id, tips); });
    return (series.length > 1 ? legend(series) : '') + tipHost(id) + '<svg viewBox="0 0 ' + W + ' ' + H + '" class="csvg">' + g + '</svg></div>';
  }
  /* bar chart: items [[label, value, tooltipExtra]] */
  function barChart(id, items, color, H, W) {
    W = W || 640; var L = 30, R = 6, T = 14; H = H || 190; var B = 26, n = items.length;
    var mx = niceMax(Math.max.apply(null, [1].concat(items.map(function (x) { return x[1]; })))), bw = (W - L - R) / n, g = '', tips = [];
    for (var k = 0; k <= 4; k++) { var yy = T + (H - T - B) * (1 - k / 4); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="' + CH.grid + '"/><text x="' + (L - 6) + '" y="' + (yy + 4) + '" text-anchor="end" class="ax">' + Math.round(mx * k / 4) + '</text>'; }
    var every = Math.ceil(n / 12);
    items.forEach(function (it, i) {
      var h = (H - T - B) * it[1] / mx, x0 = L + i * bw + 1, w = Math.max(2, bw - 2 - Math.max(0, bw - 34)), cx = L + i * bw + bw / 2, y0 = H - B - h;
      if (it[1] > 0) g += '<path class="bar" data-i="' + i + '" d="M' + (cx - w / 2) + ' ' + (H - B) + 'V' + (y0 + Math.min(4, h)) + 'q0 -' + Math.min(4, h) + ' ' + Math.min(4, w / 2) + ' -' + Math.min(4, h) + 'H' + (cx + w / 2 - Math.min(4, w / 2)) + 'q' + Math.min(4, w / 2) + ' 0 ' + Math.min(4, w / 2) + ' ' + Math.min(4, h) + 'V' + (H - B) + 'Z" fill="' + (it[3] || color || CH.blue) + '"/>';
      if (i % every === 0) g += '<text x="' + cx + '" y="' + (H - 7) + '" text-anchor="middle" class="ax">' + esc(it[0]) + '</text>';
      g += '<rect data-tip="' + i + '" x="' + (x0 - 1) + '" y="0" width="' + bw + '" height="' + H + '" fill="transparent"/>';
      tips.push('<b>' + esc(it[0]) + '</b><div>' + it[1] + ' ' + esc(it[2] || '') + '</div>');
    });
    setTimeout(function () { bindTips(id, tips); });
    return tipHost(id) + '<svg viewBox="0 0 ' + W + ' ' + H + '" class="csvg">' + g + '</svg></div>';
  }
  /* donut: items [{name, value, color}] */
  function donut(id, items, centerLabel) {
    var tot = items.reduce(function (a, b) { return a + b.value; }, 0), R0 = 70, r = 46, c = 80, a0 = -Math.PI / 2, g = '', tips = [];
    if (!tot) return '<div class="empty">Abhi data nahi</div>';
    items.forEach(function (s, i) {
      var a1 = a0 + 2 * Math.PI * s.value / tot, big = a1 - a0 > Math.PI ? 1 : 0;
      var p = function (rr, a) { return (c + rr * Math.cos(a)).toFixed(2) + ' ' + (c + rr * Math.sin(a)).toFixed(2); };
      var d = s.value === tot ? 'M' + p(R0, 0) + 'A' + R0 + ' ' + R0 + ' 0 1 1 ' + p(R0, Math.PI) + 'A' + R0 + ' ' + R0 + ' 0 1 1 ' + p(R0, 0) + 'M' + p(r, 0) + 'A' + r + ' ' + r + ' 0 1 0 ' + p(r, Math.PI) + 'A' + r + ' ' + r + ' 0 1 0 ' + p(r, 0) + 'Z'
        : 'M' + p(R0, a0) + 'A' + R0 + ' ' + R0 + ' 0 ' + big + ' 1 ' + p(R0, a1) + 'L' + p(r, a1) + 'A' + r + ' ' + r + ' 0 ' + big + ' 0 ' + p(r, a0) + 'Z';
      g += '<path class="seg" data-i="' + i + '" data-tip="' + i + '" d="' + d + '" fill="' + s.color + '" stroke="#fff" stroke-width="2" fill-rule="evenodd"/>';
      tips.push('<b>' + esc(s.name) + '</b><div>' + s.value + ' (' + Math.round(s.value * 100 / tot) + '%)</div>');
      a0 = a1;
    });
    g += '<text x="80" y="78" text-anchor="middle" class="dn-v">' + tot + '</text><text x="80" y="96" text-anchor="middle" class="ax">' + esc(centerLabel || 'Total') + '</text>';
    setTimeout(function () { bindTips(id, tips); });
    return '<div class="donut">' + tipHost(id) + '<svg viewBox="0 0 160 160" class="dsvg">' + g + '</svg></div><div class="dleg">' +
      items.map(function (s) { return '<div><i style="background:' + s.color + '"></i><span>' + esc(s.name) + '</span><b>' + s.value + '</b><em>' + Math.round(s.value * 100 / tot) + '%</em></div>'; }).join('') + '</div></div>';
  }
  function delta(cur, prev, invert) {
    if (prev == null) return '';
    if (!prev && !cur) return '<span class="dl">— pichhle period jaisa</span>';
    if (!prev) return '<span class="dl up">▲ naya</span>';
    var p = Math.round((cur - prev) * 100 / prev), good = invert ? p <= 0 : p >= 0;
    return '<span class="dl ' + (p === 0 ? '' : good ? 'up' : 'down') + '">' + (p > 0 ? '▲ ' : p < 0 ? '▼ ' : '') + Math.abs(p) + '% <span>vs pichhla</span></span>';
  }
  function kpi2(label, val, sub, color, dl, icon) {
    return '<div class="card kpi k2"><div class="l">' + (icon ? '<span class="ki" style="color:' + color + ';background:' + color + '1a">' + ic(icon) + '</span>' : '<span class="dot" style="background:' + (color || 'var(--brand)') + '"></span>') + esc(label) + '</div><div class="v">' + esc(val) + '</div><div class="s">' + (dl || '') + (sub ? ' <span class="muted">' + sub + '</span>' : '') + '</div></div>';
  }
  function dayKey(iso) { return ymd(new Date(iso)); }
  function daysList(from, to) { var o = [], d = from; while (d <= to) { o.push(d); d = addDays(d, 1); } return o; }
  function shortDay(s) { var d = parseYmd(s); return d.getDate() + ' ' + MON[d.getMonth()]; }
  function periodDays(from) { return Math.round((parseYmd(today()) - parseYmd(from)) / 864e5) + 1; }

  /* =====================================================================
     CALENDAR  (day / week / month, 30-min grid from branch hours)
     ===================================================================== */
  var DEF_HOURS = { 0: null, 1: ['10:00', '20:00'], 2: ['10:00', '20:00'], 3: ['10:00', '20:00'], 4: ['10:00', '20:00'], 5: ['10:00', '20:00'], 6: ['10:00', '20:00'] };
  var DOWF = ['Ravivar (Sun)', 'Somvar (Mon)', 'Mangal (Tue)', 'Budh (Wed)', 'Guru (Thu)', 'Shukra (Fri)', 'Shani (Sat)'];
  function bHours(b, d) { var h = (b && b.hours) || DEF_HOURS, x = h[String(parseYmd(d).getDay())]; return x && x.length === 2 ? [tmin(x[0]), tmin(x[1])] : null; }
  function bBreak(b) { return b && b.break_from && b.break_to ? [tmin(String(b.break_from).slice(0, 5)), tmin(String(b.break_to).slice(0, 5))] : null; }
  function setting(k, d) { var s = (S.clinic && S.clinic.settings) || {}; return s[k] != null && s[k] !== '' ? s[k] : d; }
  function bookingUrl() { return location.href.split('#')[0].split('?')[0].replace(/[^\/]*$/, '') + 'book.html?c=' + encodeURIComponent(S.clinic.booking_slug || '') + (DB.demo ? '&demo=1' : ''); }
  function minsOf(iso) { var d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); }
  function isMobile() { return window.innerWidth < 700; }
  var ROWH = 46;

  function viewCalendar() {
    var v = S.sub.cv || (isMobile() ? 'day' : 'week'), d = S.sub.cd || today(), doc = S.sub.cdoc || 'all';
    S.sub.cv = v; S.sub.cd = d;
    var label;
    if (v === 'day') label = niceDay(d) + ' <span class="muted" style="font-weight:500">' + fmtDate(d) + '</span>';
    else if (v === 'week') { var ws = weekStart(d); label = shortDay(ws) + ' – ' + shortDay(addDays(ws, 6)) + ' <span class="muted" style="font-weight:500">' + parseYmd(ws).getFullYear() + '</span>'; }
    else { var md = parseYmd(d); label = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][md.getMonth()] + ' ' + md.getFullYear(); }
    $('#view').innerHTML = '<div class="toolbar caltool"><div class="daynav"><button class="iconbtn" id="cPrev" title="Pichhla">' + ic('left') + '</button><button class="btn sm" id="cToday">Aaj</button><button class="iconbtn" id="cNext" title="Agla">' + ic('right') + '</button></div>' +
      '<b class="big callabel">' + label + '</b><div class="grow"></div>' +
      '<div class="seg" id="cView">' + [['day', 'Din'], ['week', 'Hafta'], ['month', 'Mahina']].map(function (x) { return '<button data-v="' + x[0] + '"' + (x[0] === v ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>' +
      '<select class="inp" id="cDoc" style="width:auto"><option value="all">Saare doctors</option>' + S.doctors.filter(function (x) { return x.active; }).map(function (x) { return '<option value="' + x.id + '"' + (doc === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>' +
      '<input type="date" class="inp" id="cDate" value="' + d + '" style="width:auto">' +
      '<button class="btn sm" id="cBlock">' + ic('lock') + 'Time block</button><button class="btn sm" id="cLink">' + ic('link') + 'Booking link</button></div>' +
      '<div class="calleg">' + [['booked', 'Booked'], ['arrived', 'Aa gaye'], ['done', 'Done'], ['no_show', 'No-show']].map(function (s) { return '<span><i class="ev st-' + s[0] + '"></i>' + s[1] + '</span>'; }).join('') + '<span><i class="ev online"></i>Online booking</span><span><i class="sw-off"></i>Band / break</span><span><i class="sw-blk"></i>Blocked</span></div>' +
      '<div id="cBody"><div class="loader"><div class="spin"></div></div></div>';
    var step = v === 'day' ? 1 : v === 'week' ? 7 : 0;
    $('#cPrev').onclick = function () { S.sub.cd = step ? addDays(d, -step) : monthShift(d, -1); viewCalendar(); };
    $('#cNext').onclick = function () { S.sub.cd = step ? addDays(d, step) : monthShift(d, 1); viewCalendar(); };
    $('#cToday').onclick = function () { S.sub.cd = today(); viewCalendar(); };
    $('#cDate').onchange = function (e) { if (e.target.value) { S.sub.cd = e.target.value; viewCalendar(); } };
    $('#cView').onclick = function (e) { var b = e.target.closest('button'); if (b) { S.sub.cv = b.dataset.v; viewCalendar(); } };
    $('#cDoc').onchange = function (e) { S.sub.cdoc = e.target.value; viewCalendar(); };
    $('#cBlock').onclick = function () { blockForm({ date: d }); };
    $('#cLink').onclick = shareBooking;
    var from, to;
    if (v === 'day') { from = d; to = d; } else if (v === 'week') { from = weekStart(d); to = addDays(from, 6); } else { var m0 = parseYmd(d); m0.setDate(1); from = weekStart(ymd(m0)); to = addDays(from, 41); }
    var q = bq({ eq: { clinic_id: S.clinic.id }, gte: { starts_at: dayStart(from) }, lt: { starts_at: dayStart(addDays(to, 1)) }, order: ['starts_at'], join: { patient: ['patients', 'patient_id'] }, limit: 2000 });
    if (doc !== 'all') q.eq.doctor_id = doc;
    return Promise.all([DB.sel('appointments', q), DB.sel('blocks', { eq: { clinic_id: S.clinic.id }, lt: { starts_at: dayStart(addDays(to, 1)) }, gte: { ends_at: dayStart(from) } }).catch(function () { S.noBlocks = true; return []; })]).then(function (r) {
      var A = r[0].filter(function (a) { return a.status !== 'cancelled'; }), BL = r[1].filter(function (b) { return S.branch === 'all' || !b.branch_id || b.branch_id === S.branch; });
      if (v === 'month') return calMonth(from, d, A, BL);
      var cols = [];
      var brs = S.branches.filter(function (b) { return b.active; }), selB = S.branch !== 'all' ? by(S.branches, S.branch) : null;
      if (v === 'day') {
        if (!selB && brs.length > 1) cols = brs.map(function (b) { return { date: d, branch: b, title: b.name, sub: '' }; });
        else {
          var b = selB || brs[0], docs = S.doctors.filter(function (x) { return x.active && (!x.branch_id || !b || x.branch_id === b.id) && (doc === 'all' || x.id === doc); });
          cols = docs.length ? docs.map(function (x) { return { date: d, branch: b, doctor: x, title: x.name, sub: x.speciality || '' }; }) : [{ date: d, branch: b, title: b ? b.name : 'Calendar', sub: '' }];
        }
      } else {
        for (var i = 0; i < 7; i++) { var dd = addDays(from, i); cols.push({ date: dd, branch: selB, title: DOW[parseYmd(dd).getDay()], sub: parseYmd(dd).getDate() + ' ' + MON[parseYmd(dd).getMonth()], day: true }); }
      }
      calGrid(cols, A, BL, v);
    });
  }
  function weekStart(d) { var x = parseYmd(d), k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); return ymd(x); }
  function monthShift(d, n) { var x = parseYmd(d); x.setDate(1); x.setMonth(x.getMonth() + n); return ymd(x); }
  /* hours of a column: a branch, or (no branch) the widest of all active branches */
  function colHours(c) {
    if (c.branch) return { open: bHours(c.branch, c.date), brk: bBreak(c.branch) };
    var o = null; S.branches.filter(function (b) { return b.active; }).forEach(function (b) { var h = bHours(b, c.date); if (h) o = o ? [Math.min(o[0], h[0]), Math.max(o[1], h[1])] : h; });
    return { open: o, brk: null };
  }
  function colAppts(c, A) {
    return A.filter(function (a) {
      if (dayKey(a.starts_at) !== c.date) return false;
      if (c.day) return true;
      if (c.doctor) return a.doctor_id === c.doctor.id || (!a.doctor_id && c.first);
      if (c.branch) return a.branch_id === c.branch.id;
      return true;
    });
  }
  function colBlocks(c, BL) {
    var s = parseYmd(c.date).getTime(), e = s + 864e5;
    return BL.filter(function (b) {
      return new Date(b.starts_at).getTime() < e && new Date(b.ends_at).getTime() > s && (!c.branch || !b.branch_id || b.branch_id === c.branch.id) && (!c.doctor || !b.doctor_id || b.doctor_id === c.doctor.id);
    });
  }
  function calGrid(cols, A, BL, v) {
    var st = slotMin(), ppm = ROWH / st, lo = 24 * 60, hi = 0;
    if (cols[0] && cols[0].doctor) cols[0].first = true;
    cols.forEach(function (c) { c.h = colHours(c); if (c.h.open) { lo = Math.min(lo, c.h.open[0]); hi = Math.max(hi, c.h.open[1]); } c.A = colAppts(c, A); c.B = colBlocks(c, BL); c.A.forEach(function (a) { var m = minsOf(a.starts_at); lo = Math.min(lo, m); hi = Math.max(hi, m + (a.duration_min || st)); }); });
    if (hi <= lo) { lo = 9 * 60; hi = 21 * 60; }
    lo = Math.floor(lo / 60) * 60; hi = Math.ceil(hi / 60) * 60;
    var rows = []; for (var m = lo; m < hi; m += st) rows.push(m);
    var H = rows.length * ROWH, t = today(), nowM = new Date().getHours() * 60 + new Date().getMinutes();
    var gut = '<div class="cg-gut" style="height:' + H + 'px">' + rows.map(function (m) { return m % 60 === 0 ? '<span style="top:' + ((m - lo) * ppm) + 'px">' + hm12(mhm(m)).replace(':00 ', ' ') + '</span>' : ''; }).join('') + '</div>';
    var tot = 0;
    var body = cols.map(function (c, ci) {
      var cells = rows.map(function (m) {
        var cls = 'cs' + (m % 60 === 0 ? ' hr' : ''), o = c.h.open;
        if (!o || m < o[0] || m + st > o[1]) cls += ' off'; else if (c.h.brk && m < c.h.brk[1] && m + st > c.h.brk[0]) cls += ' brk';
        if (c.date < t || (c.date === t && m + st <= nowM)) cls += ' past';
        return '<div class="' + cls + '" data-c="' + ci + '" data-t="' + mhm(m) + '" style="height:' + ROWH + 'px"><em>+ ' + hm12(mhm(m)) + '</em></div>';
      }).join('');
      var blocks = c.B.map(function (b) {
        var s = dayKey(b.starts_at) === c.date ? minsOf(b.starts_at) : lo, e = dayKey(b.ends_at) === c.date ? minsOf(b.ends_at) : hi;
        s = Math.max(s, lo); e = Math.min(e, hi); if (e <= s) return '';
        return '<div class="blk" data-blk="' + b.id + '" style="top:' + ((s - lo) * ppm) + 'px;height:' + ((e - s) * ppm) + 'px">' + ic('lock') + esc(b.title || 'Blocked') + '</div>';
      }).join('');
      // overlap clusters: side-by-side only where appointments really overlap
      var ev = c.A.map(function (a) { var s = minsOf(a.starts_at); return { a: a, s: s, e: s + (a.duration_min || st) }; }).sort(function (x, y) { return x.s - y.s; });
      var cl = [], lanes = [], cEnd = -1;
      function flush() { cl.forEach(function (x) { x.nl = lanes.length; }); cl = []; lanes = []; }
      ev.forEach(function (x) { if (x.s >= cEnd) { flush(); cEnd = -1; } var ln = 0; while (lanes[ln] > x.s) ln++; lanes[ln] = x.e; x.ln = ln; cl.push(x); cEnd = Math.max(cEnd, x.e); });
      flush(); tot += c.A.length;
      var evs = ev.map(function (x) {
        var a = x.a, p = a.patient || {}, h = Math.max(ROWH * 0.62, (x.e - x.s) * ppm - 3), w = 100 / Math.max(1, x.nl);
        return '<div class="ev st-' + a.status + (a.source === 'online' ? ' online' : '') + '" draggable="' + (a.status === 'booked' ? 'true' : 'false') + '" data-ev="' + a.id + '" style="top:' + ((x.s - lo) * ppm + 1) + 'px;height:' + h + 'px;left:calc(' + (x.ln * w) + '% + 2px);width:calc(' + w + '% - 4px)">' +
          '<b>' + esc(p.name || 'Patient') + '</b><span>' + fmtTime(a.starts_at) + (a.reason ? ' • ' + esc(a.reason) : '') + (v !== 'day' && a.doctor_id ? ' • ' + esc(dName(a.doctor_id)) : '') + '</span>' + (a.source === 'online' ? '<i class="onl">Online</i>' : '') + '</div>';
      }).join('');
      var nowL = c.date === t && nowM >= lo && nowM <= hi ? '<div class="nowl" style="top:' + ((nowM - lo) * ppm) + 'px"></div>' : '';
      var closed = !c.h.open ? '<div class="closedtag">Band</div>' : '';
      return '<div class="cg-col' + (c.date === t && v === 'week' ? ' today' : '') + '" data-c="' + ci + '" style="height:' + H + 'px">' + cells + blocks + evs + nowL + closed + '</div>';
    }).join('');
    var head = cols.map(function (c) {
      var n = c.A.length, cap = c.h.open ? Math.floor((c.h.open[1] - c.h.open[0]) / st) : 0;
      return '<div class="cg-h' + (c.date === t && v === 'week' ? ' today' : '') + '"' + (c.day ? ' data-day="' + c.date + '"' : '') + '><b>' + esc(c.title) + '</b><small>' + esc(c.sub) + (c.sub ? ' • ' : '') + (c.h.open ? n + ' appt' + (cap ? ' / ' + cap + ' slot' : '') : 'Band') + '</small>' + (cap ? '<div class="load"><i style="width:' + Math.min(100, Math.round(n * 100 / cap)) + '%"></i></div>' : '') + '</div>';
    }).join('');
    var tpl = '60px repeat(' + cols.length + ',minmax(' + (v === 'week' ? 120 : 170) + 'px,1fr))';
    $('#cBody').innerHTML = (S.noBlocks ? '<div class="warn" style="margin-bottom:12px">Calendar ka database update baaki hai — Supabase mein <b>7_calendar.sql</b> run karein (Time block aur online booking ke liye).</div>' : '') +
      '<div class="card calcard"><div class="calscroll" id="calScroll"><div class="cg" style="grid-template-columns:' + tpl + '"><div class="cg-h cg-corner">' + (st) + ' min</div>' + head + gut + body + '</div></div></div>' +
      '<p class="muted">Khaali box par click karo = appointment book. ' + (isMobile() ? '' : 'Appointment ko drag karke dusre time par le jao = reschedule. ') + 'Slot ' + st + ' min ka hai — Settings › Calendar & booking mein badlo.</p>';
    var sc = $('#calScroll'), focusM = cols.some(function (c) { return c.date === t; }) ? nowM - 60 : (cols[0].h.open ? cols[0].h.open[0] : lo);
    sc.scrollTop = Math.max(0, (focusM - lo) * ppm - 10);
    // interactions
    $$('#cBody .cs').forEach(function (el) {
      el.onclick = function () {
        if (el.classList.contains('off') && !confirm('Is time clinic band hai. Phir bhi appointment book karein?')) return;
        var c = cols[+el.dataset.c];
        apptForm({ date: c.date, time: el.dataset.t, branch_id: c.branch ? c.branch.id : undefined, doctor_id: c.doctor ? c.doctor.id : undefined });
      };
    });
    $$('#cBody [data-ev]').forEach(function (el) {
      el.onclick = function (e) { e.stopPropagation(); apptDetail(A.filter(function (a) { return a.id === el.dataset.ev; })[0]); };
      el.ondragstart = function (e) { e.dataTransfer.setData('text/plain', el.dataset.ev); el.classList.add('drag'); };
      el.ondragend = function () { el.classList.remove('drag'); };
    });
    $$('#cBody [data-blk]').forEach(function (el) { el.onclick = function (e) { e.stopPropagation(); blockDetail(BL.filter(function (b) { return b.id === el.dataset.blk; })[0]); }; });
    $$('#cBody [data-day]').forEach(function (el) { el.style.cursor = 'pointer'; el.onclick = function () { S.sub.cd = el.dataset.day; S.sub.cv = 'day'; viewCalendar(); }; });
    $$('#cBody .cs').forEach(function (el) {
      el.ondragover = function (e) { e.preventDefault(); el.classList.add('over'); };
      el.ondragleave = function () { el.classList.remove('over'); };
      el.ondrop = function (e) {
        e.preventDefault(); el.classList.remove('over');
        var a = A.filter(function (x) { return x.id === e.dataTransfer.getData('text/plain'); })[0]; if (!a) return;
        var c = cols[+el.dataset.c], patch = { starts_at: new Date(c.date + 'T' + el.dataset.t + ':00').toISOString() };
        if (c.doctor) patch.doctor_id = c.doctor.id; if (c.branch) patch.branch_id = c.branch.id;
        if (!confirm((a.patient || {}).name + ' ka appointment ' + niceDay(c.date) + ' ' + hm12(el.dataset.t) + ' par shift karein?')) return;
        DB.upd('appointments', a.id, patch).then(function () { toast('Appointment shift ho gaya ✓'); viewCalendar(); }).catch(function (er) { toast(errMsg(er), true); });
      };
    });
  }
  function calMonth(from, d, A, BL) {
    var mo = parseYmd(d).getMonth(), t = today(), selB = S.branch !== 'all' ? by(S.branches, S.branch) : null, html = '';
    for (var i = 0; i < 42; i++) {
      var dd = addDays(from, i), dt = parseYmd(dd), list = A.filter(function (a) { return dayKey(a.starts_at) === dd; });
      var open = selB ? bHours(selB, dd) : S.branches.some(function (b) { return b.active && bHours(b, dd); });
      var bl = BL.filter(function (b) { return dayKey(b.starts_at) <= dd && dayKey(b.ends_at) >= dd; });
      html += '<div class="md' + (dt.getMonth() !== mo ? ' out' : '') + (dd === t ? ' today' : '') + (!open ? ' closed' : '') + '" data-day="' + dd + '"><div class="mdh"><b>' + dt.getDate() + '</b>' + (list.length ? '<span class="cnt">' + list.length + '</span>' : '') + '</div>' +
        bl.slice(0, 1).map(function (b) { return '<div class="mblk">' + ic('lock') + esc(b.title) + '</div>'; }).join('') +
        list.slice(0, 3).map(function (a) { return '<div class="mev st-' + a.status + '">' + fmtTime(a.starts_at).replace(' ', '').toLowerCase() + ' ' + esc((a.patient || {}).name || '') + '</div>'; }).join('') + (list.length > 3 ? '<div class="more">+' + (list.length - 3) + ' aur</div>' : '') + (!open && dt.getMonth() === mo ? '<div class="more">Band</div>' : '') + '</div>';
    }
    $('#cBody').innerHTML = '<div class="card calcard"><div class="mgrid">' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (x) { return '<div class="mwd">' + x + '</div>'; }).join('') + html + '</div></div><p class="muted">Kisi bhi din par click karo = us din ka pura schedule.</p>';
    $$('#cBody [data-day]').forEach(function (el) { el.onclick = function () { S.sub.cd = el.dataset.day; S.sub.cv = 'day'; viewCalendar(); }; });
  }
  function blockForm(o) {
    var fields = [
      { k: 'title', l: 'Kis liye?', t: 'chips', req: true, opts: [['Lunch', 'Lunch'], ['Chhutti', 'Chhutti / Holiday'], ['Doctor leave', 'Doctor leave'], ['Meeting', 'Meeting'], ['Camp', 'Health camp']], def: 'Chhutti' },
      { k: 'branch_id', l: 'Branch', t: 'select', ph: 'Saari branches', opts: S.branches.filter(function (b) { return b.active; }).map(function (b) { return [b.id, b.name]; }), def: S.branch !== 'all' ? S.branch : '' },
      { k: 'doctor_id', l: 'Doctor', t: 'select', ph: 'Saare doctors', opts: S.doctors.filter(function (x) { return x.active; }).map(function (x) { return [x.id, x.name]; }) },
      { k: 'date', l: 'Date (se)', t: 'date', req: true, def: o.date || today() },
      { k: 'date2', l: 'Date (tak)', t: 'date', req: true, def: o.date || today(), hint: 'Ek din ke liye dono same rakho' },
      { k: 'full', l: 'Pura din band', t: 'switch', def: true },
      { k: 'from', l: 'Kab se', t: 'time', req: true, show: function (v) { return !v.full; } },
      { k: 'to', l: 'Kab tak', t: 'time', req: true, show: function (v) { return !v.full; } }
    ];
    formDrawer('Time block karo (is time online booking nahi hogi)', fields, null, function (v) {
      if (v.date2 < v.date) throw new Error('"Date (tak)" pehle wali date se chhoti nahi ho sakti');
      var s = new Date(v.date + 'T' + (v.full ? '00:00' : v.from) + ':00'), e = new Date(v.date2 + 'T' + (v.full ? '23:59' : v.to) + ':00');
      if (e <= s) throw new Error('"Kab tak" ka time "Kab se" ke baad hona chahiye');
      return DB.ins('blocks', { clinic_id: S.clinic.id, branch_id: v.branch_id || null, doctor_id: v.doctor_id || null, starts_at: s.toISOString(), ends_at: e.toISOString(), title: v.title })
        .then(function () { toast('Time block ho gaya ✓'); if (S.route === 'calendar') viewCalendar(); });
    });
  }
  function blockDetail(b) {
    if (!b) return;
    openDrawer(b.title || 'Blocked', '<dl class="kv"><dt>Se</dt><dd>' + esc(fmtDate(b.starts_at) + ' ' + fmtTime(b.starts_at)) + '</dd><dt>Tak</dt><dd>' + esc(fmtDate(b.ends_at) + ' ' + fmtTime(b.ends_at)) + '</dd><dt>Branch</dt><dd>' + esc(b.branch_id ? bName(b.branch_id) : 'Saari branches') + '</dd><dt>Doctor</dt><dd>' + esc(b.doctor_id ? dName(b.doctor_id) : 'Saare doctors') + '</dd></dl>' +
      '<div class="info mt">Is time mein online booking band rahegi. Staff phir bhi manually book kar sakta hai.</div>', '<button class="btn red" id="bDel">Block hatao</button><button class="btn" id="bClose">Close</button>');
    $('#bClose').onclick = closeDrawer;
    $('#bDel').onclick = function () { DB.del('blocks', b.id).then(function () { closeDrawer(); toast('Block hata diya ✓'); viewCalendar(); }).catch(function (e) { toast(errMsg(e), true); }); };
  }
  function shareBooking() {
    var url = bookingUrl(), on = S.clinic.booking_enabled !== false;
    var msg = 'Namaste! ' + S.clinic.name + ' mein appointment online book karein (khali slot dekh kar): ' + url;
    openDrawer('Online booking link', (on ? '' : '<div class="warn" style="margin-bottom:12px">Online booking abhi <b>band</b> hai. Settings › Calendar & booking se chalu karein.</div>') +
      '<p class="muted" style="margin-top:0">Ye link patients ko WhatsApp, Instagram bio, Google profile ya Facebook ad mein do. Patient apne phone se khali slot dekh kar khud appointment book karega — seedha aapke Calendar mein aayega aur confirm WhatsApp apne aap jayega.</p>' +
      codeBox(url) + '<div class="mt" style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn pri" target="_blank" rel="noopener" href="' + esc(url) + '">Kholke dekho</a><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(msg) + '">' + ic('wa') + 'WhatsApp par share</a><a class="btn" href="#/settings/calendar">Settings</a></div>', '');
    bindCopy();
  }

  /* settings tab: Calendar & booking */
  function setCalendar() {
    var c = S.clinic, st = c.settings || {}, on = c.booking_enabled !== false;
    var tOpts = []; for (var m = 6 * 60; m <= 23 * 60 + 30; m += 30) tOpts.push(mhm(m));
    function tsel(cls, val) { return '<select class="inp tsel ' + cls + '">' + tOpts.map(function (x) { return '<option value="' + x + '"' + (x === val ? ' selected' : '') + '>' + hm12(x) + '</option>'; }).join('') + '</select>'; }
    function chipsRow(k, opts, cur) { return '<div class="chips" data-k="' + k + '">' + opts.map(function (o) { return '<button type="button" class="chip' + (String(o[0]) === String(cur) ? ' on' : '') + '" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
    var brCards = S.branches.filter(function (b) { return b.active; }).map(function (b) {
      var h = b.hours || DEF_HOURS, bk = bBreak(b);
      return '<div class="card mt hrs" data-b="' + b.id + '"><div class="hd"><h3>' + esc(b.name) + ' — timings</h3><button class="btn sm" data-copyall>Somvar wala time sab din lagao</button></div><div class="bd">' +
        [1, 2, 3, 4, 5, 6, 0].map(function (dw) {
          var x = h[String(dw)];
          return '<div class="hrow" data-d="' + dw + '"><span class="dn">' + DOWF[dw] + '</span><label class="sw"><input type="checkbox" class="hon"' + (x ? ' checked' : '') + '><span></span></label><span class="hst">' + (x ? 'Khula' : 'Band') + '</span>' +
            '<span class="htimes' + (x ? '' : ' hide') + '">' + tsel('ho', x ? x[0] : '10:00') + '<span class="muted">se</span>' + tsel('hc', x ? x[1] : '20:00') + '</span></div>';
        }).join('') +
        '<div class="hrow brkrow"><span class="dn">Lunch / break</span><label class="sw"><input type="checkbox" class="bon"' + (bk ? ' checked' : '') + '><span></span></label><span class="hst">' + (bk ? 'Hai' : 'Nahi') + '</span><span class="htimes' + (bk ? '' : ' hide') + '">' + tsel('bo', bk ? mhm(bk[0]) : '13:30') + '<span class="muted">se</span>' + tsel('bc', bk ? mhm(bk[1]) : '14:30') + '</span></div>' +
        '<button class="btn pri mt" data-save>Timings save karo</button></div></div>';
    }).join('');
    $('#sBody').innerHTML = '<div class="grid g2"><div class="card"><div class="hd"><h3>Online booking (patient ke phone se)</h3></div><div class="bd">' +
      '<div class="setrow"><div class="tx">Online booking chalu<small>Patient link kholke khud khali slot book karega</small></div><label class="sw"><input type="checkbox" id="bkOn"' + (on ? ' checked' : '') + '><span></span></label></div>' +
      '<label class="lbl">Aapka booking link</label>' + (c.booking_slug ? codeBox(bookingUrl()) : '<div class="warn">Pehle Supabase mein 7_calendar.sql run karein — tab link banega.</div>') +
      '<div class="mt" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="bkShare">' + ic('wa') + 'Share karo</button>' + (c.booking_slug ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(bookingUrl()) + '">Kholke dekho</a>' : '') + '</div>' +
      '<div class="info mt">Tip: Ye link Instagram bio, Google Business profile aur Facebook ad ke "Book now" button mein lagao. Har booking Leads CRM mein bhi "Online booking" source se dikhegi.</div></div></div>' +
      '<div class="card"><div class="hd"><h3>Slot settings</h3></div><div class="bd" id="slotSet">' +
      '<label class="lbl">Ek appointment ka slot</label>' + chipsRow('slot_minutes', [[15, '15 min'], [20, '20 min'], [30, '30 min'], [45, '45 min'], [60, '1 ghanta']], setting('slot_minutes', 30)) +
      '<label class="lbl mt">Ek slot mein kitne patient (har branch)</label>' + chipsRow('slot_capacity', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']], setting('slot_capacity', 1)) +
      '<label class="lbl mt">Kitne din aage tak booking</label>' + chipsRow('book_days', [[3, '3 din'], [7, '7 din'], [14, '14 din'], [30, '30 din'], [60, '60 din']], setting('book_days', 14)) +
      '<label class="lbl mt">Kam se kam kitna pehle book ho</label>' + chipsRow('book_lead_minutes', [[0, 'Turant'], [30, '30 min'], [60, '1 ghanta'], [120, '2 ghante'], [240, '4 ghante'], [1440, '1 din']], setting('book_lead_minutes', 60)) +
      '<button class="btn pri mt" id="slotSave">Save</button></div></div></div>' + brCards +
      '<p class="muted">Calendar aur online booking dono inhi timings se chalte hain. Band din aur lunch time mein patient booking nahi kar payega. Kisi din ki chhutti ke liye Calendar › "Time block" use karein.</p>';
    bindCopy();
    $('#bkShare').onclick = shareBooking;
    $('#bkOn').onchange = function (e) {
      var val = e.target.checked;
      DB.upd('clinics', c.id, { booking_enabled: val }).then(function () { S.clinic.booking_enabled = val; toast(val ? 'Online booking chalu ✓' : 'Online booking band'); }).catch(function (er) { e.target.checked = !val; toast(errMsg(er), true); });
    };
    $$('#slotSet .chips').forEach(function (g) { g.onclick = function (e) { var b = e.target.closest('.chip'); if (!b) return; $$('.chip', g).forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
    $('#slotSave').onclick = function () {
      var s = Object.assign({}, S.clinic.settings || {});
      $$('#slotSet .chips').forEach(function (g) { var on = $('.chip.on', g); if (on) s[g.dataset.k] = parseInt(on.dataset.v, 10); });
      DB.upd('clinics', c.id, { settings: s }).then(function () { S.clinic.settings = s; toast('Slot settings save ✓'); }).catch(function (er) { toast(errMsg(er), true); });
    };
    $$('#sBody .hrs').forEach(function (card) {
      $$('.hon, .bon', card).forEach(function (cb) { cb.onchange = function () { var r = cb.closest('.hrow'); $('.htimes', r).classList.toggle('hide', !cb.checked); $('.hst', r).textContent = cb.checked ? (cb.classList.contains('bon') ? 'Hai' : 'Khula') : (cb.classList.contains('bon') ? 'Nahi' : 'Band'); }; });
      $('[data-copyall]', card).onclick = function () {
        var m = $('.hrow[data-d="1"]', card), on = $('.hon', m).checked, o = $('.ho', m).value, cl = $('.hc', m).value;
        $$('.hrow[data-d]', card).forEach(function (r) { if (r.dataset.d === '0') return; $('.hon', r).checked = on; $('.ho', r).value = o; $('.hc', r).value = cl; $('.hon', r).onchange(); });
        toast('Somvar–Shanivar same time ✓ (Save dabana na bhoolein)');
      };
      $('[data-save]', card).onclick = function () {
        var hrs = {}, bad = '';
        $$('.hrow[data-d]', card).forEach(function (r) { var on = $('.hon', r).checked, o = $('.ho', r).value, cl = $('.hc', r).value; if (on && tmin(cl) <= tmin(o)) bad = DOWF[r.dataset.d]; hrs[r.dataset.d] = on ? [o, cl] : null; });
        if (bad) { toast(bad + ': band hone ka time khulne ke baad hona chahiye', true); return; }
        var br = $('.brkrow', card), bon = $('.bon', br).checked, patch = { hours: hrs, break_from: bon ? $('.bo', br).value : null, break_to: bon ? $('.bc', br).value : null };
        if (bon && tmin(patch.break_to) <= tmin(patch.break_from)) { toast('Break ka "tak" time "se" ke baad hona chahiye', true); return; }
        DB.upd('branches', card.dataset.b, patch).then(reloadRefs).then(function () { toast('Timings save ✓'); }).catch(function (er) { toast(errMsg(er), true); });
      };
    });
  }

  /* =====================================================================
     SETTINGS
     ===================================================================== */
  function viewSettings() {
    var tab = S.routeArg || 'clinic';
    var tabs = [['clinic', 'Clinic & reminders'], ['calendar', 'Calendar & booking'], ['branches', 'Branches'], ['doctors', 'Doctors'], ['staff', 'Staff'], ['numbers', 'Tracked numbers'], ['whatsapp', 'WhatsApp connector'], ['export', 'Export']];
    $('#view').innerHTML = '<div class="tabs">' + tabs.map(function (x) { return '<a href="#/settings/' + x[0] + '"' + (x[0] === tab ? ' class="on"' : '') + '>' + x[1] + '</a>'; }).join('') + '</div><div id="sBody"></div>';
    return ({ clinic: setClinic, calendar: setCalendar, branches: setBranches, doctors: setDoctors, staff: setStaff, numbers: setNumbers, whatsapp: setWhatsapp, export: setExport }[tab] || setClinic)();
  }
  function setClinic() {
    var c = S.clinic, st = c.settings || {};
    var toggles = [['appt_confirm', 'Appointment book hote hi confirm message'], ['remind_day_before', 'Appointment se 1 din pehle reminder'], ['remind_2hr', 'Appointment se 2 ghante pehle reminder'], ['followup_reminder', 'Follow-up se 1 din pehle reminder'], ['lead_welcome', 'Nayi lead ko turant welcome message']];
    $('#sBody').innerHTML = '<div class="grid g2"><div class="card"><div class="hd"><h3>Clinic</h3></div><div class="bd" id="cForm">' +
      fieldHtml({ k: 'name', l: 'Clinic ka naam', t: 'text', req: true }, c.name) + fieldHtml({ k: 'phone', l: 'Phone', t: 'tel' }, c.phone) + fieldHtml({ k: 'city', l: 'City', t: 'text' }, c.city) +
      '<button class="btn pri" id="cSave">Save</button></div></div>' +
      '<div class="card"><div class="hd"><h3>WhatsApp reminders</h3></div><div class="bd">' + toggles.map(function (t) { return '<div class="setrow"><div class="tx">' + t[1] + '</div><label class="sw"><input type="checkbox" data-st="' + t[0] + '"' + (st[t[0]] !== false ? ' checked' : '') + '><span></span></label></div>'; }).join('') +
      '<div class="setrow"><div class="tx">"1 din pehle" wale message kitne baje jayein<small>Appointment aur follow-up dono ke liye</small></div><select class="inp" id="sHour" style="width:auto">' + [8, 9, 10, 11, 12, 16, 18].map(function (h) { return '<option value="' + h + '"' + ((st.send_hour || 10) === h ? ' selected' : '') + '>' + pad(h % 12 || 12) + ':00 ' + (h >= 12 ? 'PM' : 'AM') + '</option>'; }).join('') + '</select></div></div></div></div>' +
      '<div class="card mt"><div class="bd"><dl class="kv"><dt>Plan</dt><dd>' + esc(c.plan) + '</dd><dt>Licence</dt><dd>' + esc(c.licence_until ? 'Valid till ' + fmtDate(c.licence_until) : 'Active') + '</dd></dl></div></div>';
    var f = [{ k: 'name', t: 'text', req: true }, { k: 'phone', t: 'tel' }, { k: 'city', t: 'text' }];
    bindForm(f);
    $('#cSave').onclick = function () { var v = validate(f); if (!v) return; DB.upd('clinics', c.id, v).then(function (x) { Object.assign(S.clinic, x || v); toast('Save ho gaya ✓'); }).catch(function (e) { toast(errMsg(e), true); }); };
    function saveSt() {
      var s = Object.assign({}, S.clinic.settings || {});
      $$('[data-st]').forEach(function (i) { s[i.dataset.st] = i.checked; }); s.send_hour = parseInt($('#sHour').value, 10);
      DB.upd('clinics', c.id, { settings: s }).then(function () { S.clinic.settings = s; toast('Reminder settings save ✓'); }).catch(function (e) { toast(errMsg(e), true); });
    }
    $$('[data-st]').forEach(function (i) { i.onchange = saveSt; }); $('#sHour').onchange = saveSt;
  }
  function listCard(title, rows, addLabel) { return '<div class="card"><div class="hd"><h3>' + title + '</h3>' + (addLabel ? '<button class="btn sm pri" id="sAdd">' + ic('plus') + addLabel + '</button>' : '') + '</div><div class="rows">' + (rows || '<div class="empty">Abhi kuch nahi</div>') + '</div></div>'; }
  function setBranches() {
    $('#sBody').innerHTML = listCard('Branches', S.branches.map(function (b) { return '<div class="row" data-id="' + b.id + '"><div class="av">' + esc(initials(b.name)) + '</div><div class="mid"><div class="nm">' + esc(b.name) + '</div><div class="meta">' + esc([b.address, b.timings, b.map_link].filter(Boolean).join(' • ')) + '</div></div>' + pill(b.active ? 'Active' : 'Band', b.active ? 'green' : '') + '</div>'; }).join(''), 'Branch') +
      '<p class="muted">Har entry mein branch zaroori hai. Branch ka map link WhatsApp message mein apne aap jata hai.</p>';
    var fields = [{ k: 'name', l: 'Branch ka naam', t: 'text', req: true, ph: 'Jaise: Indore - Mahalaxmi Nagar' }, { k: 'address', l: 'Address', t: 'text' }, { k: 'map_link', l: 'Google Maps link', t: 'text', ph: 'https://maps.app.goo.gl/...' }, { k: 'timings', l: 'Timings', t: 'text', ph: '10 AM - 8 PM' }, { k: 'active', l: 'Active', t: 'switch', def: true }];
    function edit(b) { formDrawer(b ? 'Branch edit' : 'Nayi branch', fields, b, function (v) { return (b ? DB.upd('branches', b.id, v) : DB.ins('branches', Object.assign(v, { clinic_id: S.clinic.id, sort: S.branches.length + 1 }))).then(reloadRefs).then(function () { toast('Save ✓'); shellRefreshBranches(); viewSettings(); }); }); }
    $('#sAdd').onclick = function () { edit(null); };
    $$('#sBody [data-id]').forEach(function (el) { el.onclick = function () { edit(by(S.branches, el.dataset.id)); }; });
  }
  function shellRefreshBranches() { var s = $('#branchSel'); if (s) s.innerHTML = branchOpts(S.branch, true); }
  function setDoctors() {
    $('#sBody').innerHTML = listCard('Doctors', S.doctors.map(function (d) { return '<div class="row" data-id="' + d.id + '"><div class="av">' + esc(initials(d.name)) + '</div><div class="mid"><div class="nm">' + esc(d.name) + '</div><div class="meta">' + esc([d.speciality, d.branch_id ? bName(d.branch_id) : 'Saari branches', d.default_followup_days ? 'Default follow-up: ' + everyName(d.default_followup_days) : ''].filter(Boolean).join(' • ')) + '</div></div>' + pill(d.active ? 'Active' : 'Band', d.active ? 'green' : '') + '</div>'; }).join(''), 'Doctor');
    var fields = [{ k: 'name', l: 'Doctor ka naam', t: 'text', req: true }, { k: 'phone', l: 'Phone', t: 'tel' }, { k: 'speciality', l: 'Speciality', t: 'text' },
      { k: 'branch_id', l: 'Branch', t: 'select', ph: 'Saari branches', opts: S.branches.map(function (b) { return [b.id, b.name]; }) },
      { k: 'default_followup_days', l: 'Default follow-up (Done dabane par pehle se chuna rahega)', t: 'chips', opts: [['', 'Koi nahi'], ['7', '7 din'], ['15', '15 din'], ['30', '1 mahina']] }, { k: 'active', l: 'Active', t: 'switch', def: true }];
    function edit(d) {
      var v0 = d ? Object.assign({}, d, { default_followup_days: d.default_followup_days ? String(d.default_followup_days) : '' }) : null;
      formDrawer(d ? 'Doctor edit' : 'Naya doctor', fields, v0, function (v) {
        v.branch_id = v.branch_id || null; v.default_followup_days = v.default_followup_days ? parseInt(v.default_followup_days, 10) : null; v.phone = v.phone || null;
        return (d ? DB.upd('doctors', d.id, v) : DB.ins('doctors', Object.assign(v, { clinic_id: S.clinic.id }))).then(reloadRefs).then(function () { toast('Save ✓'); viewSettings(); });
      });
    }
    $('#sAdd').onclick = function () { edit(null); };
    $$('#sBody [data-id]').forEach(function (el) { el.onclick = function () { edit(by(S.doctors, el.dataset.id)); }; });
  }
  function setStaff() {
    return Promise.all([DB.sel('profiles', { eq: { clinic_id: S.clinic.id } }), DB.sel('invites', { eq: { clinic_id: S.clinic.id } })]).then(function (r) {
      $('#sBody').innerHTML = listCard('Staff', r[0].map(function (p) { return '<div class="row" style="cursor:default"><div class="av">' + esc(initials(p.full_name || p.email)) + '</div><div class="mid"><div class="nm">' + esc(p.full_name || p.email) + '</div><div class="meta">' + esc([p.email, p.branch_id ? bName(p.branch_id) : ''].filter(Boolean).join(' • ')) + '</div></div>' + pill(roleName(p.role), 'teal') + '</div>'; }).join('') +
        r[1].map(function (i) { return '<div class="row" style="cursor:default"><div class="av">' + esc(initials(i.full_name || i.email)) + '</div><div class="mid"><div class="nm">' + esc(i.full_name || i.email) + '</div><div class="meta">' + esc(i.email + ' • Sign up ka intezaar') + '</div></div>' + pill(roleName(i.role), 'amber') + '</div>'; }).join(''), 'Staff add') +
        '<div class="info mt">Staff add karne ke baad unhe app ka link bhejo. Wo <b>isi email</b> se "Account banao" karenge to seedha aapke clinic mein judd jayenge.</div>';
      $('#sAdd').onclick = function () {
        formDrawer('Staff add karo', [{ k: 'email', l: 'Email', t: 'email', req: true }, { k: 'name', l: 'Naam', t: 'text', req: true }, { k: 'role', l: 'Role', t: 'chips', req: true, opts: ROLES.slice(1), def: 'reception' },
          { k: 'branch', l: 'Branch (optional)', t: 'select', ph: 'Saari branches', opts: S.branches.map(function (b) { return [b.id, b.name]; }) }], null, function (v) {
          return DB.rpc('invite_staff', { p_email: v.email, p_name: v.name, p_role: v.role, p_branch: v.branch || null }).then(function () { toast('Staff add ✓'); viewSettings(); });
        });
      };
    });
  }
  function rpcUrl(fn) { return (CFG.SUPABASE_URL || 'https://YOUR-PROJECT.supabase.co') + '/rest/v1/rpc/' + fn; }
  function codeBox(txt) { return '<div class="code"><button class="btn sm copy" data-copy="' + esc(txt) + '">' + ic('copy') + 'Copy</button>' + esc(txt) + '</div>'; }
  function bindCopy() { $$('[data-copy]').forEach(function (b) { b.onclick = function () { copy(b.dataset.copy); }; }); }
  function setNumbers() {
    $('#sBody').innerHTML = listCard('Tracked numbers (ad wale numbers)', S.tracked.map(function (t) {
      return '<div class="row" data-id="' + t.id + '"><div class="av">' + ic('phone') + '</div><div class="mid"><div class="nm">' + esc(t.label) + '</div><div class="meta">' + esc([t.number, bName(t.branch_id), 'Template: ' + tplName(t.template_key)].filter(Boolean).join(' • ')) + '</div></div>' + srcBadge(t.source) + pill(t.active ? 'ON' : 'OFF', t.active ? 'green' : '') + '</div>';
    }).join(''), 'Number') +
      '<div class="info mt">Jis number par call ya missed call aayegi, CRM us number se pehchaanega ki lead kis ad / platform / branch ki hai, aur usi ka WhatsApp template bhejega. Ek hi number 24 ghante mein dobara call kare to dobara message nahi jayega.</div>';
    var fields = [{ k: 'number', l: 'Ad wala number (jis par call aati hai)', t: 'tel', req: true }, { k: 'label', l: 'Naam', t: 'text', req: true, ph: 'Jaise: Facebook Ad - Indore' },
      { k: 'source', l: 'Platform', t: 'chips', req: true, opts: SOURCES, def: 'facebook' },
      { k: 'branch_id', l: 'Branch', t: 'select', opts: S.branches.map(function (b) { return [b.id, b.name]; }) },
      { k: 'template_key', l: 'Kaunsa WhatsApp bheje', t: 'select', req: true, opts: S.templates.map(function (x) { return [x.key, x.name]; }), def: 'lead_welcome' }, { k: 'active', l: 'Active', t: 'switch', def: true }];
    function edit(t) {
      formDrawer(t ? 'Number edit' : 'Naya tracked number', fields, t, function (v) {
        v.branch_id = v.branch_id || null;
        return (t ? DB.upd('tracked_numbers', t.id, v) : DB.ins('tracked_numbers', Object.assign(v, { clinic_id: S.clinic.id }))).then(reloadRefs).then(function () { toast('Save ✓'); viewSettings(); });
      }, t ? '<button class="btn" id="tGuide" style="margin-right:auto">MacroDroid setup</button>' : '');
      if (t) $('#tGuide').onclick = function () { macroGuide(t); };
    }
    $('#sAdd').onclick = function () { edit(null); };
    $$('#sBody [data-id]').forEach(function (el) { el.onclick = function () { edit(by(S.tracked, el.dataset.id)); }; });
  }
  function macroGuide(t) {
    var body = '{"p_key":"' + S.clinic.webhook_key + '","p_caller":"[call_number]","p_called":"' + t.number + '","p_kind":"call"}';
    openDrawer('MacroDroid: ' + t.label,
      '<div class="info">Ye setup <b>us phone</b> mein karo jisme ' + esc(t.number) + ' wala SIM hai. Dual SIM ho to har SIM ka alag macro banao, har macro mein uska apna number.</div>' +
      '<ol style="padding-left:18px;line-height:1.7"><li>MacroDroid → <b>Add Macro</b> → naam: <b>' + esc(t.label) + '</b></li>' +
      '<li><b>Trigger:</b> Call Incoming → Any Number' + ' (dual SIM: is number ka SIM chuno)</li><li><b>Action:</b> HTTP Request → Method <b>POST</b></li>' +
      '<li><b>URL:</b></li></ol>' + codeBox(rpcUrl('track_call')) +
      '<ol start="5" style="padding-left:18px;line-height:1.7"><li><b>Header Params</b> tab → do header add karo:</li></ol>' + codeBox('apikey: ' + (CFG.SUPABASE_KEY || 'YOUR-PUBLISHABLE-KEY')) + '<div class="sp"></div>' + codeBox('Content-Type: application/json') +
      '<ol start="6" style="padding-left:18px;line-height:1.7"><li><b>Content Body</b> tab → type <b>application/json</b>, ye body daalo. <b>[call_number]</b> ko "..." button se Call Number magic text se badal do:</li></ol>' + codeBox(body) +
      '<ol start="7" style="padding-left:18px;line-height:1.7"><li>Save karo, Battery = Unrestricted, Autostart ON.</li></ol>' +
      '<div class="card mt"><div class="bd"><b>Bina phone ke test karo</b><p class="muted" style="margin:4px 0 10px">Ek nakli call bhejo, Leads mein nayi lead dikhni chahiye.</p><div class="frow" style="grid-template-columns:1fr auto"><input class="inp" id="tCaller" placeholder="Caller ka number (apna number)"><button class="btn pri" id="tTest">Test call</button></div></div></div>', '');
    bindCopy();
    $('#tTest').onclick = function () {
      var m = cleanMob($('#tCaller').value); if (m.length !== 10) return toast('10 digit number daalo', true);
      DB.rpc('track_call', { p_key: S.clinic.webhook_key, p_caller: m, p_called: t.number, p_kind: 'call' }).then(function (r) { toast(String(r)); }).catch(function (e) { toast(errMsg(e), true); });
    };
  }
  /* WhatsApp connector: Supabase queue -> Google Sheet (Apps Script, every 1 min) -> Getgabs "New row" automation */
  var WA_COLS = { name: 'Patient / Lead Name', date: 'Date', time: 'Time', branch: 'Branch', map: 'Map Link', doctor: 'Doctor', clinic: 'Clinic' };
  var WA_SAMPLE = {
    lead_welcome: ['Namaste {{1}} ji 🙏 {{2}} se sampark karne ke liye dhanyavaad. Appointment book karne ke liye is message ka reply karein ya call karein.', ['name', 'clinic']],
    appt_confirm: ['Namaste {{1}} ji, aapka appointment {{2}} ko {{3}} baje {{4}} mein confirm ho gaya hai ✅\nLocation: {{5}}\nKripya 10 minute pehle pahunchein. – {{6}}', ['name', 'date', 'time', 'branch', 'map', 'clinic']],
    appt_1day: ['Reminder 🔔 Namaste {{1}} ji, kal {{2}} ko {{3}} baje {{4}} mein aapka appointment hai.\nLocation: {{5}}', ['name', 'date', 'time', 'branch', 'map']],
    appt_2hr: ['Namaste {{1}} ji, aaj {{2}} baje {{3}} mein aapka appointment hai. Hum aapka intezaar kar rahe hain 🙏\nLocation: {{4}}', ['name', 'time', 'branch', 'map']],
    followup_1day: ['Namaste {{1}} ji, kal {{2}} ko aapka follow-up checkup hai — {{3}}.\nLocation: {{4}}\nTime ke liye reply karein.', ['name', 'date', 'branch', 'map']],
    appt_missed: ['Namaste {{1}} ji, aaj aap {{2}} mein appointment par nahi aa paaye. Naya time book karne ke liye is message ka reply karein. – {{3}}', ['name', 'branch', 'clinic']]
  };
  function bridgeCode(c) {
    return fetch('bridge/SheetBridge.gs', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('code file nahi mili'); return r.text(); }).then(function (t) {
      return t.replace(/const SUPABASE_URL = '[^']*';/, "const SUPABASE_URL = '" + (CFG.SUPABASE_URL || '') + "';")
        .replace(/const SUPABASE_KEY = '[^']*';/, "const SUPABASE_KEY = '" + (CFG.SUPABASE_KEY || '') + "';")
        .replace(/const BRIDGE_KEY\s*= '[^']*';/, "const BRIDGE_KEY   = '" + c.bridge_key + "';");
    });
  }
  var WA_KEYS = [['name', 'Naam'], ['date', 'Date'], ['time', 'Time'], ['branch', 'Branch'], ['map', 'Map link'], ['doctor', 'Doctor'], ['clinic', 'Clinic']];
  /* ---- Getgabs template list: parse whatever shape the API returns ---- */
  function waParseTemplates(txt) {
    var j; try { j = typeof txt === 'string' ? JSON.parse(txt) : txt; } catch (e) { return null; }
    var nameOf = function (o) { return o && typeof o === 'object' ? (o.name || o.template_name || o.templateName || o.element_name || o.elementName || o.title) : null; };
    var found = null;
    (function walk(x, d) {
      if (found || d > 6 || !x || typeof x !== 'object') return;
      if (Array.isArray(x)) { if (x.length && x.filter(nameOf).length >= Math.ceil(x.length / 2)) { found = x; return; } x.forEach(function (y) { walk(y, d + 1); }); return; }
      Object.keys(x).forEach(function (k) { walk(x[k], d + 1); });
    })(j, 0);
    if (!found) return null;
    var seenT = {};
    return found.filter(nameOf).filter(function (o) { var k = (o.template_id || o.id || '') + '|' + nameOf(o) + '|' + JSON.stringify(o.language || o.language_code || ''); if (seenT[k]) return false; seenT[k] = 1; return true; }).map(function (o) {
      var comps = o.components || (o.template && o.template.components) || [], body = '', header = '', buttons = [];
      if (typeof comps === 'string') { try { comps = JSON.parse(comps); } catch (e) { comps = []; } }
      (Array.isArray(comps) ? comps : []).forEach(function (c) {
        var t = String(c.type || '').toUpperCase();
        if (t === 'BODY') body = c.text || body;
        if (t === 'HEADER') header = c.format && c.format !== 'TEXT' ? '[' + c.format + ']' : (c.text || '');
        if (t === 'BUTTONS') (c.buttons || []).forEach(function (b) { buttons.push(b.text || b.type); });
      });
      body = body || o.body || o.text || o.content || o.template_body || o.bodyText || o.body_text || o.templateBody || o.message || '';
      if (typeof body !== 'string') body = '';
      if (!body) (function deep(x, d) { if (body || d > 4 || !x || typeof x !== 'object') return; Object.keys(x).forEach(function (k) { var v = x[k]; if (body) return; if (typeof v === 'string' && (/\{\{\s*\d+\s*\}\}/.test(v) || (/body|text|content|message/i.test(k) && v.length > 8))) body = v; else if (v && typeof v === 'object') deep(v, d + 1); }); })(o, 0);
      var lang = o.language || o.language_code || o.languageCode || o.lang || '';
      if (lang && typeof lang === 'object') lang = lang.code || lang.policy || '';
      var vars = 0; (body.match(/\{\{\s*(\d+)\s*\}\}/g) || []).forEach(function (m) { vars = Math.max(vars, +m.replace(/\D/g, '')); });
      return { id: String(o.template_id || o.id || ''), name: String(nameOf(o)), status: String(o.status || o.template_status || o.templateStatus || '').toUpperCase(), lang: String(lang || ''), category: String(o.category || o.template_category || ''), body: body, header: header, buttons: buttons, vars: vars };
    });
  }
  function waFillVars(body, n) { var s = esc(body || '(text nahi mila)'); return s.replace(/\{\{\s*(\d+)\s*\}\}/g, function (m, d) { return '<b class="wv">{{' + d + '}}</b>'; }).replace(/\n/g, '<br>'); }
  function waFetch(btn, after) {
    btn.disabled = true; var old = btn.innerHTML; btn.textContent = 'Getgabs se la rahe hain…';
    var done = function () { btn.disabled = false; btn.innerHTML = old; };
    DB.rpc('wa_fetch_templates').then(function (rid) {
      var n = 0;
      (function poll() {
        DB.rpc('wa_fetch_result', { p_req: rid }).then(function (x) {
          if (x.next) { rid = x.next; btn.textContent = 'Templates aa rahe hain…'; }
          if (!x.done) { if (++n > 25) { done(); toast('Getgabs se 50 sec mein jawab nahi aaya', true); return; } setTimeout(poll, 2000); return; }
          if (x.stage === 'token' && x.error) { done(); after(null, { status: x.status, content: 'Session token nahi mila (API key sahi hai?):\n' + (x.content || '') }); return; }
          var list = x.status >= 200 && x.status < 300 ? waParseTemplates(x.content) : null;
          if (!list) { done(); after(null, x); return; }
          DB.rpc('wa_config_save', { p: { remote_templates: list } }).then(function () { done(); toast(list.length + ' templates Getgabs se aa gaye ✓'); after(list, x); }).catch(function (e) { done(); toast(errMsg(e), true); });
        }).catch(function (e) { done(); toast(errMsg(e), true); });
      })();
    }).catch(function (e) { done(); toast(errMsg(e), true); });
  }
  var WA_WHEN = { lead_welcome: 'Nayi lead aate hi', appt_confirm: 'Appointment book hote hi (online booking bhi)', appt_1day: 'Appointment se 1 din pehle', appt_2hr: 'Appointment se 2 ghante pehle', followup_1day: 'Follow-up se 1 din pehle', appt_missed: 'No-show mark karne par' };
  function waVarSel(i, cur, ro) { return '<label class="wvs"><b>{{' + i + '}}</b><select class="inp wvar"' + (ro ? ' disabled' : '') + '>' + WA_KEYS.map(function (k) { return '<option value="' + k[0] + '"' + (k[0] === cur ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('') + '</select></label>'; }
  function waRowBody(t, r, ro) {
    var cur = t.wa_params && t.wa_params.length ? t.wa_params : (WA_SAMPLE[t.key] || [0, ['name']])[1];
    if (!r) return '';
    if (!r.body) {
      var n = t.wa_params ? t.wa_params.length : cur.length, list = ''; for (var j = 1; j <= n; j++) list += waVarSel(j, cur[j - 1] || 'name', ro);
      return '<div class="muted" style="font-size:12.5px">' + esc([r.lang, r.category].filter(Boolean).join(' • ')) + '</div><div class="info" style="font-size:12.5px">Getgabs list mein template ka text nahi aata. Getgabs mein ye template kholke dekho usme kitne <b>{{1}}, {{2}}…</b> hain — yahan utne hi variable rakho (0 bhi ho sakte hain).</div>' +
        '<div class="wvars">' + list + (ro ? '' : '<button type="button" class="btn sm" data-vadd>+ variable</button>' + (n ? '<button type="button" class="btn sm ghost" data-vdel>− hatao</button>' : '')) + '</div>';
    }
    var vs = ''; for (var i = 1; i <= r.vars; i++) vs += waVarSel(i, cur[i - 1] || WA_KEYS[Math.min(i - 1, WA_KEYS.length - 1)][0], ro);
    return '<div class="wabub">' + (r.header ? '<div class="muted" style="font-size:12px">' + esc(r.header) + '</div>' : '') + waFillVars(r.body) + (r.buttons.length ? '<div class="wbtns">' + r.buttons.map(function (b) { return '<span>' + esc(b) + '</span>'; }).join('') + '</div>' : '') + '</div>' +
      (r.vars ? '<div class="wvars">' + vs + '</div>' : '<div class="muted" style="font-size:12.5px">Is template mein koi variable nahi hai.</div>') +
      (/\[(IMAGE|VIDEO|DOCUMENT)\]/.test(r.header) ? '<div class="warn" style="margin-top:8px">Is template ke header mein media hai — abhi CRM sirf text variables bhejta hai. Text header wala template chuno ya mujhe batao.</div>' : '');
  }
  function waMapHtml(tpl, remote, ro) {
    var ok = remote.filter(function (r) { return !r.status || /APPROV|ACTIVE|ENABLE/.test(r.status); }), other = remote.filter(function (r) { return ok.indexOf(r) < 0; });
    if (!remote.length) {
      return '<div class="info">Templates abhi nahi aaye. Upar URL daal kar <b>"Getgabs se templates laao"</b> dabao. Tab tak naam haath se bhi likh sakte ho:</div>' +
        '<div class="maplist mt">' + tpl.map(function (t) { var cur = t.wa_params && t.wa_params.length ? t.wa_params : (WA_SAMPLE[t.key] || [0, ['name']])[1];
          return '<div class="maprow" data-k="' + esc(t.key) + '"><div class="mrh"><div><b>' + esc(t.name) + '</b><small>' + esc(WA_WHEN[t.key] || '') + '</small></div><label class="sw"><input type="checkbox" class="waa"' + (t.active !== false ? ' checked' : '') + (ro ? ' disabled' : '') + '><span></span></label></div>' +
            '<input class="inp wan" value="' + esc(t.wa_name || '') + '" placeholder="Getgabs template ka exact naam"' + (ro ? ' disabled' : '') + '><div class="wvars">' + cur.map(function (k, i) { return waVarSel(i + 1, k, ro); }).join('') + '</div></div>'; }).join('') + '</div>';
    }
    var used = {}; tpl.forEach(function (t) { if (t.wa_name) (used[t.wa_name] = used[t.wa_name] || []).push(t.name); });
    return '<h4 style="margin:6px 0 10px">Har CRM message ke liye Getgabs template chuno</h4><div class="maplist">' + tpl.map(function (t) {
      var r = remote.filter(function (x) { return x.name === t.wa_name; })[0];
      return '<div class="maprow" data-k="' + esc(t.key) + '"><div class="mrh"><div><b>' + esc(t.name) + '</b><small>' + esc(WA_WHEN[t.key] || '') + '</small></div><label class="sw" title="Chalu / band"><input type="checkbox" class="waa"' + (t.active !== false && t.wa_name ? ' checked' : '') + (ro ? ' disabled' : '') + '><span></span></label></div>' +
        '<select class="inp wsel"' + (ro ? ' disabled' : '') + '><option value="">— Ye message mat bhejo —</option>' +
        (ok.length ? '<optgroup label="Approved">' + ok.map(function (x) { return '<option value="' + esc(x.name) + '"' + (x.name === t.wa_name ? ' selected' : '') + '>' + esc(x.name + (x.lang ? ' • ' + x.lang : '')) + '</option>'; }).join('') + '</optgroup>' : '') +
        (other.length ? '<optgroup label="Approve nahi hue">' + other.map(function (x) { return '<option value="' + esc(x.name) + '"' + (x.name === t.wa_name ? ' selected' : '') + '>' + esc(x.name + ' (' + x.status + ')') + '</option>'; }).join('') + '</optgroup>' : '') +
        (t.wa_name && !r ? '<option value="' + esc(t.wa_name) + '" selected>' + esc(t.wa_name) + ' (Getgabs list mein nahi)</option>' : '') + '</select>' +
        '<div class="mrb">' + waRowBody(t, r, ro) + '</div></div>';
    }).join('') + '</div>' +
      '<h4 style="margin:22px 0 10px">Aapke Getgabs templates (' + remote.length + ')</h4>' + waGallery(remote, ro);
  }
  function waMapBind(remote) {
    $$('#gMap .maprow').forEach(function (row) {
      var t = S.templates.filter(function (x) { return x.key === row.dataset.k; })[0]; if (!t) return;
      var save = function () {
        var sel = $('.wsel', row), nameIn = $('.wan', row), name = sel ? sel.value : nameIn.value.trim(), r = remote.filter(function (x) { return x.name === name; })[0];
        var ps = $$('.wvar', row).map(function (s) { return s.value; });
        var on = $('.waa', row);
        if (sel && !name) on.checked = false;
        if (sel && name && this === sel) on.checked = true;
        var patch = { wa_name: name || null, wa_params: sel && name ? ps : (ps.length ? ps : null), active: on.checked };
        if (r && r.lang) patch.wa_lang = r.lang;
        DB.upd('templates', t.id, patch).then(function () { Object.assign(t, patch); toast(t.name + ': ' + (name ? (patch.active ? name + ' ✓' : 'band') : 'nahi jayega')); }).catch(function (e) { toast(errMsg(e), true); });
      };
      var sel = $('.wsel', row);
      if (sel) sel.onchange = function () {
        var r = remote.filter(function (x) { return x.name === sel.value; })[0];
        $('.mrb', row).innerHTML = waRowBody(Object.assign({}, t, { wa_params: null }), r, false);
        bindVars(); save.call(sel);
      };
      function bindVars() {
        $$('.wvar', row).forEach(function (s) { s.onchange = save; });
        var ad = $('[data-vadd]', row), dl = $('[data-vdel]', row), r0 = function () { return remote.filter(function (x) { return x.name === (sel ? sel.value : ''); })[0]; };
        if (ad) ad.onclick = function () { var ps = $$('.wvar', row).map(function (s) { return s.value; }); ps.push(WA_KEYS[Math.min(ps.length, WA_KEYS.length - 1)][0]); $('.mrb', row).innerHTML = waRowBody(Object.assign({}, t, { wa_params: ps }), r0(), false); bindVars(); save(); };
        if (dl) dl.onclick = function () { var ps = $$('.wvar', row).map(function (s) { return s.value; }); ps.pop(); $('.mrb', row).innerHTML = waRowBody(Object.assign({}, t, { wa_params: ps }), r0(), false); bindVars(); save(); };
      }
      var nm = $('.wan', row); if (nm) nm.onchange = save;
      $('.waa', row).onchange = save;
      bindVars();
    });
  }
  /* ---- Getgabs templates: list merged with texts typed by the clinic ---- */
  function waVarsIn(body) { var n = 0; (String(body || '').match(/\{\{\s*(\d+)\s*\}\}/g) || []).forEach(function (m) { n = Math.max(n, +m.replace(/\D/g, '')); }); return n; }
  function waRemote(cfg) {
    var tx = (cfg && cfg.tpl_texts) || {}, seen = {};
    return ((cfg && cfg.remote_templates) || []).filter(function (r) { var k = r.name + '|' + (r.lang || ''); if (seen[k]) return false; seen[k] = 1; return true; }).map(function (r) {
      var body = tx[r.name] || r.body || '';
      return Object.assign({}, r, { body: body, vars: body ? waVarsIn(body) : 0, own: !!tx[r.name], buttons: r.buttons || [] });
    });
  }
  function waCfg(force) {
    if (S.waCfg && !force) return Promise.resolve(S.waCfg);
    return DB.rpc('wa_config_get').then(function (c) { S.waCfg = c; return c; });
  }
  function waTextForm(r, after) {
    formDrawer('Template ka text: ' + r.name, [{ k: 'body', l: 'Getgabs mein jo text hai woh yahan paste karo', t: 'textarea', hint: 'Variables waise hi rakho: {{1}}, {{2}} … Isse preview aur variables ki ginti sahi aayegi. Khaali chhodo = text hata do.' }],
      { body: r.own ? r.body : (r.body || '') }, function (v) {
        return DB.rpc('wa_set_text', { p_name: r.name, p_body: v.body || '' }).then(function (tx) { if (S.waCfg) S.waCfg.tpl_texts = tx; toast('Text save ✓'); if (after) after(); });
      });
  }
  /* send any Getgabs template to one person: o = {mobile, name, ref_type, ref_id, template} */
  function waSendDrawer(o) {
    o = o || {};
    openDrawer('WhatsApp template bhejo', '<div class="loader"><div class="spin"></div></div>', '');
    waCfg(true).then(function (cfg) {
      var L = waRemote(cfg).filter(function (r) { return !r.status || /APPROV|ACTIVE|ENABLE/.test(r.status); });
      if (!cfg.ready) { $('#dBody').innerHTML = '<div class="warn">Pehle <b>Settings › WhatsApp connector</b> mein Getgabs API key aur Sender number save karein.</div><a class="btn pri mt" href="#/settings/whatsapp">Settings kholo</a>'; return; }
      if (!L.length) { $('#dBody').innerHTML = '<div class="warn">Getgabs templates abhi nahi aaye. <b>Settings › WhatsApp connector</b> mein "Getgabs se templates laao" dabao.</div><a class="btn pri mt" href="#/settings/whatsapp">Settings kholo</a>'; return; }
      var sel = o.template && L.filter(function (r) { return r.name === o.template; })[0] ? o.template : '';
      $('#dBody').innerHTML = '<div class="frow"><div class="fld" id="w_mob"><label>Mobile <span class="req">*</span></label><input class="inp" id="sMob" inputmode="numeric" value="' + esc(o.mobile ? cleanMob(o.mobile) : '') + '" placeholder="10 digit"><div class="msg">Sahi 10 digit mobile</div></div>' +
        '<div class="fld"><label>Naam</label><input class="inp" id="sName" value="' + esc(o.name || '') + '" placeholder="Patient / lead ka naam"></div></div>' +
        '<div class="fld"><label>Getgabs template <span class="req">*</span></label><select class="inp" id="sTpl"><option value="">— Template chuno —</option>' +
        ['UTILITY', 'MARKETING', 'AUTHENTICATION', ''].map(function (cat) {
          var g = L.filter(function (r) { return cat ? String(r.category).toUpperCase() === cat : ['UTILITY', 'MARKETING', 'AUTHENTICATION'].indexOf(String(r.category).toUpperCase()) < 0; });
          return g.length ? '<optgroup label="' + (cat || 'Other') + '">' + g.map(function (r) { return '<option value="' + esc(r.name) + '"' + (r.name === sel ? ' selected' : '') + '>' + esc(r.name + (r.lang ? ' • ' + r.lang : '')) + '</option>'; }).join('') + '</optgroup>' : '';
        }).join('') + '</select></div><div id="sPrev"></div><div id="sOut" class="mt"></div>';
      $('#dFoot').style.display = ''; $('#dFoot').innerHTML = '<button class="btn" id="sCancel">Band karo</button><button class="btn pri" id="sGo">' + ic('wa') + 'Bhejo</button>';
      $('#sCancel').onclick = closeDrawer;
      var mob = $('#sMob'); mob.addEventListener('input', function () { var v = cleanMob(mob.value); if (v !== mob.value) mob.value = v; $('#w_mob').classList.remove('err'); });
      var n = 0;
      function prev() {
        var r = L.filter(function (x) { return x.name === $('#sTpl').value; })[0], box = $('#sPrev');
        if (!r) { box.innerHTML = ''; n = 0; return; }
        if (r.body) n = r.vars;
        var who = $('#sName').value.trim();
        var ins = ''; for (var i = 1; i <= n; i++) ins += '<div class="fld"><label>{{' + i + '}}</label><input class="inp svar" data-i="' + i + '" value="' + esc(i === 1 ? who : '') + '" placeholder="{{' + i + '}} ki value"></div>';
        box.innerHTML = '<div class="wabub">' + (r.body ? waFillVars(r.body) : '<span class="muted">Is template ka text Getgabs list mein nahi aata.</span>') + '</div>' +
          (r.body ? '' : '<div class="info mt" style="font-size:12.5px">Template mein kitne <b>{{1}}, {{2}}</b> hain? Utne variable rakho. ' + (canEditWa() ? '<a href="javascript:void 0" id="sText">Text paste karo</a> taaki aage se apne aap dikhe.' : '') + '</div><div class="mt" style="display:flex;gap:8px"><button class="btn sm" id="sAdd">+ variable</button>' + (n ? '<button class="btn sm ghost" id="sDel">− hatao</button>' : '') + '</div>') +
          (n ? '<div class="frow mt">' + ins + '</div>' : '');
        var a = $('#sAdd'), d = $('#sDel'), t = $('#sText');
        if (a) a.onclick = function () { keepVals(); n++; prev(); };
        if (d) d.onclick = function () { keepVals(); n--; prev(); };
        if (t) t.onclick = function () { waTextForm(r, function () { waSendDrawer(Object.assign({}, o, { mobile: mob.value, name: $('#sName') ? $('#sName').value : o.name, template: r.name })); }); };
        $$('.svar').forEach(function (x) { if (vals[x.dataset.i] != null) x.value = vals[x.dataset.i]; });
      }
      var vals = {};
      function keepVals() { $$('.svar').forEach(function (x) { vals[x.dataset.i] = x.value; }); }
      $('#sTpl').onchange = function () { vals = {}; n = 0; prev(); };
      prev();
      $('#sGo').onclick = function () {
        var m = cleanMob(mob.value), tn = $('#sTpl').value, r = L.filter(function (x) { return x.name === tn; })[0], b = this;
        if (!/^[6-9]\d{9}$/.test(m)) { $('#w_mob').classList.add('err'); return; }
        if (!r) { toast('Template chuno', true); return; }
        var vs = $$('.svar').map(function (x) { return x.value.trim(); });
        if (vs.some(function (x) { return !x; })) { toast('Saare {{ }} variables bharo', true); return; }
        b.disabled = true; $('#sOut').innerHTML = '<div class="warn">Getgabs ko bhej rahe hain…</div>';
        DB.rpc('wa_send_direct', { p_mobile: m, p_to_name: $('#sName').value.trim() || null, p_template: r.name, p_lang: r.lang || null, p_vars: vs, p_ref_type: o.ref_type || null, p_ref_id: o.ref_id || null }).then(function (x) {
          var k = 0;
          (function poll() {
            DB.rpc('wa_direct_result', { p_id: x.id }).then(function (s) {
              if (s.status === 'sending' && ++k < 20) { setTimeout(poll, 2000); return; }
              b.disabled = false;
              if (s.status === 'sent') { $('#sOut').innerHTML = '<div class="info"><b>✓ Bhej diya.</b> Getgabs ne accept kar liya.</div>'; toast('WhatsApp bhej diya ✓'); }
              else $('#sOut').innerHTML = '<div class="warn"><b>✗ Nahi gaya.</b> ' + esc(s.error || 'Getgabs se jawab nahi aaya') + '</div>' + (s.resp ? '<pre class="code" style="white-space:pre-wrap">' + esc(s.resp) + '</pre>' : '');
            }).catch(function (e) { b.disabled = false; $('#sOut').innerHTML = '<div class="warn">' + esc(errMsg(e)) + '</div>'; });
          })();
        }).catch(function (e) { b.disabled = false; $('#sOut').innerHTML = '<div class="warn">' + esc(errMsg(e)) + '</div>'; });
      };
    }).catch(function (e) { $('#dBody').innerHTML = '<div class="warn">' + esc(errMsg(e)) + '</div>'; });
  }
  function waGallery(list, ro) {
    return '<div class="tplgrid">' + list.map(function (r) {
      return '<div class="tplc"><div class="tplh"><b style="word-break:break-all">' + esc(r.name) + '</b>' + pill(r.status || '—', /APPROV|ACTIVE/.test(r.status) ? 'green' : /REJECT|DISABL|PAUSE/.test(r.status) ? 'red' : 'amber') + '</div><div class="muted" style="font-size:12px">' + esc([r.lang, r.category, r.body ? r.vars + ' variables' : ''].filter(Boolean).join(' • ')) + '</div>' +
        '<div class="wabub">' + (r.header ? '<div class="muted" style="font-size:12px">' + esc(r.header) + '</div>' : '') + (r.body ? waFillVars(r.body) : '<span class="muted">Text Getgabs list mein nahi aata' + (ro ? '' : ' — "Text daalo" dabake paste karo') + '</span>') + (r.buttons.length ? '<div class="wbtns">' + r.buttons.map(function (b) { return '<span>' + esc(b) + '</span>'; }).join('') + '</div>' : '') + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' + '<button class="btn sm pri" data-gsend="' + esc(r.name) + '">' + ic('wa') + 'Bhejo</button>' + (ro ? '' : '<button class="btn sm" data-gtext="' + esc(r.name) + '">' + (r.body ? 'Text badlo' : 'Text daalo') + '</button>') + '</div></div>';
    }).join('') + '</div>';
  }
  function waGalleryBind(root, list, after) {
    $$('[data-gsend]', root).forEach(function (b) { b.onclick = function () { waSendDrawer({ template: b.dataset.gsend }); }; });
    $$('[data-gtext]', root).forEach(function (b) { b.onclick = function () { waTextForm(list.filter(function (r) { return r.name === b.dataset.gtext; })[0], after); }; });
  }
  function setWhatsapp() {
    var c = S.clinic, since = new Date(Date.now() - 7 * 864e5).toISOString();
    return Promise.all([
      DB.rpc('wa_config_get').catch(function (e) { return { _missing: true, _err: errMsg(e) }; }),
      DB.sel('message_queue', { eq: { clinic_id: c.id }, gte: { created_at: since }, order: ['created_at', false], limit: 2000 }),
      DB.sel('message_queue', { eq: { clinic_id: c.id }, gt: { picked_at: '2000-01-01' }, order: ['picked_at', false], limit: 1 })
    ]).then(function (r) {
      var cfg = r[0], M = r[1], last = r[2][0] ? r[2][0].picked_at : null, mode = S.sub.waMode || (!cfg._missing && cfg.provider === 'sheet' && last ? 'sheet' : 'getgabs_api');
      var cnt = function (s) { return M.filter(function (m) { return m.status === s; }).length; };
      var stuck = M.filter(function (m) { return m.status === 'queued' && new Date(m.send_after).getTime() < Date.now() - 10 * 60000; }).length;
      var lastFail = M.filter(function (m) { return m.status === 'failed'; })[0];
      var active = !cfg._missing ? cfg.provider : 'sheet';
      var st;
      if (active === 'getgabs_api') st = cnt('sent') ? (stuck ? ['Ruk gaya hai', 'red', stuck + ' message 10 min se line mein hain. API URL / key check karein.'] : ['Getgabs API ✓', 'green', 'Messages seedha Getgabs API se ja rahe hain. Aakhri: ' + (last ? ago(last) : '—') + '.'])
        : ['Setup baaki', 'amber', 'Neeche API key, template naam bharo aur Test karo.'];
      else st = !last ? ['Abhi nahi juda', 'amber', 'Getgabs API (recommended) ya Google Sheet — neeche se ek chuno aur setup karo.']
        : (Date.now() - new Date(last).getTime() < 15 * 60000 && !stuck) ? ['Sheet bridge ✓', 'green', 'Google Sheet bridge ne aakhri baar ' + ago(last) + ' message uthaya.'] : ['Ruk gaya hai', 'red', 'Sheet bridge aakhri baar ' + ago(last) + ' chala. Apps Script mein "setupBridge" dobara Run karo.'];
      $('#sBody').innerHTML = '<div class="grid g4">' + kpi2('WhatsApp', st[0], '', st[1] === 'green' ? '#15803d' : st[1] === 'red' ? '#dc3c3d' : '#b45309', '', 'wa') +
        kpi2('Bheje (7 din)', cnt('sent'), '', '#15803d', '', 'check') + kpi2('Line mein', cnt('queued') + cnt('sending'), 'Time aane par jayenge', '#257de0', '', 'repeat') +
        kpi2('Fail (7 din)', cnt('failed'), cnt('failed') ? '<a href="#/messages">Dekho</a>' : 'Sab theek', '#dc3c3d', '', 'x') + '</div>' +
        '<div class="' + (st[1] === 'green' ? 'info' : 'warn') + ' mt">' + esc(st[2]) + (lastFail && lastFail.error ? '<br><b>Aakhri error:</b> ' + esc(lastFail.error) : '') + '</div>' +
        (cfg._missing ? '<div class="warn mt"><b>Database update baaki:</b> Getgabs API ke liye Supabase SQL Editor mein <b>8_getgabs_api.sql</b> run karein, phir ye page refresh karein.</div>' : '') +
        '<div class="toolbar mt"><b>Kis tarike se bhejna hai?</b><div class="seg" id="waMode"><button data-m="getgabs_api"' + (mode === 'getgabs_api' ? ' class="on"' : '') + '>Getgabs API (direct)</button><button data-m="sheet"' + (mode === 'sheet' ? ' class="on"' : '') + '>Google Sheet</button></div>' +
        (mode !== active && !cfg._missing ? '<span class="pill amber">Abhi chalu: ' + (active === 'getgabs_api' ? 'Getgabs API' : 'Google Sheet') + '</span>' : '') + '</div><div id="waBody"></div>' +
        '<div class="grid g2 mt"><div class="card"><div class="hd"><h3>CRM keys</h3></div><div class="bd"><p class="muted" style="margin-top:0">Ye keys public mat karna.</p><b>Bridge key</b> (Google Sheet)' + codeBox(c.bridge_key) + '<div class="sp"></div><b>Webhook key</b> (calls / lead forms)' + codeBox(c.webhook_key) + '</div></div>' +
        '<div class="card"><div class="hd"><h3>Facebook / Instagram / Google lead forms</h3></div><div class="bd"><p style="margin-top:0">Make / Pabbly / Zapier: "Lead aaye to HTTP POST"</p><b>URL</b>' + codeBox(rpcUrl('capture_lead')) + '<div class="sp"></div><b>Headers</b>' + codeBox('apikey: ' + (CFG.SUPABASE_KEY || '') + '\nContent-Type: application/json') + '<div class="sp"></div><b>Body</b>' +
        codeBox('{"p_key":"' + c.webhook_key + '","p_mobile":"{{phone}}","p_name":"{{full_name}}","p_source":"facebook","p_campaign":"{{campaign_name}}","p_branch":"Indore"}') + '</div></div></div>';
      $('#waMode').onclick = function (e) { var b = e.target.closest('button'); if (b) { S.sub.waMode = b.dataset.m; setWhatsapp(); } };
      if (mode === 'getgabs_api') waApi(cfg, active); else waSheet(c, active, cfg);
      bindCopy();
    });
  }
  function canEditWa() { return isSuper() || ['owner', 'admin'].indexOf(role()) > -1; }
  function switchProvider(p) {
    return DB.rpc('wa_config_save', { p: { provider: p } }).then(function () { toast(p === 'getgabs_api' ? 'Ab WhatsApp seedha Getgabs API se jayega ✓' : 'Ab WhatsApp Google Sheet se jayega ✓'); S.sub.waMode = p; setWhatsapp(); }).catch(function (e) { toast(errMsg(e), true); });
  }

  /* ---------- direct Getgabs API ---------- */
  function waApi(cfg, active) {
    if (cfg._missing) { $('#waBody').innerHTML = ''; return; }
    var tpl = S.templates.slice().sort(function (a, b) { return Object.keys(WA_SAMPLE).indexOf(a.key) - Object.keys(WA_SAMPLE).indexOf(b.key); });
    var ro = !canEditWa();
    var step = function (n, t, body) { return '<div class="wstep"><div class="wn">' + n + '</div><div class="wb"><h4>' + t + '</h4>' + body + '</div></div>'; };
    $('#waBody').innerHTML = (ro ? '<div class="warn">Sirf owner / admin ye settings badal sakte hain.</div>' : '') +
      (active !== 'getgabs_api' ? '<div class="card"><div class="bd" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:220px"><b>Getgabs API abhi chalu nahi hai.</b><div class="muted">Neeche sab bhar ke Test karo, phir chalu karo. Tab tak messages purane tarike se jayenge.</div></div><button class="btn pri" id="waOnApi"' + (ro ? ' disabled' : '') + '>Getgabs API chalu karo</button></div></div>' : '') +
      '<div class="card mt"><div class="hd"><h3>Getgabs API se direct connect</h3>' + pill(active === 'getgabs_api' ? 'Chalu' : 'Band', active === 'getgabs_api' ? 'green' : '') + '</div><div class="bd">' +
      '<p class="muted" style="margin-top:0">Kaise chalta hai: CRM har minute line wale messages seedha Getgabs API ko bhejta hai — koi Sheet nahi. API key sirf database mein save hoti hai, kisi screen par poori nahi dikhti.</p>' +
      step(1, 'Getgabs API details', '<div class="frow"><div class="fld"><label>API key <span class="req">*</span></label><input class="inp" id="gKey" type="password" autocomplete="off" placeholder="' + esc(cfg.has_key ? 'Save hai (' + cfg.key_hint + ') — badalna ho to nayi paste karo' : 'Getgabs › Settings › Developer Tools › API Keys › copy') + '"' + (ro ? ' disabled' : '') + '><div class="hint">' + (cfg.has_key ? '✓ Key save hai: ' + esc(cfg.key_hint) : 'Getgabs mein 👁 dabake poori key copy karo aur yahan paste karo') + '</div></div>' +
        '<div class="fld"><label>Sender number <span class="req">*</span></label><input class="inp" id="gSender" inputmode="numeric" value="' + esc(cfg.sender || '') + '" placeholder="919876543210"' + (ro ? ' disabled' : '') + '><div class="hint">Aapka WhatsApp Business number jo Getgabs se juda hai (91 ke saath)</div></div></div>' +
        '<div class="frow"><div class="fld"><label>Campaign ID <span class="req">*</span></label><input class="inp" id="gCamp" value="' + esc(cfg.campaign_id || '') + '" placeholder="Getgabs › Campaign Lists › Campaign ID"' + (ro ? ' disabled' : '') + '><div class="hint">Getgabs mein ek campaign banao (WhatsApp Book mein 1 test number) → Campaign Lists se ID copy. API messages ki report isi mein dikhegi.</div></div>' +
        '<div class="fld"><label>Default language code</label><input class="inp" id="gLang" value="' + esc(cfg.lang || 'en') + '" placeholder="en_US"' + (ro ? ' disabled' : '') + '><div class="hint">Template list se language apne aap aati hai; ye sirf backup hai (en, en_US, hi)</div></div></div>' +
        '<details class="adv"><summary>Send Template URL (pehle se bhara hai)</summary><input class="inp mono mt" id="gUrl" value="' + esc(cfg.api_url || 'https://app.getgabs.com/whatsappbusiness/send-templated-message') + '"' + (ro ? ' disabled' : '') + '><div class="hint">Getgabs docs › Send Template Message</div></details>' +
        '<details class="adv"><summary>Advanced: request body (Getgabs docs ke hisaab se badal sakte ho)</summary><p class="muted">Ye placeholders apne aap bhar jayenge: <code>{{api_key}}</code> <code>{{campaign_id}}</code> <code>{{to}}</code> (91 ke saath) <code>{{to10}}</code> <code>{{template}}</code> <code>{{lang}}</code> <code>{{name}}</code> <code>{{1}}</code> <code>{{2}}</code>… aur <code>{{params}}</code> = [{"type":"text","text":"…"}, …], <code>{{params_list}}</code> = ["…","…"]</p>' +
        '<textarea class="inp mono" id="gBody" rows="16"' + (ro ? ' disabled' : '') + '>' + esc(cfg.body_tpl || cfg.default_body) + '</textarea><div class="mt" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" id="gBodyDef"' + (ro ? ' disabled' : '') + '>Default body wapas lao</button></div>' +
        '<label class="lbl mt">Extra headers (JSON)</label><input class="inp mono" id="gHdr" value="' + esc(JSON.stringify(cfg.headers || {})) + '"' + (ro ? ' disabled' : '') + '></details>' +
        '<button class="btn pri mt" id="gSave"' + (ro ? ' disabled' : '') + '>Save</button>') +
      step(2, 'Getgabs ke templates yahan laao', '<p>API key save karke neeche button dabao — Getgabs mein jo bhi templates bane hain (flows wale bhi) sab yahan aa jayenge. Phir har CRM message ke liye apna Getgabs template chuno.</p>' +
        '<details class="adv"><summary>Templates list API (pehle se bhara hai)</summary><div class="frow mt"><div class="fld"><label>Fetch All Templates URL</label><input class="inp mono" id="gTplUrl" value="' + esc(cfg.tpl_url || 'https://app.getgabs.com/partners/api/template/fetchAll') + '"' + (ro ? ' disabled' : '') + '><div class="hint">Getgabs docs › Template Management › Fetch All Templates. Session token CRM khud API key se leta hai.</div></div>' +
        '<div class="fld"><label>Method</label><select class="inp" id="gTplM"' + (ro ? ' disabled' : '') + '><option' + (cfg.tpl_method === 'GET' ? ' selected' : '') + '>GET</option><option' + (cfg.tpl_method !== 'GET' ? ' selected' : '') + '>POST</option></select></div></div></details>' +
        '<button class="btn pri" id="gFetch"' + (ro ? ' disabled' : '') + '>' + ic('download') + 'Getgabs se templates laao</button>' + (cfg.remote_at ? ' <span class="muted">Aakhri baar: ' + esc(ago(cfg.remote_at)) + ' • ' + waRemote(cfg).length + ' templates</span>' : '') + '<div id="gFetchOut" class="mt"></div>' +
        '<div id="gMap" class="mt">' + waMapHtml(tpl, waRemote(cfg), ro) + '</div>') +
      step(3, 'Test karo / kisi ko bhi bhejo', '<p>Koi bhi Getgabs template kisi bhi number par abhi bhejo — Getgabs ka asli jawab turant dikhega. Patient / lead ke page par bhi <b>"Template bhejo"</b> button hai.</p><button class="btn pri" id="gSendAny">' + ic('wa') + 'Template bhejo</button>') +
      (active === 'getgabs_api' ? '<div class="wstep"><div class="wn">✓</div><div class="wb"><h4>Chalu hai</h4><p class="muted">Wapas Sheet par jana ho: <button class="btn sm" id="waOnSheet"' + (ro ? ' disabled' : '') + '>Google Sheet par wapas</button></p></div></div>' :
        step(4, 'Chalu karo', '<p>Test mein WhatsApp aa gaya? To ab chalu karo — iske baad saare confirm, reminder aur follow-up messages seedha API se jayenge (Sheet bridge apne aap ruk jayega).</p><button class="btn pri" id="waOnApi2"' + (ro ? ' disabled' : '') + '>Getgabs API chalu karo</button>')) +
      '</div></div>';
    ['#waOnApi', '#waOnApi2'].forEach(function (s) { var b = $(s); if (b) b.onclick = function () { if (!cfg.has_key) { toast('Pehle API key aur URL save karo', true); return; } switchProvider('getgabs_api'); }; });
    var bs = $('#waOnSheet'); if (bs) bs.onclick = function () { switchProvider('sheet'); };
    if (ro) return;
    $('#gBodyDef').onclick = function () { $('#gBody').value = cfg.default_body; toast('Default body lag gayi — Save dabao'); };
    $('#gSave').onclick = function () {
      var hdr; try { hdr = JSON.parse($('#gHdr').value || '{}'); } catch (e) { toast('Headers sahi JSON nahi hain', true); return; }
      var url = $('#gUrl').value.trim();
      if (url && !/^https:\/\//.test(url)) { toast('URL https:// se shuru hona chahiye', true); return; }
      var p = { api_url: url, sender: $('#gSender').value.trim(), tpl_url: $('#gTplUrl').value.trim(), tpl_method: $('#gTplM').value, campaign_id: $('#gCamp').value.trim(), lang: $('#gLang').value.trim() || 'en', body_tpl: $('#gBody').value, headers: hdr };
      var k = $('#gKey').value.trim(); if (k) p.api_key = k;
      var b = this; b.disabled = true;
      DB.rpc('wa_config_save', { p: p }).then(function () { toast('Getgabs settings save ✓'); setWhatsapp(); }).catch(function (e) { b.disabled = false; toast(errMsg(e), true); });
    };
    waMapBind(waRemote(cfg)); waGalleryBind($('#gMap'), waRemote(cfg), function () { setWhatsapp(); });
    $('#gSendAny').onclick = function () { waSendDrawer({}); };
    $('#gFetch').onclick = function () {
      var url = $('#gTplUrl').value.trim(), btn = this;
      if (!/^https:\/\//.test(url)) { toast('Templates list URL (https://…) daalo', true); return; }
      if (!cfg.has_key && !$('#gKey').value.trim()) { toast('Pehle API key daalo', true); return; }
      var p = { tpl_url: url, tpl_method: $('#gTplM').value }; var k = $('#gKey').value.trim(); if (k) p.api_key = k;
      DB.rpc('wa_config_save', { p: p }).then(function (c2) {
        cfg.has_key = c2.has_key;
        waFetch(btn, function (list, x) {
          if (!list) { $('#gFetchOut').innerHTML = '<div class="warn"><b>Templates samajh nahi aaye' + (x.status ? ' (HTTP ' + x.status + ')' : '') + '.</b> URL / method check karo. Getgabs ka jawab:</div><pre class="code" style="white-space:pre-wrap;max-height:260px;overflow:auto">' + esc((x.content || x.error || '(khaali)').slice(0, 3000)) + '</pre>'; return; }
          cfg.remote_templates = list; cfg.remote_at = new Date().toISOString(); $('#gFetchOut').innerHTML = ''; S.waCfg = null;
          var M2 = waRemote(cfg); $('#gMap').innerHTML = waMapHtml(tpl, M2, ro); waMapBind(M2); waGalleryBind($('#gMap'), M2, function () { setWhatsapp(); });
        });
      }).catch(function (e) { toast(errMsg(e), true); });
    };
  }

  /* ---------- Google Sheet bridge ---------- */
  function waSheet(c, active, cfg) {
    var tpl = S.templates.slice().sort(function (a, b) { return Object.keys(WA_SAMPLE).indexOf(a.key) - Object.keys(WA_SAMPLE).indexOf(b.key); });
    var step = function (n, t, body) { return '<div class="wstep"><div class="wn">' + n + '</div><div class="wb"><h4>' + t + '</h4>' + body + '</div></div>'; };
    $('#waBody').innerHTML = (active === 'getgabs_api' ? '<div class="card"><div class="bd" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:220px"><b>Abhi Getgabs API chalu hai.</b><div class="muted">Sheet bridge tab tak kuch nahi uthayega jab tak aap wapas Sheet par switch nahi karte.</div></div><button class="btn" id="waOnSheet2"' + (canEditWa() ? '' : ' disabled') + '>Google Sheet par switch karo</button></div></div>' : '') +
      '<div class="card mt"><div class="hd"><h3>Google Sheet se connect (Getgabs "New row" automation)</h3>' + pill(active === 'sheet' ? 'Chalu' : 'Band', active === 'sheet' ? 'green' : '') + '</div><div class="bd">' +
      '<p class="muted" style="margin-top:0">CRM message line mein lagata hai → Google Sheet ke tab mein har minute nayi row → Getgabs ki "New row" automation template bhejti hai.</p>' +
      step(1, 'Google Sheet banao', '<p>Naya Google Sheet kholo (naam: <b>' + esc(c.name) + ' WhatsApp</b>), wahi Google account jo Getgabs se juda hai.</p><a class="btn sm" target="_blank" rel="noopener" href="https://sheets.new">Naya Sheet kholo</a>') +
      step(2, 'Code paste karo (keys pehle se bhari hain)', '<p><b>Extensions → Apps Script</b> → purana code hatao → ye paste → Save.</p><button class="btn pri sm" id="waCode">' + ic('copy') + 'Pura code copy karo</button> <span class="muted" id="waCodeMsg"></span>') +
      step(3, '"setupBridge" Run karo', '<p>Dropdown mein <b>setupBridge</b> → <b>Run</b> → Allow. Har template ka tab ban jayega, har 1 minute chalega.</p>') +
      step(4, 'Getgabs mein har tab ki automation', '<p>Google Sheet → New row. Number column: <b>Phone with 91</b>. Tab naam aur variables neeche hain.</p><div class="tplgrid">' +
        tpl.map(function (t) { var s = WA_SAMPLE[t.key]; return '<div class="tplc"><div class="tplh"><b>' + esc(t.name) + '</b></div><div class="muted" style="font-size:12.5px">Tab: <b>' + esc(t.sheet_tab || '') + '</b></div>' + (s ? '<div class="wabub">' + esc(s[0]).replace(/\n/g, '<br>') + '</div><div class="map">' + s[1].map(function (k, i) { return '<span><b>{{' + (i + 1) + '}}</b> → ' + WA_COLS[k] + '</span>'; }).join('') + '</div><button class="btn sm" data-copy="' + esc(s[0]) + '">' + ic('copy') + 'Text copy</button>' : '') + '</div>'; }).join('') + '</div>') +
      '</div></div>';
    var b2 = $('#waOnSheet2'); if (b2) b2.onclick = function () { switchProvider('sheet'); };
    $('#waCode').onclick = function () {
      var b = this; b.disabled = true;
      bridgeCode(c).then(function (code) { copy(code); $('#waCodeMsg').textContent = 'Copy ho gaya — Apps Script mein paste karo'; }).catch(function (e) { toast(errMsg(e), true); }).then(function () { b.disabled = false; });
    };
    bindCopy();
  }
  function setExport() {
    var items = [['leads', 'Leads'], ['patients', 'Patients'], ['appointments', 'Appointments'], ['followups', 'Follow-ups'], ['message_queue', 'WhatsApp messages']];
    $('#sBody').innerHTML = '<div class="card"><div class="hd"><h3>Excel / CSV export</h3></div><div class="bd"><div class="frow" style="margin-bottom:12px"><div class="fld"><label>From</label><input type="date" class="inp" id="eFrom" value="' + addDays(today(), -30) + '"></div><div class="fld"><label>To</label><input type="date" class="inp" id="eTo" value="' + today() + '"></div></div>' +
      '<div class="chips">' + items.map(function (x) { return '<button class="btn" data-e="' + x[0] + '">' + ic('download') + x[1] + '</button>'; }).join('') + '</div><p class="muted">Branch filter (upar) bhi lagta hai. File Excel mein seedha khulti hai.</p></div></div>';
    $$('[data-e]').forEach(function (b) {
      b.onclick = function () {
        var t = b.dataset.e, from = dayStart($('#eFrom').value), to = dayStart(addDays($('#eTo').value, 1));
        var col = t === 'appointments' ? 'starts_at' : 'created_at', q = { eq: { clinic_id: S.clinic.id }, gte: {}, lt: {}, order: [col], limit: 10000 };
        q.gte[col] = from; q.lt[col] = to;
        if (t !== 'message_queue') bq(q);
        if (t === 'appointments' || t === 'followups') q.join = { patient: ['patients', 'patient_id'] };
        DB.sel(t, q).then(function (rows) {
          var cols = { leads: ['created_at', 'name', 'mobile', 'source', 'campaign', 'stage', 'contacts', 'branch', 'notes'], patients: ['code', 'name', 'mobile', 'gender', 'age', 'city', 'branch', 'source', 'created_at', 'notes'],
            appointments: ['starts_at', 'patient', 'mobile', 'branch', 'doctor', 'status', 'reason'], followups: ['due_date', 'patient', 'mobile', 'every_days', 'status', 'branch', 'note'], message_queue: ['created_at', 'template_key', 'to_name', 'to_mobile', 'status', 'sent_at', 'error'] }[t];
          exportCsv(t, rows, cols);
        }).catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }
  function exportCsv(name, rows, cols) {
    function val(r, c) {
      if (c === 'branch') return bName(r.branch_id); if (c === 'doctor') return dName(r.doctor_id);
      if (c === 'patient') return r.patient ? r.patient.name : ''; if (c === 'mobile' && r.patient && !r.mobile) return r.patient.mobile;
      var v = r[c]; if (v && /_at$/.test(c)) return fmtDate(v) + ' ' + fmtTime(v); if (c === 'source') return srcName(v); if (c === 'stage') return stage(v)[1]; return v == null ? '' : v;
    }
    var csv = [cols.join(',')].concat(rows.map(function (r) { return cols.map(function (c) { var s = String(val(r, c)); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','); })).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })); a.download = name + '_' + today() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
    toast(rows.length + ' rows download ✓');
  }

  /* =====================================================================
     ZETA ADMIN (super admin only)
     ===================================================================== */
  function viewAdmin() {
    var since = dayStart(addDays(today(), -29));
    return Promise.all([
      DB.sel('clinics', { order: ['created_at', false], limit: 2000 }),
      DB.sel('profiles', { limit: 5000 }),
      DB.sel('invites', { limit: 5000 }),
      DB.sel('branches', { limit: 5000 }),
      DB.sel('leads', { gte: { created_at: since }, limit: 20000 }),
      DB.sel('patients', { gte: { created_at: since }, limit: 20000 }),
      DB.sel('message_queue', { gte: { created_at: since }, eq: { status: 'sent' }, limit: 50000 })
    ]).then(function (r) {
      var C = r[0], P = r[1], INV = r[2], BR = r[3], L = r[4], PT = r[5], MQ = r[6], t = today();
      function cnt(list, cid) { return list.filter(function (x) { return x.clinic_id === cid; }).length; }
      var soon = C.filter(function (c) { return c.licence_until && c.licence_until >= t && c.licence_until <= addDays(t, 7); });
      var q = (S.sub.aq || '').toLowerCase();
      var rows = C.filter(function (c) {
        var owner = P.filter(function (p) { return p.clinic_id === c.id && (p.role === 'owner' || p.role === 'superadmin'); })[0] || INV.filter(function (i) { return i.clinic_id === c.id && i.role === 'owner'; })[0];
        c._owner = owner; if (!q) return true;
        return [c.name, c.city, c.phone, owner && owner.email].join(' ').toLowerCase().indexOf(q) > -1;
      });
      $('#view').innerHTML = '<div class="grid g4">' + kpi('Total clients', C.length, 'Saare clinics') + kpi('Active', C.filter(function (c) { return c.active; }).length, C.filter(function (c) { return !c.active; }).length + ' band', 'var(--green)') +
        kpi('Licence khatam hone wale', soon.length, 'Agle 7 din mein', 'var(--amber)') + kpi('Leads (30 din)', L.length, PT.length + ' naye patients • ' + MQ.length + ' WhatsApp', 'var(--violet)') + '</div><div class="sp"></div>' +
        '<div class="toolbar"><div class="search grow">' + ic('search') + '<input class="inp" id="aq" placeholder="Clinic, city ya owner email" value="' + esc(S.sub.aq || '') + '"></div><button class="btn pri" id="aNew">' + ic('plus') + 'Naya client</button></div>' +
        '<div class="card"><div class="hd"><h3>Clients (' + rows.length + ')</h3></div><div class="tblwrap"><table class="tbl"><thead><tr><th>Clinic</th><th>Owner</th><th>Usage (30 din)</th><th>Plan</th><th>Licence till</th><th>Active</th><th></th></tr></thead><tbody>' +
        (rows.length ? rows.map(function (c) {
          var o = c._owner, users = cnt(P, c.id), pend = cnt(INV, c.id), exp = c.licence_until && c.licence_until < t;
          return '<tr data-c="' + c.id + '"><td><b>' + esc(c.name) + '</b>' + (c.id === (S.me.profile || {}).clinic_id ? ' ' + pill('Aapka', 'teal') : '') + '<br><span class="muted">' + esc([c.city, c.phone, cnt(BR, c.id) + ' branch', 'Since ' + fmtDate(c.created_at)].filter(Boolean).join(' • ')) + '</span></td>' +
            '<td>' + (o ? esc(o.full_name || '') + '<br><span class="muted">' + esc(o.email || '') + (o.user_id ? '' : ' • signup baaki') + '</span>' : '<span class="muted">—</span>') + '<br><span class="muted">' + users + ' users' + (pend ? ', ' + pend + ' invite' : '') + '</span></td>' +
            '<td>' + cnt(L, c.id) + ' leads<br><span class="muted">' + cnt(PT, c.id) + ' patients • ' + cnt(MQ, c.id) + ' WhatsApp</span></td>' +
            '<td><select class="inp" data-k="plan" style="width:auto">' + ['starter', 'pro', 'advanced', 'hospital'].map(function (p) { return '<option' + (p === c.plan ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></td>' +
            '<td><input type="date" class="inp" data-k="licence_until" value="' + esc(c.licence_until || '') + '" style="width:auto">' + (exp ? '<br>' + pill('Khatam', 'red') : '') + '</td>' +
            '<td><label class="sw"><input type="checkbox" data-k="active"' + (c.active ? ' checked' : '') + '><span></span></label></td>' +
            '<td><button class="btn sm" data-open="' + c.id + '">CRM kholo</button></td></tr>';
        }).join('') : '<tr><td colspan="7" class="empty">Koi client nahi</td></tr>') + '</tbody></table></div></div>' +
        '<p class="muted">Switch OFF karte hi ya licence date nikalte hi us clinic ke saare users ka login band. "CRM kholo" se aap kisi bhi client ka CRM dekh / sambhaal sakte ho.</p>';
      $('#aq').oninput = debounce(function (e) { S.sub.aq = e.target.value; viewAdmin(); }, 350);
      $('#aNew').onclick = adminNewClient;
      $$('tr[data-c] [data-k]').forEach(function (el) {
        el.onchange = function () {
          var id = el.closest('tr').dataset.c, k = el.dataset.k, p = {}; p[k] = el.type === 'checkbox' ? el.checked : (el.value || null);
          DB.upd('clinics', id, p).then(function () { toast('Save ✓'); }).catch(function (e) { toast(errMsg(e), true); });
        };
      });
      $$('[data-open]').forEach(function (b) {
        b.onclick = function () {
          var id = b.dataset.open, own = (S.me.profile || {}).clinic_id;
          try { if (id === own) localStorage.removeItem('zeta_view_clinic'); else localStorage.setItem('zeta_view_clinic', id); } catch (e) {}
          location.hash = '#/dashboard'; location.reload();
        };
      });
    });
  }
  function adminNewClient() {
    var fields = [
      { k: 'name', l: 'Clinic ka naam', t: 'text', req: true, ph: 'Jaise: Mishra Dental Clinic' },
      { k: 'phone', l: 'Clinic phone', t: 'tel' },
      { k: 'city', l: 'City', t: 'text' },
      { k: 'plan', l: 'Plan', t: 'chips', req: true, opts: [['starter', 'Starter'], ['pro', 'Pro'], ['advanced', 'Advanced'], ['hospital', 'Hospital']], def: 'starter' },
      { k: 'licence', l: 'Licence kab tak (khaali = hamesha)', t: 'date' },
      { k: 'owner_name', l: 'Owner / doctor ka naam', t: 'text', req: true },
      { k: 'owner_email', l: 'Owner ka email (isi se wo login karega)', t: 'email', req: true },
      { k: 'b1', l: 'Branch 1 ka naam', t: 'text', req: true, ph: 'Jaise: Bhopal - MP Nagar' }, { k: 'm1', l: 'Branch 1 Google Maps link', t: 'text' },
      { k: 'b2', l: 'Branch 2 (optional)', t: 'text' }, { k: 'm2', l: 'Branch 2 Maps link', t: 'text' },
      { k: 'b3', l: 'Branch 3 (optional)', t: 'text' }, { k: 'm3', l: 'Branch 3 Maps link', t: 'text' }
    ];
    formDrawer('Naya client add karo', fields, null, function (v) {
      var br = [[v.b1, v.m1], [v.b2, v.m2], [v.b3, v.m3]].filter(function (x) { return x[0]; }).map(function (x) { return { name: x[0], map_link: x[1] || null }; });
      return DB.rpc('admin_create_clinic', { p_name: v.name, p_phone: v.phone || null, p_city: v.city || null, p_plan: v.plan, p_owner_email: v.owner_email, p_owner_name: v.owner_name, p_branches: br, p_doctor: v.owner_name })
        .then(function (cid) { return v.licence ? DB.upd('clinics', cid, { licence_until: v.licence }) : null; })
        .then(function () {
          viewAdmin();
          openDrawer('Client ban gaya ✓', '<div class="info">Ab <b>' + esc(v.owner_name) + '</b> ko app ka link bhejo. Wo <b>' + esc(v.owner_email) + '</b> se "Account banao" karenge to seedha apne clinic mein pahunch jayenge.</div>' +
            '<div class="sp"></div>' + codeBox('Namaste ' + v.owner_name + ' ji, aapka Zeta Clinic CRM ready hai.\nLink: ' + location.origin + location.pathname + '\n"Account banao" par click karke isi email se account banayein: ' + v.owner_email), '');
          bindCopy();
          return false;
        });
    });
  }

  /* =====================================================================
     AUTH + ONBOARDING
     ===================================================================== */
  function authView(mode) {
    mode = mode || 'login';
    document.body.innerHTML = '<div class="auth"><div class="box"><div class="mk">Z</div><h1>' + (mode === 'login' ? 'Login karein' : mode === 'signup' ? 'Account banao' : 'Password reset') + '</h1><p>' + esc(CFG.APP_NAME || 'Zeta Clinic CRM') + '</p>' +
      (mode === 'signup' ? '<div class="fld"><label>Aapka naam</label><input class="inp" id="aName"></div>' : '') +
      '<div class="fld"><label>Email</label><input class="inp" id="aEmail" type="email" autocomplete="email"></div>' +
      (mode !== 'reset' ? '<div class="fld"><label>Password</label><input class="inp" id="aPw" type="password" autocomplete="' + (mode === 'login' ? 'current-password' : 'new-password') + '"></div>' : '') +
      '<button class="btn pri" id="aGo" style="width:100%;padding:11px">' + (mode === 'login' ? 'Login' : mode === 'signup' ? 'Account banao' : 'Reset link bhejo') + '</button>' +
      '<div class="sw2">' + (mode === 'login' ? 'Naya clinic / staff? <a href="javascript:void 0" id="aSw">Account banao</a><br><a href="javascript:void 0" id="aRs">Password bhool gaye?</a>' : '<a href="javascript:void 0" id="aSw">Login par wapas</a>') + '</div>' +
      (DB.demo ? '<div class="info mt">Demo mode: koi bhi email / password chalega.</div>' : '') + '</div></div><div class="toast" id="toast"></div>';
    $('#aSw').onclick = function () { authView(mode === 'login' ? 'signup' : 'login'); };
    var rs = $('#aRs'); if (rs) rs.onclick = function () { authView('reset'); };
    $('#aGo').onclick = function () {
      var e = $('#aEmail').value.trim(), p = $('#aPw') ? $('#aPw').value : '', b = $('#aGo');
      if (!e || (mode !== 'reset' && p.length < 6)) return toast(mode === 'reset' ? 'Email daalo' : 'Email aur kam se kam 6 akshar ka password daalo', true);
      b.disabled = true;
      var job = mode === 'login' ? DB.signIn(e, p) : mode === 'signup' ? DB.signUp(e, p, $('#aName').value.trim()) : DB.resetPw(e);
      job.then(function (r) {
        if (mode === 'reset') { toast('Reset link email par bheja ✓'); b.disabled = false; return; }
        if (mode === 'signup' && r && !r.session && !DB.demo) { toast('Account bana ✓ Email confirm karke login karein'); authView('login'); return; }
        boot();
      }).catch(function (er) { b.disabled = false; toast(errMsg(er), true); });
    };
    document.onkeydown = function (ev) { if (ev.key === 'Enter' && $('#aGo')) $('#aGo').click(); };
  }
  function onboarding() {
    document.body.innerHTML = '<div class="auth"><div class="box" style="width:min(560px,100%)"><div class="mk">Z</div><h1>Apna clinic set karein</h1><p>Ek baar ki setup. Baad mein Settings se badal sakte ho.</p>' +
      '<div class="fld"><label>Clinic ka naam <span class="req">*</span></label><input class="inp" id="oName" placeholder="Jaise: Dr. A K Patidar Clinic"></div><div class="frow"><div class="fld"><label>Phone</label><input class="inp" id="oPhone" inputmode="numeric"></div><div class="fld"><label>City</label><input class="inp" id="oCity"></div></div>' +
      '<div class="fld"><label>Main doctor ka naam</label><input class="inp" id="oDoc"></div><label style="font-size:12.5px;font-weight:650">Branches</label><div id="oBr" class="mt"></div><button class="btn sm" id="oAdd">' + ic('plus') + 'Branch add</button>' +
      '<div class="sp"></div><button class="btn pri" id="oGo" style="width:100%;padding:11px">Clinic banao</button><div class="sw2"><a href="javascript:void 0" id="oOut">Logout</a></div></div></div><div class="toast" id="toast"></div>';
    function addRow() { var d = document.createElement('div'); d.className = 'brow'; d.innerHTML = '<input class="inp bn" placeholder="Branch ka naam"><input class="inp bm" placeholder="Google Maps link"><button class="iconbtn" type="button">' + ic('x') + '</button>'; d.querySelector('button').onclick = function () { d.remove(); }; $('#oBr').appendChild(d); }
    addRow();
    $('#oAdd').onclick = addRow;
    $('#oOut').onclick = function () { DB.signOut().then(function () { location.reload(); }); };
    $('#oGo').onclick = function () {
      var n = $('#oName').value.trim(); if (!n) return toast('Clinic ka naam daalo', true);
      var br = $$('#oBr .brow').map(function (r) { return { name: r.querySelector('.bn').value.trim(), map_link: r.querySelector('.bm').value.trim() }; }).filter(function (x) { return x.name; });
      $('#oGo').disabled = true;
      DB.rpc('create_my_clinic', { p_name: n, p_phone: cleanMob($('#oPhone').value), p_city: $('#oCity').value.trim(), p_branches: br, p_doctor: $('#oDoc').value.trim() })
        .then(function () { toast('Clinic ban gaya ✓'); boot(); }).catch(function (e) { $('#oGo').disabled = false; toast(errMsg(e), true); });
    };
  }
  function blocked(msg) {
    document.body.innerHTML = '<div class="auth"><div class="box" style="text-align:center"><div class="mk" style="margin:0 auto 14px">Z</div><h1>Service abhi band hai</h1><p>' + esc(msg) + '</p><button class="btn" id="bOut">Logout</button></div></div>';
    $('#bOut').onclick = function () { DB.signOut().then(function () { location.reload(); }); };
  }

  function boot() {
    document.onkeydown = null;
    document.body.innerHTML = '<div class="loader" style="min-height:100vh;align-items:center"><div class="spin"></div></div>';
    DB.session().then(function (s) {
      if (!s) return authView('login');
      return DB.me().then(function (m) {
        if (!m) return authView('login');
        S.me = m; S.profile = m.profile || { role: 'owner' }; S.clinic = m.clinic; S.viewing = null;
        if (!S.clinic) {
          if (S.profile.role === 'superadmin') { S.clinic = { id: null, name: 'Zeta Admin', settings: {} }; }
          else return onboarding();
        }
        var exp = S.clinic.licence_until && S.clinic.licence_until < today();
        if (S.clinic.id && (S.clinic.active === false || exp) && !isSuper()) return blocked(exp ? 'Aapka licence ' + fmtDate(S.clinic.licence_until) + ' ko khatam ho gaya. Zeta AI Automations se sampark karein.' : 'Aapka account abhi band hai. Zeta AI Automations se sampark karein.');
        var vid = null; try { vid = localStorage.getItem('zeta_view_clinic'); } catch (e) {}
        var pre = isSuper() && vid && vid !== S.clinic.id ? DB.sel('clinics', { eq: { id: vid } }).then(function (r) { if (r[0]) { S.clinic = r[0]; S.viewing = r[0].id; } }) : Promise.resolve();
        return pre.then(function () { return S.clinic.id ? reloadRefs() : null; }).then(function () {
          if (S.branch !== 'all' && !by(S.branches, S.branch)) S.branch = 'all';
          shell();
          if (isSuper() && !S.clinic.id) { location.href = 'admin.html'; return; }
          loadAnnouncement();
          window.onhashchange = route; route();
        });
      });
    }).catch(function (e) { document.body.innerHTML = '<div class="auth"><div class="box"><h1>Connect nahi hua</h1><p>' + esc(errMsg(e)) + '</p><button class="btn pri" onclick="location.reload()">Dobara try karo</button></div></div>'; });
  }

  DB.onAuth(function (ev) {
    if (ev !== 'PASSWORD_RECOVERY') return;
    var p = prompt('Naya password daalo (kam se kam 6 akshar)');
    if (p && p.length >= 6) DB.updatePw(p).then(function () { alert('Password badal gaya ✓'); location.hash = ''; location.reload(); }).catch(function (e) { alert(errMsg(e)); });
  });
  boot();
})();
