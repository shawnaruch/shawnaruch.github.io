/**
 * Car Tracker -> Google Sheets receiver.
 *
 * Paste this into Extensions > Apps Script on a blank Google Sheet,
 * change SECRET, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone). Paste the /exec URL into the
 * tracker's Settings along with the same SECRET.
 */
const SECRET = 'change-me-to-something-long';
const SHEET_ID = ''; // leave blank when the script is opened from the Sheet (Extensions > Apps Script)
const SHEET_NAME = 'Track';
const HEADERS = [
  'id', 'time_utc', 'local_time', 'unix_ms', 'fix_age_ms',
  'lat', 'lon', 'accuracy_m', 'altitude_m', 'alt_accuracy_m',
  'speed_mph', 'heading_deg', 'repeated_fix', 'trip', 'device',
];
const DEDUPE_WINDOW = 3000; // check this many recent rows for retried uploads

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'Bad JSON' }); }
  if (body.secret !== SECRET) return json({ ok: false, error: 'Wrong secret' });
  const points = Array.isArray(body.points) ? body.points : [];
  if (!points.length) return json({ ok: true, added: 0 });

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const sh = sheet();
    const last = sh.getLastRow();
    const seen = new Set();
    if (last > 1) {
      const start = Math.max(2, last - DEDUPE_WINDOW + 1);
      sh.getRange(start, 1, last - start + 1, 1).getValues().forEach(r => seen.add(String(r[0])));
    }
    const tz = Session.getScriptTimeZone();
    const rows = points
      .filter(p => !seen.has(String(p.id)))
      .map(p => [
        p.id,
        new Date(p.t).toISOString(),
        Utilities.formatDate(new Date(p.t), tz, 'yyyy-MM-dd HH:mm:ss'),
        p.t,
        p.t - p.ft,
        p.lat, p.lon, p.acc, p.alt, p.altAcc, p.spd, p.hdg,
        p.dup ? 'yes' : '',
        p.trip,
        body.device || '',
      ]);
    if (rows.length) sh.getRange(last + 1, 1, rows.length, HEADERS.length).setValues(rows);
    return json({ ok: true, added: rows.length, skipped: points.length - rows.length });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Read points back for the photo matcher.
 * GET ?secret=...&from=<unix ms>&to=<unix ms>
 */
function doGet(e) {
  const q = e.parameter || {};
  if (q.secret !== SECRET) return json({ ok: false, error: 'Wrong secret' });
  const from = Number(q.from) || 0;
  const to = Number(q.to) || Date.now();
  const sh = sheet();
  const last = sh.getLastRow();
  if (last < 2) return json({ ok: true, points: [] });
  // columns: unix_ms (4) .. trip (14)
  const vals = sh.getRange(2, 4, last - 1, 11).getValues();
  const points = [];
  for (const r of vals) {
    const t = Number(r[0]);
    if (t >= from && t <= to && r[10] !== 'TEST') {
      points.push({ t, lat: r[2], lon: r[3], acc: r[4], alt: r[5], spd: r[7], hdg: r[8], trip: r[10] });
    }
  }
  points.sort((a, b) => a.t - b.t);
  return json({ ok: true, points });
}

function sheet() {
  const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sh;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
