/**
 * Luggage tag scan logger (Google Apps Script).
 *
 * Receives events from https://home.esemay.com/tag/ and appends a row to the
 * "Scans" tab of the "Luggage Tag Scans" Google Sheet. Emails you when someone
 * scans the tag, shares their location, or leaves a message.
 *
 * Setup: open the sheet > Extensions > Apps Script, paste this file over
 * Code.gs, save, then Deploy > New deployment > Web app,
 * "Execute as: Me", "Who has access: Anyone". Copy the /exec URL into
 * LOG_URL in tag/index.html.
 */

const SHEET_ID = "1VM9RSgbu68NEfC28Lu0Xmycxf5MI7Z5fGFoZKRjuPlI";
const TAB = "Scans";
const EMAIL_ON = ["visit", "location", "message"]; // set to [] to turn emails off
const MAX_LEN = 1000; // cap every field so junk posts can't bloat the sheet
// Optional: send a tag's alerts somewhere other than your own Gmail, e.g.
// { partner: "partner@example.com" }. Kept here (not in the page) so nobody
// can make this script email arbitrary addresses.
const NOTIFY_BY_TAG = {};

function doPost(e) {
  let d = {};
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out("bad json"); }
  if (d.k !== "lt1") return out("ignored");

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(TAB);
    const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const lat = d.gpsLat || d.ipLat, lon = d.gpsLon || d.ipLon;
    const values = {
      "Received": new Date(),
      "Tag": d.tag ? `${d.tag}${d.tagName ? " (" + d.tagName + ")" : ""}` : "",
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
    // Prefix "=" etc. so nothing a visitor sends can run as a formula.
    const row = headers.map(h => clean(values[h]));
    sh.appendRow(row);

    if (EMAIL_ON.includes(d.event)) notify(d, values["Map"]);
  } finally {
    lock.releaseLock();
  }
  return out("ok");
}

function clean(v) {
  if (v === undefined || v === null) return "";
  if (v instanceof Date || typeof v === "number") return v;
  let s = String(v).slice(0, MAX_LEN);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function notify(d, map) {
  const where = [d.city, d.region, d.country].filter(Boolean).join(", ") || "unknown location";
  const bag = d.tagName ? `${d.tagName}'s bag` : "your bag";
  const subject = {
    visit: `Luggage tag scanned (${bag}) near ${where}`,
    location: `Finder shared the location of ${bag}`,
    message: `Message from the person who found ${bag}`,
  }[d.event];
  const lines = [
    d.message && `Message: ${d.message}`,
    d.finderName && `Name: ${d.finderName}`,
    d.finderContact && `Contact: ${d.finderContact}`,
    d.gpsLat ? `GPS location (±${d.gpsAcc} m): ${map}` : map && `Approximate location from IP: ${map}`,
    d.tag && `Tag: ${d.tag}${d.tagName ? " (" + d.tagName + ")" : ""}`,
    `Area: ${where}`,
    d.isp && `Network: ${d.isp}`,
    `Device: ${d.device || ""}`,
    `Finder's local time: ${d.localTime || ""}`,
    "",
    `All scans: https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`,
  ].filter(l => typeof l === "string");
  const to = NOTIFY_BY_TAG[d.tag] || Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(to, subject, lines.join("\n"));
}

function out(s) {
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT);
}

/** Run once from the editor to grant permissions and check the sheet is reachable. */
function testSetup() {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(TAB);
  Logger.log("Sheet OK, columns: " + sh.getLastColumn());
}
