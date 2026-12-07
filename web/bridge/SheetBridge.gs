/**
 * Zeta Clinic CRM - Sheet bridge
 * Har 1 minute mein Supabase se "queue" wale WhatsApp messages uthata hai aur har template ke
 * apne tab mein ek row daalta hai. Getgabs har tab par "New row" automation se template bhejta hai.
 *
 * Setup: Google Sheet -> Extensions -> Apps Script -> ye code paste -> Save ->
 *        upar dropdown se "setupBridge" chuno -> Run -> Allow.
 * App ke  Settings -> WhatsApp connector  page se ye code keys bhar ke (ready-made) copy hota hai.
 */
const SUPABASE_URL = 'https://ggngeopfcczcqxhaxfwl.supabase.co';
const SUPABASE_KEY = 'PASTE_PUBLISHABLE_KEY';   // sb_publishable_...
const BRIDGE_KEY   = 'PASTE_BRIDGE_KEY';        // Settings -> WhatsApp connector -> Bridge key

const HEAD = ['Msg ID', 'Added On (IST)', 'Template', 'Patient / Lead Name', 'Mobile', 'Phone with 91', 'Date', 'Time',
  'Branch', 'Choose Clinic Location', 'Doctor', 'Clinic', 'Source', 'Map Link'];
const TZ = 'Asia/Kolkata';

function setupBridge() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'runBridge') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('runBridge').timeBased().everyMinutes(1).create();
  tab_(SpreadsheetApp.getActiveSpreadsheet(), 'WA Test');
  const n = runBridge();
  Logger.log('Bridge ON ✓ Har 1 minute mein chalega. Abhi ' + n + ' message aaye.');
}

function stopBridge() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'runBridge') ScriptApp.deleteTrigger(t); });
  Logger.log('Bridge band.');
}

function rpc_(fn, body) {
  const res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: SUPABASE_KEY },
    payload: JSON.stringify(body)
  });
  const code = res.getResponseCode(), txt = res.getContentText();
  if (code >= 300) throw new Error(fn + ' failed (' + code + '): ' + txt);
  return JSON.parse(txt);
}

function tab_(ss, name) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#0f766e').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, sh.getMaxRows() - 1, HEAD.length).setNumberFormat('@');
  } else if (sh.getLastColumn() < HEAD.length) {
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#0f766e').setFontColor('#ffffff');
  }
  return sh;
}

/** pulls due messages, writes them, confirms them. Returns how many were written. */
function runBridge() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return 0;
  try {
    const msgs = rpc_('bridge_pull', { p_key: BRIDGE_KEY, p_limit: 100 });
    if (!msgs || !msgs.length) return 0;
    const ss = SpreadsheetApp.getActiveSpreadsheet(), now = Utilities.formatDate(new Date(), TZ, 'dd-MMM-yyyy hh:mm a');
    const byTab = {};
    msgs.forEach(function (m) {
      const v = m.vars || {}, mob = String(m.mobile || '').replace(/\D/g, '').slice(-10);
      const tab = m.tab || ('WA ' + m.template);
      (byTab[tab] = byTab[tab] || []).push([m.id, now, m.template, m.name || v.name || '', mob, '91' + mob, v.date || '', v.time || '',
        v.branch || '', v.branch ? v.branch + (v.map ? ' - ' + v.map : '') : '', v.doctor || '', v.clinic || '', v.source || '', v.map || '']);
    });
    Object.keys(byTab).forEach(function (tab) {
      const sh = tab_(ss, tab), rows = byTab[tab], start = sh.getLastRow() + 1;
      if (start + rows.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), rows.length + 100);
      sh.getRange(start, 1, rows.length, HEAD.length).setNumberFormat('@').setValues(rows);
    });
    SpreadsheetApp.flush();
    rpc_('bridge_ack', { p_key: BRIDGE_KEY, p_ids: msgs.map(function (m) { return m.id; }), p_error: null });
    return msgs.length;
  } finally {
    lock.releaseLock();
  }
}
