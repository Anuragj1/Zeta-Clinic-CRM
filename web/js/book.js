/* =====================================================================
   Zeta Clinic CRM - public online booking page (book.html?c=<slug>)
   Patient apne phone se khali slot dekh kar appointment book karta hai.
   ===================================================================== */
(function () {
  'use strict';
  var DB = window.DB, slug = new URLSearchParams(location.search).get('c') || '';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var S = { info: null, branch: null, doctor: null, date: null, time: null, slots: null };
  function $(s) { return document.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return ('0' + n).slice(-2); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function hm12(hm) { var p = hm.split(':'), h = +p[0]; return (h % 12 || 12) + ':' + p[1] + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function cleanMob(v) { var d = String(v || '').replace(/\D/g, ''); if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2); if (d.length === 11 && d[0] === '0') d = d.slice(1); if (d.length > 10) d = d.slice(-10); return d; }
  function initials(n) { n = String(n || '?').replace(/[^A-Za-z0-9\s]/g, ' ').trim() || '?'; var p = n.split(/\s+/); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase(); }
  function niceDate(s) { var d = parse(s), t = ymd(new Date()), tm = new Date(); tm.setDate(tm.getDate() + 1); return (s === t ? 'Aaj, ' : s === ymd(tm) ? 'Kal, ' : DOW[d.getDay()] + ', ') + d.getDate() + ' ' + MON[d.getMonth()]; }
  var ICO = {
    phone: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>',
    tick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>'
  };

  function fail(msg) { $('#app').innerHTML = '<div class="hero"><span class="tag">Online appointment</span><h1>Booking abhi available nahi</h1></div><div class="card"><div class="empty">' + esc(msg) + '</div></div>'; }
  if (!slug) { fail('Link adhoora hai. Clinic se sahi booking link mangwayein.'); return; }

  DB.rpc('public_booking_info', { p_slug: slug }).then(function (r) {
    if (!r || !r.ok) { fail((r && r.message) || 'Online booking abhi band hai.'); return; }
    S.info = r; document.title = 'Appointment — ' + r.clinic;
    if (r.branches.length === 1) S.branch = r.branches[0];
    draw();
  }).catch(function (e) { fail('Connection mein dikkat. Thodi der baad try karein. (' + (e.message || e) + ')'); });

  function docsFor(b) { return S.info.doctors.filter(function (d) { return !b || !d.branch_id || d.branch_id === b.id; }); }
  function hoursOf(b, s) { var h = (b.hours || {})[String(parse(s).getDay())]; return h && h.length === 2 ? h : null; }

  function draw() {
    var I = S.info, st = I.settings, b = S.branch, docs = b ? docsFor(b) : [];
    if (b && docs.length === 1 && !S.doctor) S.doctor = docs[0];
    var html = '<div class="hero"><span class="tag">Online appointment</span><h1>' + esc(I.clinic) + '</h1><p>Khali slot chuniye aur 1 minute mein appointment book kariye.' + (I.city ? ' • ' + esc(I.city) : '') + '</p>' +
      (I.phone ? '<a class="call" href="tel:' + esc(I.phone) + '">' + ICO.phone + 'Call: ' + esc(I.phone) + '</a>' : '') + '</div>';
    var n = 0;
    if (I.branches.length > 1) {
      n++;
      html += '<div class="card"><div class="st' + (b ? ' done' : '') + '"><span class="n">' + n + '</span><h2>Branch chunein<small>Aapke paas wali clinic</small></h2></div><div class="opts" id="brs">' +
        I.branches.map(function (x) { return '<button class="opt' + (b && b.id === x.id ? ' on' : '') + '" data-id="' + x.id + '"><span class="av">' + esc(initials(x.name)) + '</span><span><b>' + esc(x.name) + '</b><span>' + esc(x.address || '') + '</span></span></button>'; }).join('') + '</div></div>';
    }
    if (b && docs.length > 1) {
      n++;
      html += '<div class="card"><div class="st' + (S.doctor !== null ? ' done' : '') + '"><span class="n">' + n + '</span><h2>Doctor chunein</h2></div><div class="opts" id="docs">' +
        [{ id: '', name: 'Koi bhi doctor', speciality: 'Jo bhi pehle free ho' }].concat(docs).map(function (x) { var on = S.doctor && S.doctor.id === x.id; return '<button class="opt' + (on ? ' on' : '') + '" data-id="' + x.id + '"><span class="av">' + (x.id ? esc(initials(x.name.replace(/^Dr\.?\s*/i, ''))) : '★') + '</span><span><b>' + esc(x.name) + '</b><span>' + esc(x.speciality || '') + '</span></span></button>'; }).join('') + '</div></div>';
    }
    if (b && (S.doctor || docs.length === 0)) {
      n++;
      var dates = '', t = new Date();
      for (var i = 0; i <= st.days; i++) {
        var d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + i), s = ymd(d), open = hoursOf(b, s);
        dates += '<button class="dt' + (S.date === s ? ' on' : '') + '" data-d="' + s + '"' + (open ? '' : ' disabled') + '><small>' + (i === 0 ? 'Aaj' : i === 1 ? 'Kal' : DOW[d.getDay()]) + '</small><b>' + d.getDate() + '</b><em>' + (open ? MON[d.getMonth()] : 'Band') + '</em></button>';
      }
      html += '<div class="card"><div class="st' + (S.time ? ' done' : '') + '"><span class="n">' + n + '</span><h2>Date aur time chunein<small>' + st.slot + ' min ka appointment</small></h2></div><div class="dates" id="dates">' + dates + '</div><div id="slots">' + slotsHtml() + '</div></div>';
    }
    if (S.time) {
      n++;
      html += '<div class="card" id="det"><div class="st"><span class="n">' + n + '</span><h2>Aapki details</h2></div>' +
        '<div class="fld" id="w_name"><label for="name">Patient ka naam *</label><input class="inp" id="name" autocomplete="name" placeholder="Pura naam" value="' + esc(S.name || '') + '"><div class="msg">Naam daalein</div></div>' +
        '<div class="fld" id="w_mob"><label for="mob">Mobile number (WhatsApp) *</label><input class="inp" id="mob" type="tel" inputmode="numeric" autocomplete="tel" placeholder="10 digit mobile" value="' + esc(S.mob || '') + '"><div class="msg">Sahi 10 digit mobile number daalein</div></div>' +
        '<div class="fld"><label for="note">Problem (optional)</label><input class="inp" id="note" placeholder="Jaise: kamar dard, ghutne mein dard" value="' + esc(S.note || '') + '"></div>' +
        '<div class="note">Booking ka confirmation aapke WhatsApp par aayega.</div></div>';
    }
    html += '<div class="foot">Secure booking • Powered by Zeta Clinic CRM</div>';
    html += '<div class="bar"><div class="in"><div class="sum">' + summary() + '</div><button class="btn" id="go"' + (S.time ? '' : ' disabled') + '>Book karo</button></div></div>';
    $('#app').innerHTML = html;
    bind();
  }
  function summary() {
    if (!S.branch) return '<b>Branch chunein</b>Step by step';
    if (!S.time) return '<b>' + esc(S.branch.name) + '</b>' + (S.date ? niceDate(S.date) + ' • time chunein' : 'Date chunein');
    return '<b>' + niceDate(S.date) + ', ' + hm12(S.time) + '</b>' + esc(S.branch.name) + (S.doctor && S.doctor.id ? ' • ' + esc(S.doctor.name) : '');
  }
  function slotsHtml() {
    if (!S.date) return '<div class="empty">Upar se date chunein</div>';
    if (S.slots === null) return '<div class="spin"></div>';
    if (!S.slots.length) return '<div class="empty">Is din koi slot khali nahi hai.<br>Doosri date chunein.</div>';
    var g = [['Subah', function (m) { return m < 720; }], ['Dopahar', function (m) { return m >= 720 && m < 960; }], ['Shaam', function (m) { return m >= 960; }]];
    return g.map(function (x) {
      var list = S.slots.filter(function (s) { var p = s.split(':'); return x[1](+p[0] * 60 + +p[1]); });
      return list.length ? '<div class="grp"><h4>' + x[0] + ' • ' + list.length + ' slot</h4><div class="slots">' + list.map(function (s) { return '<button class="sl' + (S.time === s ? ' on' : '') + '" data-t="' + s + '">' + hm12(s) + '</button>'; }).join('') + '</div></div>' : '';
    }).join('');
  }
  function loadSlots() {
    S.slots = null; S.time = null; $('#slots').innerHTML = slotsHtml();
    var want = S.date;
    DB.rpc('public_slots', { p_slug: slug, p_branch: S.branch.id, p_doctor: S.doctor && S.doctor.id ? S.doctor.id : null, p_date: S.date }).then(function (r) {
      if (want !== S.date) return; S.slots = r || []; $('#slots').innerHTML = slotsHtml(); bindSlots();
    }).catch(function () { S.slots = []; $('#slots').innerHTML = '<div class="empty">Slots load nahi hue. Dobara try karein.</div>'; });
  }
  function keep() { var n = $('#name'), m = $('#mob'), t = $('#note'); if (n) S.name = n.value; if (m) S.mob = m.value; if (t) S.note = t.value; }
  function bindSlots() { $$('.sl').forEach(function (el) { el.onclick = function () { keep(); S.time = el.dataset.t; draw(); setTimeout(function () { var d = $('#det'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 50); }; }); }
  function bind() {
    $$('#brs .opt').forEach(function (el) { el.onclick = function () { S.branch = S.info.branches.filter(function (x) { return x.id === el.dataset.id; })[0]; S.doctor = null; S.date = null; S.time = null; draw(); }; });
    $$('#docs .opt').forEach(function (el) { el.onclick = function () { S.doctor = el.dataset.id ? S.info.doctors.filter(function (x) { return x.id === el.dataset.id; })[0] : { id: '', name: 'Koi bhi doctor' }; S.date = null; S.time = null; draw(); }; });
    $$('#dates .dt').forEach(function (el) { el.onclick = function () { if (el.disabled) return; keep(); S.date = el.dataset.d; S.time = null; S.slots = null; var sx = $('#dates').scrollLeft; draw(); $('#dates').scrollLeft = sx; }; });
    if (S.date && !S.slots && $('#slots')) loadSlots(); else bindSlots();
    var mob = $('#mob'); if (mob) mob.addEventListener('input', function () { var c = cleanMob(mob.value); if (c !== mob.value) mob.value = c; $('#w_mob').classList.remove('err'); });
    var nm = $('#name'); if (nm) nm.addEventListener('input', function () { $('#w_name').classList.remove('err'); });
    $('#go').onclick = book;
  }
  function book() {
    keep();
    var name = (S.name || '').trim(), mob = cleanMob(S.mob), bad = false;
    if (!name) { $('#w_name').classList.add('err'); bad = true; }
    if (!/^[6-9]\d{9}$/.test(mob)) { $('#w_mob').classList.add('err'); bad = true; }
    if (bad) { $('#det').scrollIntoView({ behavior: 'smooth' }); return; }
    var b = $('#go'); b.disabled = true; b.textContent = 'Booking…';
    DB.rpc('public_book', { p_slug: slug, p_branch: S.branch.id, p_doctor: S.doctor && S.doctor.id ? S.doctor.id : null, p_date: S.date, p_time: S.time, p_name: name, p_mobile: mob, p_note: S.note || null }).then(function (r) {
      if (!r || !r.ok) { alertBox((r && r.message) || 'Booking nahi hui. Dobara try karein.'); S.slots = null; S.time = null; draw(); return; }
      done(r, name);
    }).catch(function (e) { b.disabled = false; b.textContent = 'Book karo'; alertBox('Connection mein dikkat: ' + (e.message || e)); });
  }
  function alertBox(msg) { var n = document.createElement('div'); n.className = 'note'; n.style.cssText = 'position:fixed;left:14px;right:14px;top:14px;z-index:9;max-width:532px;margin:0 auto;box-shadow:0 8px 24px rgba(0,0,0,.12)'; n.textContent = msg; document.body.appendChild(n); setTimeout(function () { n.remove(); }, 4500); }
  function done(r, name) {
    var st = new Date(S.date + 'T' + S.time + ':00'), en = new Date(st.getTime() + S.info.settings.slot * 60000);
    var g = function (d) { return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + '00Z'; };
    var gcal = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('Appointment - ' + S.info.clinic) + '&dates=' + g(st) + '/' + g(en) + '&location=' + encodeURIComponent((r.branch || '') + ' ' + (r.address || ''));
    $('#app').innerHTML = '<div class="hero"><span class="tag">Online appointment</span><h1>' + esc(S.info.clinic) + '</h1></div><div class="card"><div class="ok"><div class="tick">' + ICO.tick + '</div><h2>Appointment book ho gaya!</h2><p style="color:var(--muted);margin:0">Dhanyawad ' + esc(name) + ' ji. Confirmation WhatsApp par aa raha hai.</p>' +
      '<dl class="kv"><dt>Date</dt><dd>' + esc(r.date) + '</dd><dt>Time</dt><dd>' + esc(r.time) + '</dd><dt>Branch</dt><dd>' + esc(r.branch) + '</dd>' + (S.doctor && S.doctor.id ? '<dt>Doctor</dt><dd>' + esc(S.doctor.name) + '</dd>' : '') + (r.address ? '<dt>Address</dt><dd>' + esc(r.address) + '</dd>' : '') + '</dl>' +
      '<div class="acts">' + (r.map ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(r.map) + '">Google Map par rasta dekho</a>' : '') + '<a class="btn out" target="_blank" rel="noopener" href="' + gcal + '">Apne calendar mein add karo</a>' + (S.info.phone ? '<a class="btn out" href="tel:' + esc(S.info.phone) + '">Clinic ko call karo</a>' : '') + '</div>' +
      '<p style="color:var(--muted);font-size:12.5px;margin:14px 0 0">Time badalna ya cancel karna ho to clinic ko call karein. Kripya 10 minute pehle pahunchein.</p></div></div><div class="foot">Powered by Zeta Clinic CRM</div>';
    window.scrollTo(0, 0);
  }
})();
