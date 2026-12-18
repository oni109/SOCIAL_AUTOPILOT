// YouTube uploads through the official YouTube Data API v3.
// The channel owner signs in with Google once; the server keeps the refresh token in
// .youtube-token.json (never sent to the browser) and uploads the videos the app makes.
// Needs YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET from a Google Cloud OAuth client (see README).

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const CLIENT_ID = process.env.YOUTUBE_CLIENT_ID || "";
const CLIENT_SECRET = process.env.YOUTUBE_CLIENT_SECRET || "";
const APP_KEY = process.env.APP_KEY || "";
const PUBLIC_URL = (process.env.PUBLIC_URL || "").replace(/\/+$/, "");
const TOKEN_FILE = process.env.YOUTUBE_TOKEN_FILE || path.join(process.env.VERCEL ? require("os").tmpdir() : __dirname, ".youtube-token.json");
const SCOPES = "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly";
const MAX_UPLOAD = 512 * 1024 * 1024; // story videos are far smaller; this just caps memory use
const PRIVACY = ["public", "unlisted", "private"];

const configured = () => !!(CLIENT_ID && CLIENT_SECRET);

let saved = loadToken(); // { refresh_token, channel: { id, title } }
let access = { token: "", exp: 0 };
const states = new Map(); // OAuth state -> { exp, redirect }
const sessions = new Map(); // upload id -> { url, exp, size, mime, publishAt, privacy }

// YOUTUBE_TOKEN (used by the cloud autopilot) holds the contents of .youtube-token.json, or just the refresh token.
function loadToken() {
  try { const t = JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8")); if (t && t.refresh_token) return t; } catch (_) {}
  const env = (process.env.YOUTUBE_TOKEN || "").trim();
  if (!env) return null;
  try { const t = JSON.parse(env); return t && t.refresh_token ? t : null; } catch (_) { return { refresh_token: env }; }
}
function storeToken(t) {
  saved = t; access = { token: "", exp: 0 };
  try {
    if (t) fs.writeFileSync(TOKEN_FILE, JSON.stringify(t), { mode: 0o600 });
    else fs.rmSync(TOKEN_FILE, { force: true });
  } catch (e) { console.error("Couldn't save the YouTube sign-in:", e.message); }
}

// Who may use these routes: anyone who sends APP_KEY, or (with no APP_KEY set) only this computer.
function isLocal(req) {
  const a = req.socket.remoteAddress || "";
  return ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(a) && !req.headers["x-forwarded-for"];
}
function sameKey(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function allowed(req) {
  if (APP_KEY) return sameKey(req.headers["x-app-key"] || "", APP_KEY);
  return isLocal(req);
}

const send = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };
function redirect(res, to) { res.writeHead(302, { Location: to, "Cache-Control": "no-store" }); res.end(); }

async function readBody(req, max) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw Object.assign(new Error("too large"), { code: 413 }); chunks.push(c); }
  return Buffer.concat(chunks);
}

function prune() {
  const t = Date.now();
  for (const [k, v] of states) if (v.exp < t) states.delete(k);
  for (const [k, v] of sessions) if (v.exp < t) sessions.delete(k);
}

async function tokenRequest(params) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...params }),
    signal: AbortSignal.timeout(20000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error_description || d.error || "token request failed"), { google: d.error });
  return d;
}

async function accessToken() {
  if (!saved) throw Object.assign(new Error("No YouTube channel is connected."), { code: 409 });
  if (access.token && access.exp > Date.now() + 60000) return access.token;
  try {
    const d = await tokenRequest({ grant_type: "refresh_token", refresh_token: saved.refresh_token });
    access = { token: d.access_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
    return access.token;
  } catch (e) {
    if (e.google === "invalid_grant") { storeToken(null); throw Object.assign(new Error("YouTube access was removed or expired. Connect the channel again."), { code: 409 }); }
    throw e;
  }
}

async function myChannel(token) {
  const r = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(20000) });
  const d = await r.json().catch(() => ({}));
  const c = d.items && d.items[0];
  return c ? { id: c.id, title: c.snippet.title } : null;
}

// Turns a YouTube API error into a sentence for the app
function friendly(d, status) {
  const reason = d && d.error && d.error.errors && d.error.errors[0] && d.error.errors[0].reason;
  const map = {
    quotaExceeded: "YouTube's daily upload limit for this app is used up. Uploads continue tomorrow.",
    uploadLimitExceeded: "This channel has hit YouTube's upload limit for today. Uploads continue tomorrow.",
    youtubeSignupRequired: "This Google account has no YouTube channel yet. Create one at youtube.com, then connect again.",
    forbidden: "YouTube refused the upload. Check that the connected account owns the channel.",
    invalidTitle: "YouTube didn't accept the video title.",
    invalidDescription: "YouTube didn't accept the video description.",
    invalidPublishAt: "YouTube didn't accept the scheduled time.",
  };
  return { error: map[reason] || (d && d.error && d.error.message) || `YouTube returned an error (${status}).`, reason: reason || "" };
}

const clean = (s, n) => String(s || "").replace(/[<>]/g, "").trim().slice(0, n);
function cleanTags(list) {
  const out = []; let total = 0;
  for (const t of Array.isArray(list) ? list : []) {
    const x = clean(String(t).replace(/^#/, ""), 60);
    if (!x) continue;
    const cost = x.length + (x.includes(" ") ? 2 : 0) + 1;
    if (total + cost > 480) break;
    out.push(x); total += cost;
  }
  return out;
}
function cutBytes(s, max) { let b = Buffer.from(s); if (b.length <= max) return s; return b.subarray(0, max).toString("utf8").replace(/\uFFFD+$/, ""); }

async function status(req, res) {
  const base = { configured: configured(), keyRequired: !!APP_KEY };
  if (!allowed(req)) return send(res, 200, { ...base, allowed: false });
  send(res, 200, { ...base, allowed: true, connected: !!saved, channel: saved ? saved.channel || null : null });
}

function connect(req, res, url) {
  if (!configured()) return send(res, 503, { error: "YouTube isn't set up on the server. Add YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET (see README)." });
  if (!allowed(req)) return send(res, 403, { error: "Not allowed. Enter the app key, or open the app on the computer running the server." });
  prune();
  const host = req.headers.host || "localhost";
  const redirectUri = (PUBLIC_URL || `http://${host}`) + "/api/youtube/callback";
  const state = crypto.randomBytes(24).toString("hex");
  states.set(state, { exp: Date.now() + 10 * 60000, redirect: redirectUri });
  const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: redirectUri, response_type: "code", scope: SCOPES, access_type: "offline", prompt: "consent", include_granted_scopes: "true", state });
  send(res, 200, { url: "https://accounts.google.com/o/oauth2/v2/auth?" + q });
}

async function callback(req, res, url) {
  const back = (result, reason) => redirect(res, "/?youtube=" + result + (reason ? "&reason=" + encodeURIComponent(reason) : ""));
  const st = states.get(url.searchParams.get("state") || "");
  if (!st || st.exp < Date.now()) return back("error", "The sign-in link expired. Try connecting again.");
  states.delete(url.searchParams.get("state"));
  if (url.searchParams.get("error")) return back("error", url.searchParams.get("error") === "access_denied" ? "You cancelled the Google sign-in." : "Google sign-in failed.");
  try {
    const d = await tokenRequest({ grant_type: "authorization_code", code: url.searchParams.get("code") || "", redirect_uri: st.redirect });
    if (!d.refresh_token) return back("error", "Google didn't return lasting access. Remove the app at myaccount.google.com/permissions and connect again.");
    access = { token: d.access_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
    const channel = await myChannel(d.access_token).catch(() => null);
    if (!channel) return back("error", "This Google account has no YouTube channel. Create one at youtube.com, then connect again.");
    storeToken({ refresh_token: d.refresh_token, channel });
    access = { token: d.access_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
    console.log(`YouTube connected: ${channel.title}`);
    back("connected");
  } catch (e) {
    console.error("YouTube sign-in failed:", e.message);
    back("error", "Google sign-in failed. Check the client ID, secret and redirect URI in your Google Cloud project.");
  }
}

async function disconnect(req, res) {
  if (!allowed(req)) return send(res, 403, { error: "Not allowed." });
  const t = saved && saved.refresh_token;
  storeToken(null);
  if (t) fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(t), { method: "POST" }).catch(() => {});
  send(res, 200, { ok: true });
}

// Step 1: the app sends the title, description and settings; the server opens a resumable upload with YouTube.
async function start(req, res) {
  if (!allowed(req)) return send(res, 403, { error: "Not allowed." });
  let b;
  try { b = JSON.parse((await readBody(req, 64 * 1024)).toString("utf8")); } catch (_) { return send(res, 400, { error: "Bad request" }); }
  const size = Number(b.size);
  const mime = /^video\/(mp4|webm)$/.test(String(b.mime || "").split(";")[0]) ? String(b.mime).split(";")[0] : "";
  if (!(size > 0 && size <= MAX_UPLOAD) || !mime) return send(res, 400, { error: "The video must be an MP4 or WebM file under 512 MB." });
  const title = clean(b.title, 100) || "New part";
  const description = cutBytes(clean(b.description, 5000), 4900);
  let privacy = PRIVACY.includes(b.privacy) ? b.privacy : "public";
  let publishAt = null;
  if (b.publishAt) {
    const t = Date.parse(b.publishAt);
    if (isFinite(t) && t > Date.now() + 5 * 60000) { publishAt = new Date(t).toISOString(); privacy = "private"; } // YouTube makes it public at publishAt
  }
  const statusBody = { privacyStatus: privacy, selfDeclaredMadeForKids: !!b.madeForKids, containsSyntheticMedia: b.synthetic !== false };
  if (publishAt) statusBody.publishAt = publishAt;
  try {
    const token = await accessToken();
    const r = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": mime },
      body: JSON.stringify({ snippet: { title, description, tags: cleanTags(b.tags), categoryId: "24" }, status: statusBody }),
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) { const d = await r.json().catch(() => ({})); console.error("YouTube upload start failed", r.status, JSON.stringify(d)); return send(res, r.status === 403 ? 403 : 502, friendly(d, r.status)); }
    const loc = r.headers.get("location");
    if (!loc) return send(res, 502, { error: "YouTube didn't open an upload." });
    prune();
    const id = crypto.randomBytes(16).toString("hex");
    sessions.set(id, { url: loc, exp: Date.now() + 6 * 3600000, size, mime, publishAt, privacy });
    send(res, 200, { id });
  } catch (e) {
    console.error("YouTube upload start failed:", e.message);
    send(res, e.code === 409 ? 409 : 502, { error: e.code === 409 ? e.message : "Couldn't reach YouTube. Try again in a minute." });
  }
}

// Step 2: the app sends the video file; the server passes it on to YouTube.
async function upload(req, res, id) {
  if (!allowed(req)) return send(res, 403, { error: "Not allowed." });
  const s = sessions.get(id);
  if (!s) return send(res, 404, { error: "That upload expired. Try again." });
  let buf;
  try { buf = await readBody(req, s.size); } catch (e) { return send(res, 413, { error: "The video is bigger than announced." }); }
  if (buf.length !== s.size) return send(res, 400, { error: "The video arrived incomplete. Try again." });
  sessions.delete(id);
  try {
    const token = await accessToken();
    const r = await fetch(s.url, {
      method: "PUT",
      headers: { Authorization: "Bearer " + token, "Content-Type": s.mime, "Content-Length": String(buf.length) },
      body: buf,
      signal: AbortSignal.timeout(15 * 60000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.id) { console.error("YouTube upload failed", r.status, JSON.stringify(d)); return send(res, 502, friendly(d, r.status)); }
    const st = d.status || {};
    console.log(`Uploaded to YouTube: ${d.id}${s.publishAt ? " (goes public " + s.publishAt + ")" : ""}`);
    send(res, 200, { videoId: d.id, url: "https://youtube.com/shorts/" + d.id, privacy: st.privacyStatus || s.privacy, publishAt: st.publishAt || s.publishAt, uploadStatus: st.uploadStatus || "" });
  } catch (e) {
    console.error("YouTube upload failed:", e.message);
    send(res, 502, { error: "The upload to YouTube didn't finish. It will be retried." });
  }
}

// Returns true if the request was a YouTube route
function route(req, res, url) {
  const p = url.pathname;
  if (!p.startsWith("/api/youtube/")) return false;
  const m = req.method;
  if (p === "/api/youtube/status" && m === "GET") status(req, res);
  else if (p === "/api/youtube/connect" && m === "POST") connect(req, res, url);
  else if (p === "/api/youtube/callback" && m === "GET") callback(req, res, url);
  else if (p === "/api/youtube/disconnect" && m === "POST") disconnect(req, res);
  else if (p === "/api/youtube/start" && m === "POST") start(req, res);
  else if (p.startsWith("/api/youtube/upload/") && m === "PUT") upload(req, res, p.slice("/api/youtube/upload/".length));
  else send(res, 404, { error: "Not found" });
  return true;
}

module.exports = { route, configured };
