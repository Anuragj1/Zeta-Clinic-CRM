/* =====================================================================
   Zeta Admin - super admin panel (admin.html)
   Clients, users, payments & licence, system health, announcements, audit log.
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
  function ymd(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return ymd(); }
  function addDays(s, n) { var p = s.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]); d.setDate(d.getDate() + n); return ymd(d); }
  function fmtDate(s) { if (!s) return ''; var d = String(s).length === 10 ? new Date(s + 'T00:00:00') : new Date(s); return pad(d.getDate()) + '-' + MON[d.getMonth()] + '-' + d.getFullYear(); }
  function fmtDT(s) { if (!s) return ''; var d = new Date(s), h = d.getHours(); return fmtDate(s) + ' ' + pad(h % 12 || 12) + ':' + pad(d.getMinutes()) + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function ago(iso) { if (!iso) return 'kabhi nahi'; var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); if (m < 1) return 'abhi'; if (m < 60) return m + ' min pehle'; var h = Math.round(m / 60); if (h < 24) return h + ' ghante pehle'; var d = Math.round(h / 24); return d + ' din pehle'; }
  function money(n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); }
  function daysLeft(s) { if (!s) return null; return Math.round((new Date(s + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000); }
  function toast(msg, bad) { var t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, 2800); }
  function errMsg(e) { return (e && e.message) || String(e); }
  function debounce(fn, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }
  function initials(n) { var p = String(n || '?').replace(/[^A-Za-z0-9\s]/g, ' ').trim().split(/\s+/); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase(); }
  function pill(t, c) { return '<span class="pill ' + (c || '') + '">' + esc(t) + '</span>'; }
  function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('Copy ho gaya ✓'); }, function () { prompt('Copy karein:', t); }); }
  var I = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>', clinic: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M10 9h4M12 7v4"/><path d="M9 21v-5h6v5"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.6c1.8.7 3 2.5 3.5 5.4"/>',
    rupee: '<path d="M6 4h12M6 9h12M14 4c3 0 4 2.5 4 5s-2 5-6 5H6l9 7"/>', pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>', mega: '<path d="M3 11v2a1 1 0 0 0 1 1h3l6 5V5L7 10H4a1 1 0 0 0-1 1z"/><path d="M17 9a4 4 0 0 1 0 6"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>', crm: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4v16"/>', more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>'
  };
  function ic(n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (I[n] || '') + '</svg>'; }
  var ROLES = [['owner', 'Owner'], ['admin', 'Admin'], ['doctor', 'Doctor'], ['reception', 'Reception'], ['telecaller', 'Telecaller'], ['superadmin', 'Zeta Super Admin']];
  function roleName(r) { return (ROLES.filter(function (x) { return x[0] === r; })[0] || [r, r])[1]; }
  var PLANS = [['starter', 'Starter'], ['pro', 'Pro'], ['advanced', 'Advanced'], ['hospital', 'Hospital']];
  function kpi(l, v, s, c) { return '<div class="card kpi"><div class="l"><span class="dot" style="background:' + (c || 'var(--brand)') + '"></span>' + esc(l) + '</div><div class="v">' + v + '</div><div class="s">' + (s || '') + '</div></div>'; }
  function codeBox(t) { return '<div class="code"><button class="btn sm copy" data-copy="' + esc(t) + '">' + ic('copy') + 'Copy</button>' + esc(t) + '</div>'; }
  function bindCopy() { $$('[data-copy]').forEach(function (b) { b.onclick = function () { copy(b.dataset.copy); }; }); }
  function crmUrl() { return location.origin + location.pathname.replace(/admin\.html$/, ''); }

  /* status of a clinic for badges */
  function cStatus(c) {
    var d = daysLeft(c.licence_until);
    if (!c.active) return ['Band (suspended)', 'red', 'off'];
    if (d !== null && d < 0) return ['Licence khatam', 'red', 'expired'];
    if (d !== null && d <= 7) return ['Licence ' + d + ' din', 'amber', 'expiring'];
    return ['Active', 'green', 'active'];
  }

  /* ---------------------------- state ---------------------------- */
  var S = { me: null, page: 'overview', clinics: [], users: [], sub: {} };

  /* ---------------------------- drawer + forms ---------------------------- */
  function openDrawer(title, body, foot) {
    $('#dTitle').textContent = title; $('#dBody').innerHTML = body; $('#dFoot').innerHTML = foot || ''; $('#dFoot').style.display = foot ? '' : 'none';
    $('#ov').classList.add('open'); $('#drawer').classList.add('open'); $('#dBody').scrollTop = 0;
  }
  function closeDrawer() { $('#ov').classList.remove('open'); $('#drawer').classList.remove('open'); }
  function fieldHtml(f, v) {
    v = v == null ? '' : v; var id = 'f_' + f.k, ctl;
    if (f.t === 'textarea') ctl = '<textarea class="inp" id="' + id + '" placeholder="' + esc(f.ph || '') + '">' + esc(v) + '</textarea>';
    else if (f.t === 'select') ctl = '<select class="inp" id="' + id + '"><option value="">' + esc(f.ph || '— Chunein —') + '</option>' + f.opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
    else if (f.t === 'chips') ctl = '<div class="chips" id="' + id + '" data-v="' + esc(v) + '">' + f.opts.map(function (o) { return '<button type="button" class="chip' + (String(o[0]) === String(v) ? ' on' : '') + '" data-v="' + esc(o[0]) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>';
    else if (f.t === 'switch') ctl = '<label class="sw"><input type="checkbox" id="' + id + '"' + (v ? ' checked' : '') + '><span></span></label>';
    else ctl = '<input class="inp" id="' + id + '" type="' + (f.t || 'text') + '" value="' + esc(v) + '" placeholder="' + esc(f.ph || '') + '" autocomplete="off">';
    return '<div class="fld" id="w_' + f.k + '"><label for="' + id + '">' + esc(f.l) + (f.req ? ' <span class="req">*</span>' : '') + '</label>' + ctl + (f.hint ? '<div class="hint">' + f.hint + '</div>' : '') + '<div class="msg">Ye zaroori hai</div></div>';
  }
  function readForm(fields) {
    var o = {}; fields.forEach(function (f) { var el = $('#f_' + f.k); if (!el) return; o[f.k] = f.t === 'chips' ? (el.dataset.v || '') : f.t === 'switch' ? el.checked : el.value.trim(); }); return o;
  }
  function bindForm(fields, onChange) {
    fields.forEach(function (f) {
      var el = $('#f_' + f.k); if (!el) return;
      if (f.t === 'chips') el.onclick = function (e) { var c = e.target.closest('.chip'); if (!c) return; el.dataset.v = c.dataset.v; $$('.chip', el).forEach(function (x) { x.classList.toggle('on', x === c); }); if (onChange) onChange(readForm(fields)); };
      else el.addEventListener('change', function () { $('#w_' + f.k).classList.remove('err'); if (onChange) onChange(readForm(fields)); });
    });
    if (onChange) onChange(readForm(fields));
  }
  function validate(fields) {
    var v = readForm(fields), bad = null;
    fields.forEach(function (f) { var w = $('#w_' + f.k); if (!w || w.classList.contains('hide')) return; var ok = !(f.req && (v[f.k] === '' || v[f.k] == null)); w.classList.toggle('err', !ok); if (!ok && !bad) bad = w; });
    if (bad) { bad.scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('Zaroori fields bharein', true); return null; }
    return v;
  }
  function formDrawer(title, fields, vals, onSave, saveLabel, onChange) {
    openDrawer(title, '<form onsubmit="return false">' + fields.map(function (f) { return fieldHtml(f, (vals || {})[f.k] !== undefined ? vals[f.k] : (f.def !== undefined ? f.def : '')); }).join('') + '</form>',
      '<button class="btn" id="fCancel">Cancel</button><button class="btn pri" id="fSave">' + (saveLabel || 'Save') + '</button>');
    bindForm(fields, onChange);
    $('#fCancel').onclick = closeDrawer;
    $('#fSave').onclick = function () {
      var v = validate(fields); if (!v) return; var b = $('#fSave'), l = b.textContent; b.disabled = true; b.textContent = 'Saving…';
      Promise.resolve().then(function () { return onSave(v); }).then(function (keep) { if (keep !== false) closeDrawer(); }).catch(function (e) { toast(errMsg(e), true); }).then(function () { b.disabled = false; b.textContent = l; });
    };
  }
  function confirmDanger(title, html, word, btn, fn) {
    openDrawer(title, '<div class="warn" style="background:var(--red-soft);color:#7c2d12">' + html + '</div><div class="fld mt"><label>Confirm ke liye likhein: <b>' + esc(word) + '</b></label><input class="inp" id="cWord" autocomplete="off"></div><div id="cExtra"></div>',
      '<button class="btn" id="fCancel">Cancel</button><button class="btn red" id="cGo" disabled>' + esc(btn) + '</button>');
    $('#cWord').oninput = function () { $('#cGo').disabled = $('#cWord').value.trim().toLowerCase() !== String(word).trim().toLowerCase(); };
    $('#fCancel').onclick = closeDrawer;
    $('#cGo').onclick = function () { var b = $('#cGo'); b.disabled = true; Promise.resolve().then(function () { return fn($('#cWord').value.trim()); }).then(closeDrawer).catch(function (e) { b.disabled = false; toast(errMsg(e), true); }); };
  }

  /* ---------------------------- shell ---------------------------- */
  var PAGES = [['overview', 'Overview', 'home'], ['clients', 'Clients', 'clinic'], ['users', 'Users', 'users'], ['payments', 'Payments & licence', 'rupee'], ['health', 'System health', 'pulse'], ['announce', 'Announcement', 'mega'], ['audit', 'Audit log', 'list'], ['admins', 'Super admins', 'shield']];
  var TITLES = { overview: 'Overview', clients: 'Clients', users: 'Users', payments: 'Payments & licence', health: 'System health', announce: 'Announcement', audit: 'Audit log', admins: 'Super admins' };
  function shell() {
    document.body.innerHTML = (DB.demo ? '<div class="demo">Demo mode: sample data.</div>' : '') +
      '<div class="app"><aside class="side"><div class="logo"><div class="mk">Z</div><div><b>Zeta Admin</b><small>Super Admin panel</small></div></div><nav>' +
      PAGES.map(function (p) { return '<a href="#/' + p[0] + '" data-p="' + p[0] + '">' + ic(p[2]) + esc(p[1]) + '</a>'; }).join('') +
      '<div class="sec">Apna clinic</div><a href="' + esc(crmUrl()) + '" id="myCrm">' + ic('crm') + 'Mera CRM kholo</a></nav>' +
      '<div class="me"><b>' + esc(S.me.profile.full_name || S.me.user.email) + '</b><span class="muted">Zeta Super Admin</span><br><button id="logout">Logout</button></div></aside>' +
      '<div class="main"><header class="top"><div style="flex:1;min-width:0"><h1 id="title"></h1><div class="sub" id="subtitle">Zeta AI Automations</div></div><button class="btn" id="refresh">Refresh</button></header><main class="content" id="view"></main></div></div>' +
      '<nav class="bnav">' + [['overview', 'Home', 'home'], ['clients', 'Clients', 'clinic'], ['users', 'Users', 'users'], ['payments', 'Payments', 'rupee'], ['more', 'More', 'more']].map(function (n) { return '<a href="' + (n[0] === 'more' ? 'javascript:void 0' : '#/' + n[0]) + '" data-p="' + n[0] + '">' + ic(n[2]) + '<span>' + n[1] + '</span></a>'; }).join('') + '</nav>' +
      '<div class="ov" id="ov"></div><div class="drawer" id="drawer"><div class="dh"><h2 id="dTitle"></h2><button class="iconbtn" id="dClose">' + ic('x') + '</button></div><div class="db" id="dBody"></div><div class="df" id="dFoot"></div></div><div class="toast" id="toast"></div>';
    $('#logout').onclick = function () { DB.signOut().then(function () { location.reload(); }); };
    $('#myCrm').onclick = function () { try { localStorage.removeItem('zeta_view_clinic'); } catch (e) {} };
    $('#dClose').onclick = closeDrawer; $('#ov').onclick = closeDrawer;
    $('#refresh').onclick = function () { load().then(render); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });
    $('.bnav [data-p="more"]').onclick = function () {
      openDrawer('Aur options', '<div class="card rows">' + PAGES.slice(4).map(function (p) { return '<a class="row" href="#/' + p[0] + '" style="text-decoration:none;color:inherit"><div class="av">' + ic(p[2]) + '</div><div class="mid nm">' + p[1] + '</div></a>'; }).join('') +
        '<a class="row" href="' + esc(crmUrl()) + '" style="text-decoration:none;color:inherit"><div class="av">' + ic('crm') + '</div><div class="mid nm">Mera CRM</div></a><a class="row" href="javascript:void 0" id="mOut" style="text-decoration:none;color:inherit"><div class="av">' + ic('out') + '</div><div class="mid nm">Logout</div></a></div>', '');
      $('#mOut').onclick = function () { DB.signOut().then(function () { location.reload(); }); };
    };
  }
  function route() { closeDrawer(); var p = (location.hash || '').replace(/^#\/?/, '').split('/')[0]; S.page = TITLES[p] ? p : 'overview'; render(); }
  function render() {
    $$('.side nav a[data-p], .bnav a').forEach(function (a) { a.classList.toggle('on', a.dataset.p === S.page); });
    $('#title').textContent = TITLES[S.page];
    $('#view').innerHTML = '<div class="loader"><div class="spin"></div></div>';
    Promise.resolve().then({ overview: pOverview, clients: pClients, users: pUsers, payments: pPayments, health: pHealth, announce: pAnnounce, audit: pAudit, admins: pAdmins }[S.page])
      .catch(function (e) { $('#view').innerHTML = '<div class="card"><div class="empty">Load nahi hua: ' + esc(errMsg(e)) + '<br><br>Kya aapne <b>fix_03_admin_full.sql</b> Supabase mein Run kiya?</div></div>'; });
  }
  function load() { return Promise.all([DB.rpc('admin_overview'), DB.rpc('admin_users')]).then(function (r) { S.clinics = r[0] || []; S.users = r[1] || []; }); }
  function clinicName(id) { var c = S.clinics.filter(function (x) { return x.id === id; })[0]; return c ? c.name : ''; }
  function clinicOpts() { return S.clinics.map(function (c) { return [c.id, c.name]; }); }

  /* =====================================================================
     OVERVIEW
     ===================================================================== */
  function pOverview() {
    var C = S.clinics, U = S.users.filter(function (u) { return !u.pending; }), t = today();
    var act = C.filter(function (c) { return cStatus(c)[2] === 'active' || cStatus(c)[2] === 'expiring'; });
    var mrr = act.reduce(function (s, c) { return s + (Number(c.monthly_fee) || 0); }, 0);
    var sum = function (k) { return C.reduce(function (s, c) { return s + (Number(c[k]) || 0); }, 0); };
    var expiring = C.filter(function (c) { var d = daysLeft(c.licence_until); return c.active && d !== null && d <= 7; }).sort(function (a, b) { return a.licence_until < b.licence_until ? -1 : 1; });
    var alerts = [];
    C.forEach(function (c) {
      if (Number(c.stuck) > 0) alerts.push(['red', c.name + ': ' + c.stuck + ' WhatsApp message 30 min se zyada queue mein atke hain (Sheet bridge chal raha hai?)', c.id]);
      if (Number(c.failed30) > 0) alerts.push(['amber', c.name + ': 30 din mein ' + c.failed30 + ' WhatsApp fail', c.id]);
      if (c.active && Number(c.users) === 0) alerts.push(['amber', c.name + ': abhi tak kisi ne login nahi kiya' + (c.owner_invite ? ' (owner invite: ' + c.owner_invite.email + ')' : ''), c.id]);
    });
    var plans = PLANS.map(function (p) { return [p[1], C.filter(function (c) { return c.plan === p[0]; }).length]; });
    var newC = C.filter(function (c) { return c.created_at >= addDays(t, -29); }).length;
    $('#view').innerHTML = '<div class="grid g4">' +
      kpi('Clients', C.length, act.length + ' active • ' + (C.length - act.length) + ' band / khatam') + kpi('Monthly revenue (MRR)', money(mrr), 'Active clients ki monthly fee', 'var(--green)') +
      kpi('Users', U.length, S.users.filter(function (u) { return u.pending; }).length + ' invite baaki', 'var(--blue)') + kpi('Naye clients (30 din)', newC, '', 'var(--violet)') + '</div><div class="sp"></div>' +
      '<div class="grid g4">' + kpi('Leads (30 din)', sum('leads30'), 'Saare clients', 'var(--fb)') + kpi('Patients', sum('patients'), 'Total', 'var(--brand)') + kpi('Appointments (30 din)', sum('appts30'), '', 'var(--amber)') +
      kpi('WhatsApp bheje (30 din)', sum('sent30'), sum('failed30') ? '<span style="color:var(--red)">' + sum('failed30') + ' fail</span>' : 'Sab theek', 'var(--wa)') + '</div><div class="sp"></div>' +
      '<div class="grid g2"><div class="card"><div class="hd"><h3>Dhyan dena hai (' + alerts.length + ')</h3></div><div class="rows">' +
      (alerts.length ? alerts.slice(0, 12).map(function (a) { return '<div class="row" data-c="' + a[2] + '"><div class="mid" style="white-space:normal">' + pill(a[0] === 'red' ? 'Zaroori' : 'Dekho', a[0]) + ' ' + esc(a[1]) + '</div></div>'; }).join('') : '<div class="empty">Sab theek chal raha hai ✓</div>') + '</div></div>' +
      '<div class="card"><div class="hd"><h3>Licence khatam hone wale (7 din)</h3></div><div class="rows">' +
      (expiring.length ? expiring.map(function (c) { var d = daysLeft(c.licence_until); return '<div class="row" data-c="' + c.id + '"><div class="av">' + esc(initials(c.name)) + '</div><div class="mid"><div class="nm">' + esc(c.name) + '</div><div class="meta">' + esc(fmtDate(c.licence_until) + (c.monthly_fee ? ' • ' + money(c.monthly_fee) + '/mahina' : '')) + '</div></div>' + pill(d < 0 ? 'Khatam' : d + ' din', d < 0 ? 'red' : 'amber') + '</div>'; }).join('') : '<div class="empty">Koi nahi</div>') + '</div></div></div><div class="sp"></div>' +
      '<div class="grid g2"><div class="card"><div class="hd"><h3>Plan-wise clients</h3></div><div class="bd">' + bars(plans) + '</div></div>' +
      '<div class="card"><div class="hd"><h3>Sabse active clients (leads, 30 din)</h3></div><div class="bd">' + bars(C.slice().sort(function (a, b) { return b.leads30 - a.leads30; }).slice(0, 6).map(function (c) { return [c.name, Number(c.leads30) || 0]; })) + '</div></div></div>';
    $$('[data-c]').forEach(function (el) { el.onclick = function () { clientDetail(el.dataset.c); }; });
  }
  function bars(items) {
    if (!items.length) return '<div class="empty">Abhi data nahi</div>';
    var mx = Math.max.apply(null, items.map(function (x) { return x[1]; }).concat([1]));
    return '<div class="bars">' + items.map(function (x) { return '<div class="bar"><div class="t"><span>' + esc(x[0]) + '</span><b>' + x[1] + '</b></div><div class="track"><div class="fill" style="width:' + Math.max(2, x[1] * 100 / mx) + '%"></div></div></div>'; }).join('') + '</div>';
  }

  /* =====================================================================
     CLIENTS
     ===================================================================== */
  function pClients() {
    var f = S.sub.cf || 'all', q = (S.sub.cq || '').toLowerCase(), plan = S.sub.cp || 'all';
    var rows = S.clinics.filter(function (c) {
      var st = cStatus(c)[2];
      if (f !== 'all' && !(f === st || (f === 'band' && (st === 'off' || st === 'expired')))) return false;
      if (plan !== 'all' && c.plan !== plan) return false;
      var o = c.owner || c.owner_invite || {};
      return !q || [c.name, c.city, c.phone, c.contact_person, o.email, o.name].join(' ').toLowerCase().indexOf(q) > -1;
    });
    $('#view').innerHTML = '<div class="toolbar"><div class="search grow">' + ic('search') + '<input class="inp" id="cq" placeholder="Clinic, city, phone ya owner email" value="' + esc(S.sub.cq || '') + '"></div>' +
      '<select class="inp" id="cp" style="width:auto"><option value="all">Saare plans</option>' + PLANS.map(function (p) { return '<option value="' + p[0] + '"' + (plan === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select>' +
      '<button class="btn" id="cExp">' + ic('download') + 'Excel</button><button class="btn pri" id="cNew">' + ic('plus') + 'Naya client</button></div>' +
      '<div class="chips scroll" id="cf" style="margin-bottom:14px">' + [['all', 'Sab'], ['active', 'Active'], ['expiring', 'Licence 7 din mein'], ['band', 'Band / khatam']].map(function (x) { return '<button class="chip' + (f === x[0] ? ' on' : '') + '" data-f="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="card"><div class="hd"><h3>' + rows.length + ' clients</h3></div><div class="rows">' + (rows.length ? rows.map(function (c) {
        var st = cStatus(c), o = c.owner || c.owner_invite;
        return '<div class="row" data-c="' + c.id + '"><div class="av">' + esc(initials(c.name)) + '</div><div class="mid"><div class="nm">' + esc(c.name) + '</div><div class="meta">' +
          esc([c.city, o ? (o.name || '') + ' ' + (o.email || '') + (c.owner ? '' : ' (signup baaki)') : 'Owner nahi', c.branches + ' branch', c.users + ' users', c.leads30 + ' leads/30d'].filter(Boolean).join(' • ')) + '</div></div><div class="right">' +
          pill(PLANS.filter(function (p) { return p[0] === c.plan; }).map(function (p) { return p[1]; })[0] || c.plan, 'teal') + (c.monthly_fee ? pill(money(c.monthly_fee) + '/m') : '') + pill(st[0], st[1]) + '</div></div>';
      }).join('') : '<div class="empty">Koi client nahi mila</div>') + '</div></div>';
    $('#cq').oninput = debounce(function (e) { S.sub.cq = e.target.value; pClients(); $('#cq').focus(); $('#cq').setSelectionRange(99, 99); }, 300);
    $('#cp').onchange = function (e) { S.sub.cp = e.target.value; pClients(); };
    $('#cf').onclick = function (e) { var b = e.target.closest('.chip'); if (b) { S.sub.cf = b.dataset.f; pClients(); } };
    $('#cNew').onclick = newClient;
    $('#cExp').onclick = function () { csv('clients', rows.map(function (c) { var o = c.owner || c.owner_invite || {}; return { Clinic: c.name, City: c.city, Phone: c.phone, Owner: o.name, Email: o.email, Plan: c.plan, 'Monthly fee': c.monthly_fee, 'Licence till': c.licence_until, Status: cStatus(c)[0], Users: c.users, 'Leads 30d': c.leads30, Patients: c.patients, Since: fmtDate(c.created_at) }; })); };
    $$('[data-c]').forEach(function (el) { el.onclick = function () { clientDetail(el.dataset.c); }; });
  }

  function newClient(pre) {
    var fields = [
      { k: 'name', l: 'Clinic ka naam', t: 'text', req: true, ph: 'Jaise: Mishra Dental Clinic' }, { k: 'city', l: 'City', t: 'text' }, { k: 'phone', l: 'Clinic phone', t: 'tel' },
      { k: 'plan', l: 'Plan', t: 'chips', req: true, opts: PLANS, def: 'starter' }, { k: 'fee', l: 'Monthly fee (₹)', t: 'number' },
      { k: 'months', l: 'Licence kitne mahine ka', t: 'chips', opts: [['0', 'Hamesha'], ['1', '1 mahina'], ['3', '3 mahine'], ['6', '6 mahine'], ['12', '1 saal']], def: '1' },
      { k: 'owner_name', l: 'Owner / doctor ka naam', t: 'text', req: true }, { k: 'owner_email', l: 'Owner ka email (isi se login karega)', t: 'email', req: true },
      { k: 'b1', l: 'Branch 1', t: 'text', req: true }, { k: 'm1', l: 'Branch 1 Google Maps link', t: 'text' }, { k: 'b2', l: 'Branch 2 (optional)', t: 'text' }, { k: 'm2', l: 'Branch 2 Maps link', t: 'text' }, { k: 'b3', l: 'Branch 3 (optional)', t: 'text' }, { k: 'm3', l: 'Branch 3 Maps link', t: 'text' }
    ];
    formDrawer('Naya client add karo', fields, pre && pre.owner_email !== undefined ? pre : null, function (v) {
      var br = [[v.b1, v.m1], [v.b2, v.m2], [v.b3, v.m3]].filter(function (x) { return x[0]; }).map(function (x) { return { name: x[0], map_link: x[1] || null }; });
      var cid;
      return DB.rpc('admin_create_clinic', { p_name: v.name, p_phone: v.phone || null, p_city: v.city || null, p_plan: v.plan, p_owner_email: v.owner_email, p_owner_name: v.owner_name, p_branches: br, p_doctor: v.owner_name })
        .then(function (id) { cid = id; return v.fee ? DB.rpc('admin_update_clinic', { p_id: cid, p: { monthly_fee: v.fee, contact_person: v.owner_name } }) : null; })
        .then(function () { return Number(v.months) > 0 ? DB.rpc('admin_extend', { p_id: cid, p_months: Number(v.months) }) : null; })
        .then(load).then(function () {
          render();
          openDrawer('Client ban gaya ✓', '<div class="info">Ab <b>' + esc(v.owner_name) + '</b> ko ye message bhejo. Wo <b>' + esc(v.owner_email) + '</b> se "Account banao" karenge to seedha apne clinic mein pahunch jayenge.</div><div class="sp"></div>' +
            codeBox('Namaste ' + v.owner_name + ' ji, aapka Zeta Clinic CRM ready hai.\nLink: ' + crmUrl() + '\n"Account banao" par click karke isi email se account banayein: ' + v.owner_email), '');
          bindCopy();
          return false;
        });
    }, 'Client banao');
  }

  function clientDetail(id) {
    var c = S.clinics.filter(function (x) { return x.id === id; })[0]; if (!c) return;
    var st = cStatus(c), tab = S.sub.ctab || 'info';
    var users = S.users.filter(function (u) { return u.clinic_id === id; });
    openDrawer(c.name, '<div class="chips" style="margin-bottom:12px">' + pill(st[0], st[1]) + pill(c.plan, 'teal') + (c.monthly_fee ? pill(money(c.monthly_fee) + '/mahina') : '') + '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px"><button class="btn pri" id="cOpen">' + ic('crm') + 'CRM kholo</button><button class="btn" id="cPay">' + ic('rupee') + 'Payment add</button>' +
      [1, 3, 12].map(function (m) { return '<button class="btn sm" data-ext="' + m + '">+' + (m === 12 ? '1 saal' : m + ' mahina') + '</button>'; }).join('') + '</div>' +
      '<div class="tabs" id="cTabs">' + [['info', 'Details'], ['users', 'Users (' + users.length + ')'], ['usage', 'Usage'], ['keys', 'Keys'], ['danger', 'Delete']].map(function (x) { return '<a href="javascript:void 0" data-t="' + x[0] + '"' + (x[0] === tab ? ' class="on"' : '') + '>' + x[1] + '</a>'; }).join('') + '</div><div id="cBody"></div>', '');
    $('#cTabs').onclick = function (e) { var a = e.target.closest('a'); if (a) { S.sub.ctab = a.dataset.t; clientDetail(id); } };
    $('#cOpen').onclick = function () { openCrm(c); };
    $('#cPay').onclick = function () { payForm(c.id); };
    $$('[data-ext]').forEach(function (b) { b.onclick = function () { DB.rpc('admin_extend', { p_id: id, p_months: Number(b.dataset.ext) }).then(function (d) { toast('Licence ' + fmtDate(d) + ' tak ✓'); return load(); }).then(function () { clientDetail(id); render(); }).catch(function (e) { toast(errMsg(e), true); }); }; });
    var box = $('#cBody');
    if (tab === 'info') {
      var fields = [{ k: 'name', l: 'Clinic ka naam', t: 'text', req: true }, { k: 'contact_person', l: 'Contact person', t: 'text' }, { k: 'phone', l: 'Phone', t: 'tel' }, { k: 'city', l: 'City', t: 'text' },
        { k: 'plan', l: 'Plan', t: 'chips', opts: PLANS }, { k: 'monthly_fee', l: 'Monthly fee (₹)', t: 'number' }, { k: 'licence_until', l: 'Licence kab tak (khaali = hamesha)', t: 'date' },
        { k: 'active', l: 'Active (OFF = clinic ka login band)', t: 'switch' }, { k: 'notes', l: 'Notes (sirf aapke liye)', t: 'textarea' }];
      box.innerHTML = fields.map(function (f) { return fieldHtml(f, c[f.k]); }).join('') + '<button class="btn pri" id="cSave">Save</button><p class="muted">Client since ' + esc(fmtDate(c.created_at)) + ' • Last activity: ' + esc(ago(c.last_activity)) + '</p>';
      bindForm(fields);
      $('#cSave').onclick = function () { var v = validate(fields); if (!v) return; DB.rpc('admin_update_clinic', { p_id: id, p: v }).then(function () { toast('Save ✓'); return load(); }).then(function () { render(); clientDetail(id); }).catch(function (e) { toast(errMsg(e), true); }); };
    } else if (tab === 'users') {
      box.innerHTML = '<div class="card rows">' + (users.length ? users.map(userRow).join('') : '<div class="empty">Koi user nahi</div>') + '</div><button class="btn pri mt" id="uAdd">' + ic('plus') + 'Is clinic mein user add karo</button>';
      bindUserRows(box);
      $('#uAdd').onclick = function () { userForm(null, { clinic: id }); };
    } else if (tab === 'usage') {
      box.innerHTML = '<div class="grid g2">' + kpi('Leads (30 din)', c.leads30) + kpi('Patients', c.patients, '', 'var(--blue)') + kpi('Appointments (30 din)', c.appts30, '', 'var(--amber)') + kpi('WhatsApp (30 din)', c.sent30, c.failed30 ? c.failed30 + ' fail' : '', 'var(--wa)') + '</div>' +
        '<dl class="kv mt"><dt>Branches</dt><dd>' + c.branches + '</dd><dt>Users</dt><dd>' + c.users + (Number(c.invites) ? ' (+' + c.invites + ' invite)' : '') + '</dd><dt>Queue mein atke</dt><dd>' + c.stuck + '</dd><dt>Sheet bridge</dt><dd>' + esc(c.bridge_seen ? 'Last ' + ago(c.bridge_seen) : 'Abhi tak nahi chala') + '</dd><dt>Last activity</dt><dd>' + esc(ago(c.last_activity)) + '</dd></dl>';
    } else if (tab === 'keys') {
      box.innerHTML = '<p class="muted" style="margin-top:0">Key leak ho jaye to "Nayi key" dabao. Phir MacroDroid / Sheet bridge / lead form mein nayi key daalni hogi.</p><b>Webhook key</b> (calls, lead forms)' + codeBox(c.webhook_key || '') + '<button class="btn sm mt" data-rot="webhook">Nayi webhook key</button><div class="sp"></div><b>Bridge key</b> (Google Sheet bridge)' + codeBox(c.bridge_key || '') + '<button class="btn sm mt" data-rot="bridge">Nayi bridge key</button>';
      bindCopy();
      $$('[data-rot]').forEach(function (b) { b.onclick = function () { if (!confirm('Purani key band ho jayegi. Pakka?')) return; DB.rpc('admin_rotate_key', { p_id: id, p_which: b.dataset.rot }).then(function () { toast('Nayi key ban gayi ✓'); return load(); }).then(function () { clientDetail(id); }).catch(function (e) { toast(errMsg(e), true); }); }; });
    } else {
      box.innerHTML = '<div class="setrow"><div class="tx"><b>Clinic band karo (suspend)</b><small>Data rahega, sirf login band. Baad mein ON kar sakte ho.</small></div><button class="btn" id="cOff">' + (c.active ? 'Band karo' : 'Chalu karo') + '</button></div>' +
        '<div class="setrow"><div class="tx"><b>Clinic delete karo</b><small>Saari branches, patients, leads, appointments, messages hamesha ke liye mit jayenge. Wapas nahi aayenge.</small></div><button class="btn red" id="cDel">Delete</button></div>';
      $('#cOff').onclick = function () { DB.rpc('admin_update_clinic', { p_id: id, p: { active: !c.active } }).then(function () { toast(c.active ? 'Clinic band ✓' : 'Clinic chalu ✓'); return load(); }).then(function () { render(); clientDetail(id); }).catch(function (e) { toast(errMsg(e), true); }); };
      $('#cDel').onclick = function () {
        confirmDanger('Delete: ' + c.name, '<b>' + esc(c.name) + '</b> ka saara data hamesha ke liye delete ho jayega: ' + c.branches + ' branches, ' + c.patients + ' patients, saari leads, appointments aur messages.', c.name, 'Hamesha ke liye delete', function (w) {
          return DB.rpc('admin_delete_clinic', { p_id: id, p_confirm: w, p_delete_users: $('#cUsers').checked }).then(function () { toast('Clinic delete ho gaya'); return load(); }).then(render);
        });
        $('#cExtra').innerHTML = '<label class="setrow" style="cursor:pointer"><input type="checkbox" id="cUsers" checked> <span class="tx">Is clinic ke staff ke login (' + users.filter(function (u) { return !u.pending && u.role !== 'superadmin'; }).length + ') bhi delete karo (Super Admin ka login nahi hatega)</span></label>' +
          (c.id === (S.me.profile || {}).clinic_id ? '<div class="warn mt">Dhyan do: ye <b>aapka apna clinic</b> hai.</div>' : '');
      };
    }
  }
  function openCrm(c) {
    DB.rpc('admin_log_view', { p_clinic: c.id }).catch(function () {}).then(function () {
      try { localStorage.setItem('zeta_view_clinic', c.id); } catch (e) {}
      location.href = crmUrl() + '#/dashboard';
    });
  }

  /* =====================================================================
     USERS
     ===================================================================== */
  function userRow(u) {
    return '<div class="row" data-u="' + esc(u.user_id || '') + '" data-email="' + esc(u.email) + '"><div class="av">' + esc(initials(u.full_name || u.email)) + '</div><div class="mid"><div class="nm">' + esc(u.full_name || u.email) + '</div><div class="meta">' +
      esc([u.email, u.clinic_name || (u.role === 'superadmin' ? 'Zeta' : 'Clinic nahi'), u.pending ? 'Signup baaki' : 'Last login: ' + ago(u.last_sign_in_at)].join(' • ')) + '</div></div><div class="right">' + pill(roleName(u.role), u.role === 'superadmin' ? 'violet' : 'teal') + (u.pending ? pill('Invite', 'amber') : '') + '</div></div>';
  }
  function bindUserRows(root) {
    $$('[data-email]', root).forEach(function (el) { el.onclick = function () { var u = S.users.filter(function (x) { return (x.user_id || '') === el.dataset.u && x.email === el.dataset.email; })[0]; userDetail(u); }; });
  }
  function pUsers() {
    var q = (S.sub.uq || '').toLowerCase(), r = S.sub.ur || 'all', cl = S.sub.uc || 'all';
    var rows = S.users.filter(function (u) {
      if (r !== 'all' && u.role !== r) return false; if (cl !== 'all' && u.clinic_id !== cl) return false;
      return !q || [u.email, u.full_name, u.clinic_name].join(' ').toLowerCase().indexOf(q) > -1;
    });
    $('#view').innerHTML = '<div class="toolbar"><div class="search grow">' + ic('search') + '<input class="inp" id="uq" placeholder="Naam, email ya clinic" value="' + esc(S.sub.uq || '') + '"></div>' +
      '<select class="inp" id="ur" style="width:auto"><option value="all">Saare roles</option>' + ROLES.map(function (x) { return '<option value="' + x[0] + '"' + (r === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<select class="inp" id="uc" style="width:auto"><option value="all">Saare clinics</option>' + clinicOpts().map(function (x) { return '<option value="' + x[0] + '"' + (cl === x[0] ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>' +
      '<button class="btn pri" id="uNew">' + ic('plus') + 'Naya user</button></div>' +
      '<div class="card"><div class="hd"><h3>' + rows.length + ' users</h3></div><div class="rows">' + (rows.length ? rows.map(userRow).join('') : '<div class="empty">Koi user nahi</div>') + '</div></div>' +
      '<p class="muted">Naya user: email + clinic + role daalo. Agar uska account pehle se hai to turant clinic mein judd jayega, warna wo isi email se "Account banao" karte hi judd jayega.</p>';
    $('#uq').oninput = debounce(function (e) { S.sub.uq = e.target.value; pUsers(); $('#uq').focus(); $('#uq').setSelectionRange(99, 99); }, 300);
    $('#ur').onchange = function (e) { S.sub.ur = e.target.value; pUsers(); };
    $('#uc').onchange = function (e) { S.sub.uc = e.target.value; pUsers(); };
    $('#uNew').onclick = function () { userForm(null, {}); };
    bindUserRows($('#view'));
  }
  function userForm(u, pre) {
    var fields = [
      { k: 'email', l: 'Email', t: 'email', req: true }, { k: 'name', l: 'Naam', t: 'text', req: true },
      { k: 'role', l: 'Role', t: 'select', req: true, opts: ROLES, def: 'reception' },
      { k: 'clinic', l: 'Kis clinic ka staff hai?', t: 'select', opts: clinicOpts().concat([['__new', '+ Naya clinic / client banao']]), hint: 'Sirf pehle se bane clinics dikhte hain. Naye client ke liye "+ Naya clinic" chuno. Zeta Super Admin ke liye clinic zaroori nahi.' }
    ];
    formDrawer(u ? 'User edit' : 'Naya user add karo', fields, u ? { email: u.email, name: u.full_name, role: u.role, clinic: u.clinic_id } : pre, function (v) {
      if (v.role !== 'superadmin' && !v.clinic) { $('#w_clinic').classList.add('err'); throw new Error('Clinic chunein'); }
      if (u && u.user_id) return DB.rpc('admin_set_user', { p_user: u.user_id, p_clinic: v.clinic || null, p_role: v.role, p_branch: null }).then(function () { toast('User update ✓'); return load(); }).then(render);
      return DB.rpc('admin_add_user', { p_email: v.email, p_name: v.name, p_clinic: v.clinic || null, p_role: v.role, p_branch: null }).then(function (res) {
        return load().then(function () {
          render();
          if (res === 'updated') { toast('Account pehle se tha, clinic mein jod diya ✓'); return; }
          openDrawer('User add ho gaya ✓', '<div class="info"><b>' + esc(v.name) + '</b> ko ye message bhejo. Wo <b>' + esc(v.email) + '</b> se "Account banao" karte hi ' + esc(v.clinic ? clinicName(v.clinic) : 'Zeta Admin') + ' mein pahunch jayenge.</div><div class="sp"></div>' +
            codeBox('Namaste ' + v.name + ', aapka Zeta Clinic CRM login ready hai.\nLink: ' + (v.role === 'superadmin' ? crmUrl() + 'admin.html' : crmUrl()) + '\n"Account banao" par click karke isi email se account banayein: ' + v.email), '');
          bindCopy();
          return false;
        });
      });
    }, u ? 'Save' : 'Add karo');
    if (u && u.user_id) $('#f_email').disabled = true;
    $('#f_clinic').addEventListener('change', function (e) {
      if (e.target.value !== '__new') return;
      var pre = { owner_email: $('#f_email').value.trim(), owner_name: $('#f_name').value.trim() };
      newClient(pre);
    });
  }
  function userDetail(u) {
    if (!u) return;
    var me = u.user_id && u.user_id === S.me.user.id;
    openDrawer(u.full_name || u.email, '<dl class="kv"><dt>Email</dt><dd>' + esc(u.email) + '</dd><dt>Role</dt><dd>' + esc(roleName(u.role)) + '</dd><dt>Clinic</dt><dd>' + esc(u.clinic_name || '—') + '</dd><dt>Status</dt><dd>' + esc(u.pending ? 'Invite bheja, signup baaki' : 'Active') + '</dd>' +
      '<dt>Last login</dt><dd>' + esc(u.pending ? '—' : ago(u.last_sign_in_at)) + '</dd><dt>Added</dt><dd>' + esc(fmtDT(u.created_at)) + '</dd></dl>' +
      '<div class="mt" style="display:flex;gap:8px;flex-wrap:wrap">' + (!u.pending ? '<button class="btn" id="uEdit">Role / clinic badlo</button><button class="btn" id="uReset">Password reset email</button>' : '') +
      (!me ? '<button class="btn red" id="uDel">' + (u.pending ? 'Invite hatao' : 'User delete') + '</button>' : '<span class="muted">Ye aapka apna account hai</span>') + '</div>', '');
    var e = $('#uEdit'); if (e) e.onclick = function () { userForm(u); };
    var r = $('#uReset'); if (r) r.onclick = function () { DB.resetPw(u.email).then(function () { toast('Reset link ' + u.email + ' par bheja ✓'); }).catch(function (er) { toast(errMsg(er), true); }); };
    var d = $('#uDel'); if (d) d.onclick = function () {
      if (u.pending) { DB.rpc('admin_delete_user', { p_user: null, p_email: u.email }).then(function () { toast('Invite hata diya'); return load(); }).then(function () { closeDrawer(); render(); }).catch(function (er) { toast(errMsg(er), true); }); return; }
      confirmDanger('User delete: ' + u.email, '<b>' + esc(u.email) + '</b> ka login hamesha ke liye delete ho jayega. Clinic ka data nahi mitega.', 'DELETE', 'Delete karo', function () {
        return DB.rpc('admin_delete_user', { p_user: u.user_id, p_email: u.email }).then(function () { toast('User delete ho gaya'); return load(); }).then(render);
      });
    };
  }

  /* =====================================================================
     PAYMENTS & LICENCE
     ===================================================================== */
  function payForm(clinicId) {
    var fields = [{ k: 'clinic', l: 'Client', t: 'select', req: true, opts: clinicOpts() }, { k: 'amount', l: 'Amount (₹)', t: 'number', req: true },
      { k: 'months', l: 'Kitne mahine ka payment (licence apne aap aage badhega)', t: 'chips', opts: [['0', 'Licence mat badhao'], ['1', '1 mahina'], ['3', '3 mahine'], ['6', '6 mahine'], ['12', '1 saal']], def: '1' },
      { k: 'paid_on', l: 'Payment date', t: 'date', def: today() }, { k: 'mode', l: 'Mode', t: 'chips', opts: [['UPI', 'UPI'], ['Cash', 'Cash'], ['Bank', 'Bank transfer'], ['Card', 'Card']], def: 'UPI' }, { k: 'note', l: 'Note', t: 'text' }];
    var c0 = S.clinics.filter(function (c) { return c.id === clinicId; })[0];
    formDrawer('Payment add karo', fields, { clinic: clinicId || '', amount: c0 && c0.monthly_fee ? c0.monthly_fee : '' }, function (v) {
      return DB.rpc('admin_record_payment', { p_clinic: v.clinic, p_amount: Number(v.amount), p_paid_on: v.paid_on || null, p_months: Number(v.months || 0), p_mode: v.mode, p_note: v.note || null })
        .then(function (d) { toast('Payment save ✓' + (d ? ' Licence ' + fmtDate(d) + ' tak' : '')); return load(); }).then(render);
    }, 'Save payment');
  }
  function pPayments() {
    return DB.sel('admin_payments', { order: ['paid_on', false], limit: 500 }).then(function (P) {
      var t = today(), month = t.slice(0, 7), thisM = P.filter(function (p) { return String(p.paid_on).slice(0, 7) === month; });
      var act = S.clinics.filter(function (c) { var s = cStatus(c)[2]; return s === 'active' || s === 'expiring'; });
      var mrr = act.reduce(function (s, c) { return s + (Number(c.monthly_fee) || 0); }, 0);
      var due = S.clinics.filter(function (c) { var d = daysLeft(c.licence_until); return d !== null && d <= 7; }).sort(function (a, b) { return a.licence_until < b.licence_until ? -1 : 1; });
      $('#view').innerHTML = '<div class="grid g4">' + kpi('MRR', money(mrr), act.length + ' active clients', 'var(--green)') + kpi('Is mahine aaya', money(thisM.reduce(function (s, p) { return s + p.amount; }, 0)), thisM.length + ' payments', 'var(--brand)') +
        kpi('Payment due (7 din)', due.length, money(due.reduce(function (s, c) { return s + (Number(c.monthly_fee) || 0); }, 0)), 'var(--amber)') + kpi('Total collection', money(P.reduce(function (s, p) { return s + p.amount; }, 0)), 'Shuru se', 'var(--violet)') + '</div><div class="sp"></div>' +
        '<div class="grid g2"><div class="card"><div class="hd"><h3>Due / khatam licence</h3><button class="btn sm pri" id="pNew">' + ic('plus') + 'Payment add</button></div><div class="rows">' +
        (due.length ? due.map(function (c) { var d = daysLeft(c.licence_until); return '<div class="row" data-pay="' + c.id + '"><div class="av">' + esc(initials(c.name)) + '</div><div class="mid"><div class="nm">' + esc(c.name) + '</div><div class="meta">' + esc('Licence ' + fmtDate(c.licence_until) + (c.monthly_fee ? ' • ' + money(c.monthly_fee) + '/mahina' : '')) + '</div></div>' + pill(d < 0 ? Math.abs(d) + ' din se khatam' : d + ' din baaki', d < 0 ? 'red' : 'amber') + '</div>'; }).join('') : '<div class="empty">Koi payment due nahi</div>') + '</div></div>' +
        '<div class="card"><div class="hd"><h3>Payment history</h3><button class="btn sm" id="pExp">' + ic('download') + 'Excel</button></div><div class="rows">' +
        (P.length ? P.map(function (p) { return '<div class="row" style="cursor:default"><div class="mid"><div class="nm">' + esc(p.clinic_name || clinicName(p.clinic_id) || 'Clinic') + '</div><div class="meta">' + esc([fmtDate(p.paid_on), p.mode, p.months ? p.months + ' mahina' : '', p.note].filter(Boolean).join(' • ')) + '</div></div><b>' + money(p.amount) + '</b></div>'; }).join('') : '<div class="empty">Abhi koi payment nahi</div>') + '</div></div></div>';
      $('#pNew').onclick = function () { payForm(null); };
      $$('[data-pay]').forEach(function (el) { el.onclick = function () { payForm(el.dataset.pay); }; });
      $('#pExp').onclick = function () { csv('payments', P.map(function (p) { return { Date: p.paid_on, Clinic: p.clinic_name, Amount: p.amount, Months: p.months, Mode: p.mode, Note: p.note }; })); };
    });
  }

  /* =====================================================================
     SYSTEM HEALTH
     ===================================================================== */
  function pHealth() {
    return DB.sel('message_queue', { eq: { status: 'failed' }, order: ['created_at', false], limit: 100 }).then(function (F) {
      $('#view').innerHTML = '<div class="card"><div class="hd"><h3>Har client ka WhatsApp / bridge status</h3></div><div class="tblwrap"><table class="tbl"><thead><tr><th>Client</th><th>Sheet bridge</th><th>Queue mein atke</th><th>Bheje (30 din)</th><th>Fail (30 din)</th><th>Last activity</th></tr></thead><tbody>' +
        S.clinics.map(function (c) {
          var bs = !c.bridge_seen ? pill('Abhi tak nahi', 'amber') : (Date.now() - new Date(c.bridge_seen).getTime() > 6 * 3600000 && Number(c.stuck) > 0 ? pill(ago(c.bridge_seen), 'red') : pill(ago(c.bridge_seen), 'green'));
          return '<tr data-c="' + c.id + '" style="cursor:pointer"><td><b>' + esc(c.name) + '</b></td><td>' + bs + '</td><td>' + (Number(c.stuck) ? pill(c.stuck, 'red') : '0') + '</td><td>' + c.sent30 + '</td><td>' + (Number(c.failed30) ? pill(c.failed30, 'red') : '0') + '</td><td>' + esc(ago(c.last_activity)) + '</td></tr>';
        }).join('') + '</tbody></table></div></div><div class="sp"></div>' +
        '<div class="card"><div class="hd"><h3>Fail hue WhatsApp (latest 100)</h3></div><div class="rows">' + (F.length ? F.map(function (m) { return '<div class="row" style="cursor:default"><div class="mid"><div class="nm">' + esc(clinicName(m.clinic_id)) + ' • ' + esc(m.template_key) + '</div><div class="meta">' + esc([m.to_name, m.to_mobile, fmtDT(m.created_at), m.error].filter(Boolean).join(' • ')) + '</div></div>' + pill('Fail', 'red') + '</div>'; }).join('') : '<div class="empty">Koi fail message nahi ✓</div>') + '</div></div>' +
        '<p class="muted">"Queue mein atke" = message 30 min se zyada pending. Matlab us client ka Sheet bridge (Apps Script) nahi chal raha ya trigger band hai.</p>';
      $$('[data-c]').forEach(function (el) { el.onclick = function () { clientDetail(el.dataset.c); }; });
    });
  }

  /* =====================================================================
     ANNOUNCEMENT
     ===================================================================== */
  function pAnnounce() {
    return DB.sel('announcements', { order: ['created_at', false], limit: 20 }).then(function (A) {
      var cur = A.filter(function (a) { return a.active; })[0];
      $('#view').innerHTML = '<div class="card"><div class="hd"><h3>Saare clients ko message</h3></div><div class="bd"><p class="muted" style="margin-top:0">Ye message har clinic ke CRM mein upar patti mein dikhega (jaise maintenance, naya feature, payment reminder).</p>' +
        (cur ? '<div class="' + (cur.level === 'warning' ? 'warn' : 'info') + '" style="margin-bottom:14px"><b>Abhi chal raha hai:</b> ' + esc(cur.message) + '</div>' : '') +
        fieldHtml({ k: 'msg', l: 'Message', t: 'textarea', ph: 'Jaise: Kal raat 11 baje 15 minute maintenance hai.' }, '') + fieldHtml({ k: 'level', l: 'Type', t: 'chips', opts: [['info', 'Info (hara)'], ['warning', 'Warning (peela)']] }, 'info') +
        '<div style="display:flex;gap:8px"><button class="btn pri" id="aGo">Sabko dikhao</button>' + (cur ? '<button class="btn" id="aOff">Band karo</button>' : '') + '</div></div></div>' +
        '<div class="card mt"><div class="hd"><h3>Purane messages</h3></div><div class="rows">' + (A.length ? A.map(function (a) { return '<div class="row" style="cursor:default"><div class="mid" style="white-space:normal">' + esc(a.message) + '<div class="meta">' + esc(fmtDT(a.created_at)) + '</div></div>' + pill(a.active ? 'Chal raha' : 'Band', a.active ? 'green' : '') + '</div>'; }).join('') : '<div class="empty">Abhi kuch nahi</div>') + '</div></div>';
      bindForm([{ k: 'level', t: 'chips' }]);
      $('#aGo').onclick = function () { var m = $('#f_msg').value.trim(); if (!m) return toast('Message likho', true); DB.rpc('admin_announce', { p_message: m, p_level: $('#f_level').dataset.v || 'info' }).then(function () { toast('Sabko dikh raha hai ✓'); render(); }).catch(function (e) { toast(errMsg(e), true); }); };
      var off = $('#aOff'); if (off) off.onclick = function () { DB.rpc('admin_announce', { p_message: '', p_level: 'info' }).then(function () { toast('Band ✓'); render(); }); };
    });
  }

  /* =====================================================================
     AUDIT LOG
     ===================================================================== */
  var ACT = { 'clinic.create': 'Client banaya', 'clinic.update': 'Client edit', 'clinic.extend': 'Licence badhaya', 'clinic.delete': 'Client delete', 'clinic.rotate_key': 'Key badli', 'payment.add': 'Payment add',
    'user.invite': 'User add (invite)', 'user.update': 'User role / clinic', 'user.delete': 'User delete', 'invite.delete': 'Invite hataya', 'crm.open': 'Client ka CRM khola', 'announce': 'Announcement' };
  function pAudit() {
    return DB.sel('admin_audit', { order: ['created_at', false], limit: 500 }).then(function (A) {
      var q = (S.sub.aq || '').toLowerCase(); var rows = A.filter(function (a) { return !q || [a.action, a.target, a.detail, a.actor_email].join(' ').toLowerCase().indexOf(q) > -1; });
      $('#view').innerHTML = '<div class="toolbar"><div class="search grow">' + ic('search') + '<input class="inp" id="aq" placeholder="Client, user ya action" value="' + esc(S.sub.aq || '') + '"></div><button class="btn" id="aExp">' + ic('download') + 'Excel</button></div>' +
        '<div class="card"><div class="rows">' + (rows.length ? rows.map(function (a) { return '<div class="row" style="cursor:default"><div class="mid" style="white-space:normal"><div class="nm">' + esc(ACT[a.action] || a.action) + (a.target ? ': ' + esc(a.target) : '') + '</div><div class="meta" style="white-space:normal">' + esc([a.actor_email, fmtDT(a.created_at), a.detail && a.detail.length < 140 ? a.detail : ''].filter(Boolean).join(' • ')) + '</div></div></div>'; }).join('') : '<div class="empty">Abhi koi record nahi</div>') + '</div></div>' +
        '<p class="muted">Har admin kaam (client banana / delete, user, payment, CRM kholna) yahan apne aap record hota hai.</p>';
      $('#aq').oninput = debounce(function (e) { S.sub.aq = e.target.value; pAudit().then(function () { $('#aq').focus(); }); }, 300);
      $('#aExp').onclick = function () { csv('audit', rows.map(function (a) { return { Time: fmtDT(a.created_at), By: a.actor_email, Action: ACT[a.action] || a.action, Target: a.target, Detail: a.detail }; })); };
    });
  }

  /* =====================================================================
     SUPER ADMINS
     ===================================================================== */
  function pAdmins() {
    var A = S.users.filter(function (u) { return u.role === 'superadmin'; });
    $('#view').innerHTML = '<div class="warn" style="margin-bottom:14px">Super Admin sab clients ka data dekh sakta hai, delete kar sakta hai. Sirf bharose ke logon ko banao.</div>' +
      '<div class="card"><div class="hd"><h3>' + A.length + ' super admins</h3><button class="btn sm pri" id="sNew">' + ic('plus') + 'Super admin add</button></div><div class="rows">' + A.map(userRow).join('') + '</div></div>';
    bindUserRows($('#view'));
    $('#sNew').onclick = function () { userForm(null, { role: 'superadmin' }); };
  }

  /* ---------------------------- csv ---------------------------- */
  function csv(name, rows) {
    if (!rows.length) return toast('Export ke liye kuch nahi', true);
    var cols = Object.keys(rows[0]);
    var out = [cols.join(',')].concat(rows.map(function (r) { return cols.map(function (c) { var s = String(r[c] == null ? '' : r[c]); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','); })).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + out], { type: 'text/csv;charset=utf-8' })); a.download = 'zeta_' + name + '_' + today() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
    toast(rows.length + ' rows download ✓');
  }

  /* ---------------------------- boot ---------------------------- */
  function loginView() {
    document.body.innerHTML = '<div class="auth"><div class="box"><div class="mk">Z</div><h1>Zeta Admin</h1><p>Super Admin login</p>' +
      '<div class="fld"><label>Email</label><input class="inp" id="aEmail" type="email" autocomplete="email"></div><div class="fld"><label>Password</label><input class="inp" id="aPw" type="password" autocomplete="current-password"></div>' +
      '<button class="btn pri" id="aGo" style="width:100%;padding:11px">Login</button><div class="sw2"><a href="' + esc(crmUrl()) + '">Clinic CRM par jao</a></div></div></div><div class="toast" id="toast"></div>';
    $('#aGo').onclick = function () {
      var e = $('#aEmail').value.trim(), p = $('#aPw').value; if (!e || !p) return toast('Email aur password daalo', true);
      $('#aGo').disabled = true; DB.signIn(e, p).then(boot).catch(function (er) { $('#aGo').disabled = false; toast(errMsg(er), true); });
    };
    document.onkeydown = function (ev) { if (ev.key === 'Enter' && $('#aGo')) $('#aGo').click(); };
  }
  function denied() {
    document.body.innerHTML = '<div class="auth"><div class="box" style="text-align:center"><div class="mk" style="margin:0 auto 14px">Z</div><h1>Access nahi hai</h1><p>Ye page sirf Zeta Super Admin ke liye hai.</p><a class="btn pri" href="' + esc(crmUrl()) + '">Clinic CRM kholo</a> <button class="btn" id="dOut">Logout</button></div></div>';
    $('#dOut').onclick = function () { DB.signOut().then(function () { location.reload(); }); };
  }
  function boot() {
    document.onkeydown = null;
    DB.session().then(function (s) {
      if (!s) return loginView();
      return DB.me().then(function (m) {
        if (!m) return loginView();
        if (!m.profile || m.profile.role !== 'superadmin') return denied();
        S.me = m; shell();
        return load().then(function () { window.onhashchange = route; route(); });
      });
    }).catch(function (e) { document.body.innerHTML = '<div class="auth"><div class="box"><h1>Load nahi hua</h1><p>' + esc(errMsg(e)) + '</p><p class="muted">Kya Supabase mein fix_03_admin_full.sql Run kiya?</p><button class="btn pri" onclick="location.reload()">Dobara try</button></div></div>'; });
  }
  boot();
})();
