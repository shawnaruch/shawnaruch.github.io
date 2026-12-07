// Home dashboard on Cloudflare Workers, behind Cloudflare Access (Google sign-in).
//
// Every request must carry a valid Cloudflare Access token. Access checks it at
// the edge; this Worker checks it again (signature, audience, issuer, expiry),
// so a misconfigured Access policy fails closed instead of exposing data.
//
//   GET  /, /privacy/...          dashboard pages (static assets in ./site)
//   GET  /data/<name>             latest.json, camera.json, frame.jpg from KV
//   PUT  /ingest/<name>           writers only: the GitHub Action (sensors, Nest)
//                                 and the Mac mini (camera). Needs an Access
//                                 *service token* plus the INGEST_TOKEN secret.
//   GET  /nationals/admin/        Road to Nationals donor admin (admins only). Admins
//                                 not marked "dashboard" in admins.txt can reach
//                                 nothing else here (the nationals-only lock).
//   GET  /nationals/api/donors    donors.txt (public repo) and paid.txt (private repo)
//   POST /nationals/api/donors    {action: "add"|"remove"|"paid"|"unpaid", state, name}:
//                                 add/remove edit donors.txt on master, which
//                                 republishes the map; paid/unpaid edit paid.txt
//                                 in the private nationals-private repo.
//
// Config: vars ACCESS_TEAM_DOMAIN (e.g. "esemay.cloudflareaccess.com") and
// ACCESS_AUD (the Access application's AUD tag); secret INGEST_TOKEN; KV HOME_DATA.
// Nationals: admins.txt in the private repo and/or var NATIONALS_ADMINS (emails allowed to edit), and
// secret NATIONALS_GH_TOKEN (fine-grained token, Contents read/write on this repo
// and on shawnaruch/nationals-private).

const DATA_FILES = {
  "latest.json": "application/json",
  "camera.json": "application/json",
  "frame.jpg": "image/jpeg",
};
const MAX_UPLOAD = 5 * 1024 * 1024;

const SECURITY_HEADERS = {
  "content-security-policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "strict-transport-security": "max-age=31536000",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "x-robots-tag": "noindex, nofollow",
};

function withHeaders(response, extra = {}) {
  const r = new Response(response.body, response);
  for (const [k, v] of Object.entries({ ...SECURITY_HEADERS, ...extra })) r.headers.set(k, v);
  return r;
}

function text(body, status) {
  return withHeaders(new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } }),
    { "cache-control": "no-store" });
}

// ---------------------------------------------------------------- Access JWT
const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)),
  (c) => c.charCodeAt(0));
const decodeJson = (s) => JSON.parse(new TextDecoder().decode(b64url(s)));

let keyCache = { at: 0, keys: new Map() };

async function accessKey(team, kid) {
  const fresh = Date.now() - keyCache.at < 60 * 60 * 1000;
  if (!fresh || !keyCache.keys.has(kid)) {
    const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
    if (!res.ok) throw new Error(`certs ${res.status}`);
    const { keys = [] } = await res.json();
    const map = new Map();
    for (const jwk of keys) {
      map.set(jwk.kid, await crypto.subtle.importKey(
        "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]));
    }
    keyCache = { at: Date.now(), keys: map };
  }
  return keyCache.keys.get(kid);
}

function tokenFrom(request) {
  const h = request.headers.get("cf-access-jwt-assertion");
  if (h) return h;
  const m = (request.headers.get("cookie") || "").match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  return m ? m[1] : null;
}

// Returns the verified claims, or null.
export async function verifyAccess(request, env) {
  const team = env.ACCESS_TEAM_DOMAIN, aud = env.ACCESS_AUD;
  if (!team || !aud) return null;                       // not configured: fail closed
  const token = tokenFrom(request);
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = decodeJson(parts[0]);
    if (header.alg !== "RS256") return null;
    const key = await accessKey(team, header.kid);
    if (!key) return null;
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    const claims = decodeJson(parts[1]);
    const now = Math.floor(Date.now() / 1000);
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!auds.includes(aud)) return null;
    if (claims.iss !== `https://${team}`) return null;
    if (typeof claims.exp !== "number" || claims.exp < now) return null;
    if (typeof claims.nbf === "number" && claims.nbf > now + 60) return null;
    return claims;
  } catch {
    return null;
  }
}

function sameSecret(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !b) return false;
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

// ---------------------------------------------------------------- Road to Nationals
// Two text files. donors.txt is public (it drives the map). paid.txt lives in a
// separate PRIVATE repo, so who has paid is never published.
const FILES = {
  donors: { repo: "shawnaruch/shawnaruch.github.io", branch: "master", path: "nationals/donors.txt" },
  paid: { repo: "shawnaruch/nationals-private", branch: "main", path: "paid.txt" },
  admins: { repo: "shawnaruch/nationals-private", branch: "main", path: "admins.txt" },
};

function json(body, status = 200) {
  return withHeaders(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
    { "cache-control": "no-store" });
}

// Gmail ignores dots and "+tags" in the name part, so compare Gmail addresses without them.
export function normalizeEmail(email) {
  const [user, domain] = String(email || "").trim().toLowerCase().split("@");
  if (!user || !domain) return "";
  if (domain === "gmail.com" || domain === "googlemail.com") return `${user.split("+")[0].replace(/\./g, "")}@gmail.com`;
  return `${user}@${domain}`;
}

export function isNationalsAdmin(email, list) {
  const want = normalizeEmail(email);
  if (!want || !list) return false;
  return list.split(",").some((e) => normalizeEmail(e) === want);
}

const utf8ToB64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64ToUtf8 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

function ghFile(env, file, method, body) {
  const f = FILES[file];
  const url = `https://api.github.com/repos/${f.repo}/contents/${f.path}` + (method === "GET" ? `?ref=${f.branch}` : "");
  return fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${env.NATIONALS_GH_TOKEN}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "nationals-admin",
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify({ ...body, branch: f.branch }) : undefined,
  });
}

async function readFile(env, file) {
  const res = await ghFile(env, file, "GET");
  if (!res.ok) throw new Error(`GitHub read of ${file} failed (${res.status})`);
  const j = await res.json();
  return { text: b64ToUtf8(j.content || ""), sha: j.sha };
}

// Read, edit, commit; re-read and retry if someone else saved in between.
async function updateFile(env, file, edit, message) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await readFile(env, file);
    const next = edit(cur.text);
    if (next === cur.text) return next;
    const msg = typeof message === "function" ? message() : message;
    const res = await ghFile(env, file, "PUT", { message: msg, content: utf8ToB64(next), sha: cur.sha });
    if (res.ok) return next;
    if (res.status !== 409 && res.status !== 422) throw new Error(`GitHub save of ${file} failed (${res.status})`);
  }
  throw new Error("Someone else was saving at the same time. Try again.");
}

export function cleanName(name) {
  return String(name ?? "").replace(/[|,\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
}

class UserError extends Error {}

function findState(lines, state) {
  const want = state.trim().toLowerCase();
  return lines.findIndex((l) => !l.trim().startsWith("#") && l.includes("|") &&
    l.split("|")[0].trim().toLowerCase() === want);
}

export function donorsOn(text, state) {
  const lines = text.split("\n");
  const i = findState(lines, state);
  if (i < 0) throw new UserError(`No state called ${state}.`);
  const f = lines[i].split("|").map((x) => x.trim());
  return { lines, i, f, donors: (f[2] || "").split(",").map((x) => x.trim()).filter(Boolean) };
}

// donors.txt: add or remove one donor on a state.
export function editDonors(text, action, state, name) {
  const { lines, i, f, donors } = donorsOn(text, state);
  if (action === "add") donors.push(name);
  else {
    const j = donors.indexOf(name);
    if (j < 0) throw new UserError(`${name} is not on ${f[0]}.`);
    donors.splice(j, 1);
  }
  lines[i] = `${f[0]} | ${f[1]} |` + (donors.length ? ` ${donors.join(", ")}` : "");
  return lines.join("\n");
}

const paidKey = (state, name) => `${state.trim().toLowerCase()}|${name.trim()}`;
export function paidCount(paidText, state, name) {
  return paidText.split("\n").filter((l) => !l.trim().startsWith("#") && l.includes("|") &&
    paidKey(...l.split("|")) === paidKey(state, name)).length;
}

// paid.txt: add or remove one "State | Name" line.
export function editPaid(paidText, action, state, name) {
  const lines = paidText.replace(/\n+$/, "").split("\n");
  if (action === "paid") lines.push(`${state} | ${name}`);
  else {
    let k = -1;
    for (let n = lines.length - 1; n >= 0; n--) {
      if (!lines[n].trim().startsWith("#") && lines[n].includes("|") &&
          paidKey(...lines[n].split("|")) === paidKey(state, name)) { k = n; break; }
    }
    if (k < 0) return paidText;
    lines.splice(k, 1);
  }
  return lines.join("\n") + "\n";
}

// Admins: one email per line in admins.txt (private repo), plus the optional
// NATIONALS_ADMINS var. A line may end with the word "dashboard":
//     shawnaruch@gmail.com dashboard
// Admins WITHOUT it are "nationals-only": they may use /nationals/ and nothing
// else on this Worker, even if Cloudflare Access lets them sign in.
// The list is cached for a minute, and the last good copy is kept in KV so a
// GitHub outage never opens the dashboard to nationals-only accounts.
export function parseAdmins(text) {
  const admins = [], locked = [];
  for (const raw of String(text || "").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [email, ...flags] = line.split(/[\s,]+/);
    const e = normalizeEmail(email);
    if (!e) continue;
    admins.push(e);
    if (!flags.some((f) => f.toLowerCase() === "dashboard")) locked.push(e);
  }
  return { admins, locked };
}

const ADMINS_KV_KEY = "nationals-admins.json";
let adminCache = { at: 0, info: null };

async function adminInfo(env) {
  if (adminCache.info && Date.now() - adminCache.at < 60 * 1000) return adminCache.info;
  let info = null;
  if (env.NATIONALS_GH_TOKEN) {
    try {
      info = parseAdmins((await readFile(env, "admins")).text);
      const saved = JSON.stringify(info);
      if (env.HOME_DATA && (!adminCache.info || JSON.stringify(adminCache.info) !== saved)) {
        await env.HOME_DATA.put(ADMINS_KV_KEY, saved);
      }
    } catch { info = null; }
  }
  if (!info && env.HOME_DATA) {
    try { info = JSON.parse((await env.HOME_DATA.get(ADMINS_KV_KEY)) || "null"); } catch { info = null; }
  }
  if (!info) info = adminCache.info || { admins: [], locked: [] };
  adminCache = { at: Date.now(), info };
  return info;
}

async function adminList(env) {
  const { admins } = await adminInfo(env);
  return [env.NATIONALS_ADMINS || "", ...admins].filter(Boolean).join(",");
}

// True when this signed-in person may only use the nationals admin page.
export async function isNationalsOnly(email, env) {
  const e = normalizeEmail(email);
  if (!e) return false;
  const { locked } = await adminInfo(env);
  return locked.includes(e);
}

async function nationals(request, env, claims, url) {
  if (!env.NATIONALS_GH_TOKEN && !env.NATIONALS_ADMINS) return text("The admin page is not set up yet (no GitHub token).", 503);
  if (!isNationalsAdmin(claims.email, await adminList(env))) return text("Not allowed.", 403);

  if (url.pathname === "/nationals/admin") return Response.redirect(`${url.origin}/nationals/admin/`, 301);
  if (url.pathname !== "/nationals/api/donors") {
    const res = await env.ASSETS.fetch(request);
    return withHeaders(res, { "cache-control": "private, no-cache" });
  }

  if (!env.NATIONALS_GH_TOKEN) return json({ error: "The GitHub token is not set up yet." }, 503);

  if (request.method === "GET") {
    try {
      const [d, p] = await Promise.all([readFile(env, "donors"), readFile(env, "paid")]);
      return json({ text: d.text, paid: p.text });
    } catch (e) { return json({ error: e.message }, 502); }
  }
  if (request.method !== "POST") return json({ error: "Use GET or POST." }, 405);

  // Only this page may post here.
  if (request.headers.get("origin") !== url.origin) return json({ error: "Bad origin." }, 403);
  if (!(request.headers.get("content-type") || "").startsWith("application/json")) return json({ error: "Send JSON." }, 415);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Bad JSON." }, 400); }
  const action = body?.action, name = cleanName(body?.name), state = String(body?.state ?? "");
  if (!["add", "remove", "paid", "unpaid"].includes(action)) return json({ error: "Unknown action." }, 400);
  if (!name) return json({ error: "Enter a name." }, 400);

  try {
    let donorsText, paidText;
    if (action === "add" || action === "remove") {
      let canonical = state;
      donorsText = await updateFile(env, "donors", (t) => {
        canonical = donorsOn(t, state).f[0];
        return editDonors(t, action, state, name);
      }, () => `Nationals: ${action === "add" ? `add ${name} to` : `remove ${name} from`} ${canonical} (admin page)`);
      if (action === "remove") {
        // Drop a paid mark the removed donation no longer backs.
        const left = donorsOn(donorsText, canonical).donors.filter((d) => d === name).length;
        paidText = await updateFile(env, "paid",
          (t) => paidCount(t, canonical, name) > left ? editPaid(t, "unpaid", canonical, name) : t,
          `Unpaid: ${name} removed from ${canonical}`);
      } else {
        paidText = (await readFile(env, "paid")).text;
      }
    } else {
      donorsText = (await readFile(env, "donors")).text;
      const { f, donors } = donorsOn(donorsText, state);
      const have = donors.filter((d) => d === name).length;
      if (!have) throw new UserError(`${name} is not on ${f[0]}.`);
      paidText = await updateFile(env, "paid", (t) => {
        const n = paidCount(t, f[0], name);
        if (action === "paid" && n >= have) return t;
        return editPaid(t, action, f[0], name);
      }, `${action === "paid" ? "Paid" : "Not paid"}: ${name} for ${f[0]}`);
    }
    return json({ text: donorsText, paid: paidText });
  } catch (e) {
    return json({ error: e.message }, e instanceof UserError ? 400 : 502);
  }
}

// ---------------------------------------------------------------- handler
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const claims = await verifyAccess(request, env);
    if (!claims) return text("Sign-in required.", 403);

    // Nationals-only accounts never see the home dashboard or its data.
    if (claims.email && !url.pathname.startsWith("/nationals/") && await isNationalsOnly(claims.email, env)) {
      if (url.pathname === "/" || url.pathname === "/nationals") return Response.redirect(`${url.origin}/nationals/admin/`, 302);
      return text("This account can only use the Road to Nationals admin page.", 403);
    }

    const [, area, name] = url.pathname.match(/^\/(data|ingest)\/([^/]+)$/) || [];

    if (area === "ingest") {
      if (request.method !== "PUT") return text("Use PUT.", 405);
      // Writers are machines: an Access service token (no email) plus the ingest secret.
      if (claims.email || !sameSecret(request.headers.get("x-ingest-token"), env.INGEST_TOKEN)) {
        return text("Not allowed.", 403);
      }
      if (!DATA_FILES[name]) return text("Unknown file.", 404);
      const body = await request.arrayBuffer();
      if (body.byteLength === 0 || body.byteLength > MAX_UPLOAD) return text("Bad size.", 413);
      if (DATA_FILES[name] === "application/json") {
        try { JSON.parse(new TextDecoder().decode(body)); } catch { return text("Not JSON.", 400); }
      }
      await env.HOME_DATA.put(name, body, { metadata: { type: DATA_FILES[name], at: Date.now() } });
      return text("Stored.", 200);
    }

    if (area === "data") {
      if (request.method !== "GET" && request.method !== "HEAD") return text("Use GET.", 405);
      if (!DATA_FILES[name]) return text("Unknown file.", 404);
      const { value, metadata } = await env.HOME_DATA.getWithMetadata(name, { type: "arrayBuffer" });
      if (!value) return text("No data yet.", 404);
      return withHeaders(new Response(value, { headers: { "content-type": metadata?.type || DATA_FILES[name] } }),
        { "cache-control": "private, no-store" });
    }

    // Dashboard pages. Machines have no business here.
    if (!claims.email) return text("Not allowed.", 403);
    if (url.pathname.startsWith("/nationals/")) return nationals(request, env, claims, url);
    const res = await env.ASSETS.fetch(request);
    return withHeaders(res, { "cache-control": "private, no-cache" });
  },
};
