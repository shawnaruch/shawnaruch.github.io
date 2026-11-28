/**
 * Luggage tag backend (Google Apps Script web app).
 *
 * GET  ?t=<tag id>  -> public contact fields for that one tag, read from the
 *                      private "Tags" tab. Nothing else is ever returned.
 * POST (JSON)       -> appends a row to the "Scans" tab and emails alerts.
 *
 * Contact info lives only in the Google Sheet, never in the public repo.
 * To change a contact, edit its row in the Tags tab; no code changes needed.
 */

const SHEET_ID = "1VM9RSgbu68NEfC28Lu0Xmycxf5MI7Z5fGFoZKRjuPlI";
const SCANS = "Scans";
const TAGS = "Tags";
const EMAIL_ON = ["visit", "location", "message"]; // set to [] to turn emails off
const MAX_LEN = 1000;
// Columns from the Tags tab that the public page may see. Everything else
// (Label, Notify email, Active) stays private.
const PUBLIC_FIELDS = {
  "Name": "name", "Phone": "phone", "Email": "email", "Bag": "bag",
  "Backup label": "altLabel", "Backup phone": "altPhone",
  "Reward": "reward", "Note": "note",
};

function doGet(e) {
  const id = String((e && e.parameter && e.parameter.t) || "").trim().toLowerCase();
  const tag = id && /^[a-z0-9-]{1,40}$/.test(id) ? findTag(id) : null;
  if (!tag) return json({ found: false });
  const pub = { found: true };
  for (const [col, key] of Object.entries(PUBLIC_FIELDS)) pub[key] = String(tag[col] || "");
  return json(pub);
}

function findTag(id) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get("tag:" + id);
  if (hit) return hit === "none" ? null : JSON.parse(hit);

  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(TAGS);
  const rows = sh.getDataRange().getDisplayValues();
  const head = rows.shift();
  let found = null;
  for (const r of rows) {
    const o = {};
    head.forEach((h, i) => { o[h] = r[i]; });
    if (String(o["Tag ID"]).trim().toLowerCase() === id &&
        String(o["Active"]).toUpperCase() !== "FALSE") { found = o; break; }
  }
  cache.put("tag:" + id, found ? JSON.stringify(found) : "none", 120); // edits show within 2 min
  return found;
}

function doPost(e) {
  let d = {};
  try { d = JSON.parse(e.postData.contents); } catch (err) { return text("bad json"); }
  if (d.k !== "lt1") return text("ignored");
  const id = String(d.tag || "").toLowerCase();
  const tag = /^[a-z0-9-]{1,40}$/.test(id) ? findTag(id) : null;
  const label = tag ? (tag["Label"] || tag["Name"]) : "";

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SCANS);
    const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const lat = d.gpsLat || d.ipLat, lon = d.gpsLon || d.ipLon;
    const values = {
      "Received": new Date(),
      "Tag": tag ? label : (id ? `unknown: ${id}` : "none"),
      "Event": d.event,
      "Visitor ID": d.vid,
      "Visit #": d.visitNo,
      "IP": d.ip,
      "City": d.city,
      "Region": d.region,
      "Country": d.country,
      "Postal": d.postal,
      "Network / ISP": d.isp,
      "IP lat": d.ipLat,
      "IP lon": d.ipLon,
      "GPS lat": d.gpsLat,
      "GPS lon": d.gpsLon,
      "GPS accuracy (m)": d.gpsAcc,
      "Map": lat && lon ? `https://maps.google.com/?q=${lat},${lon}` : "",
      "Finder name": d.finderName,
      "Finder contact": d.finderContact,
      "Message": d.message,
      "Device": d.device,
      "Browser (user agent)": d.ua,
      "Languages": d.langs,
      "Timezone": d.tz,
      "Finder local time": d.localTime,
      "Screen": d.screen,
      "Referrer": d.ref,
      "Page": d.page,
    };
    sh.appendRow(headers.map(h => clean(values[h])));
  } finally {
    lock.releaseLock();
  }
  // Only alert for real tags, so random junk posts can't spam your inbox.
  if (tag && EMAIL_ON.includes(d.event)) notify(d, tag, label);
  return text("ok");
}

function clean(v) {
  if (v === undefined || v === null) return "";
  if (v instanceof Date || typeof v === "number") return v;
  let s = String(v).slice(0, MAX_LEN);
  if (/^[=+\-@]/.test(s)) s = "'" + s; // never let visitor text run as a formula
  return s;
}

function notify(d, tag, label) {
  const where = [d.city, d.region, d.country].filter(Boolean).join(", ") || "unknown location";
  const lat = d.gpsLat || d.ipLat, lon = d.gpsLon || d.ipLon;
  const map = lat && lon ? `https://maps.google.com/?q=${lat},${lon}` : "";
  const subject = {
    visit: `Luggage tag scanned (${label}) near ${where}`,
    location: `Finder shared the location of ${label}`,
    message: `Message from the person who found ${label}`,
  }[d.event];
  const lines = [
    d.message && `Message: ${String(d.message).slice(0, MAX_LEN)}`,
    d.finderName && `Name: ${String(d.finderName).slice(0, 100)}`,
    d.finderContact && `Contact: ${String(d.finderContact).slice(0, 150)}`,
    d.gpsLat ? `GPS location (±${d.gpsAcc} m): ${map}` : map && `Approximate location from network: ${map}`,
    `Tag: ${label}`,
    `Area: ${where}`,
    d.isp && `Network: ${d.isp}`,
    `Device: ${d.device || ""}`,
    `Finder's local time: ${d.localTime || ""}`,
    "",
    `All scans: https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`,
  ].filter(l => typeof l === "string");
  const to = String(tag["Notify email"] || "").trim() || Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(to, subject, lines.join("\n"));
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function text(s) {
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT);
}

/** Run once from the editor to grant permissions. */
function testSetup() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  Logger.log("Tags rows: " + (ss.getSheetByName(TAGS).getLastRow() - 1));
  Logger.log("Mail quota left today: " + MailApp.getRemainingDailyQuota());
}
