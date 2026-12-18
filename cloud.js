// Cloud autopilot: keeps the app's data in your GitHub repo, encrypted, so a scheduled
// GitHub Actions run (.github/workflows/autopilot.yml) can run the autopilot while your
// computer is off, and every browser you use sees the same queue and stories.
// The data lives in one file on its own branch (default "autopilot-data"). It is encrypted
// with CLOUD_SECRET (AES-256-GCM), so it stays private even in a public repo.
// Needs: CLOUD_SECRET, CLOUD_TOKEN (a GitHub token that can write the repo's contents) and
// CLOUD_REPO (owner/name). Inside GitHub Actions the workflow fills in the token and repo.

const crypto = require("crypto");

const SECRET = process.env.CLOUD_SECRET || "";
const TOKEN = process.env.CLOUD_TOKEN || "";
const REPO = process.env.CLOUD_REPO || process.env.GITHUB_REPOSITORY || "";
const BRANCH = process.env.CLOUD_BRANCH || "autopilot-data";
const FILE = "autopilot-state.enc";
const APP_KEY = process.env.APP_KEY || "";
const API = "https://api.github.com";
const MAX_STATE = 20 * 1024 * 1024;

const configured = () => !!(SECRET && TOKEN && /^[\w.-]+\/[\w.-]+$/.test(REPO));

// ---------- encryption ----------
const keys = new Map(); // salt -> key (scrypt is slow on purpose; don't redo it on every poll)
function keyFor(salt) {
  const id = salt.toString("base64");
  if (!keys.has(id)) { keys.set(id, crypto.scryptSync(SECRET, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })); if (keys.size > 20) keys.delete(keys.keys().next().value); }
  return keys.get(id);
}
let writeSalt = null;
function encrypt(text) {
  if (!writeSalt) writeSalt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", keyFor(writeSalt), iv);
  const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return JSON.stringify({ v: 1, alg: "aes-256-gcm+scrypt", salt: writeSalt.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") });
}
function decrypt(raw) {
  const o = JSON.parse(raw);
  const d = crypto.createDecipheriv("aes-256-gcm", keyFor(Buffer.from(o.salt, "base64")), Buffer.from(o.iv, "base64"));
  d.setAuthTag(Buffer.from(o.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(o.data, "base64")), d.final()]).toString("utf8");
}

// ---------- GitHub ----------
function gh(path, opts = {}) {
  return fetch(API + path, { ...opts, headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + TOKEN, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "autopilot-social", ...(opts.headers || {}) } });
}
const enc = encodeURIComponent;
let meta = { etag: "", sha: "", json: "" }; // last copy read, so polls cost nothing when it hasn't changed

async function readState() {
  const r = await gh(`/repos/${REPO}/contents/${FILE}?ref=${enc(BRANCH)}`, { headers: meta.etag ? { "If-None-Match": meta.etag } : {} });
  if (r.status === 304 && meta.sha) return { exists: true, sha: meta.sha, json: meta.json };
  if (r.status === 404) { meta = { etag: "", sha: "", json: "" }; return { exists: false }; }
  if (!r.ok) throw httpErr(r.status, await r.text());
  const f = await r.json();
  let b64 = f.content || "";
  if (!b64 && f.sha) { // files over 1 MB come back without content; fetch the blob instead
    const b = await gh(`/repos/${REPO}/git/blobs/${f.sha}`);
    if (!b.ok) throw httpErr(b.status, await b.text());
    b64 = (await b.json()).content || "";
  }
  let json;
  try { json = decrypt(Buffer.from(b64, "base64").toString("utf8")); }
  catch (e) { throw Object.assign(new Error("The cloud copy can't be opened with this CLOUD_SECRET. Use the same secret everywhere."), { code: 409 }); }
  meta = { etag: r.headers.get("etag") || "", sha: f.sha, json };
  return { exists: true, sha: f.sha, json };
}

async function ensureBranch() {
  const repo = await gh(`/repos/${REPO}`);
  if (!repo.ok) throw httpErr(repo.status, await repo.text());
  const def = (await repo.json()).default_branch;
  const ref = await gh(`/repos/${REPO}/git/ref/heads/${enc(def)}`);
  if (!ref.ok) throw httpErr(ref.status, await ref.text());
  const sha = (await ref.json()).object.sha;
  const c = await gh(`/repos/${REPO}/git/refs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref: "refs/heads/" + BRANCH, sha }) });
  if (!c.ok && c.status !== 422) throw httpErr(c.status, await c.text()); // 422: it already exists
}

async function writeState(json, baseSha) {
  const body = { message: "Autopilot data update", content: Buffer.from(encrypt(json)).toString("base64"), branch: BRANCH };
  if (baseSha) body.sha = baseSha;
  const put = () => gh(`/repos/${REPO}/contents/${FILE}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let r = await put();
  if (r.status === 404 || (r.status === 422 && /branch/i.test(await r.clone().text()))) { await ensureBranch(); r = await put(); }
  if (r.status === 409 || r.status === 422) return { conflict: true }; // someone saved since baseSha: merge and try again
  if (!r.ok) throw httpErr(r.status, await r.text());
  const sha = (await r.json()).content.sha;
  meta = { etag: "", sha, json };
  return { sha };
}

function httpErr(status, text) {
  let msg = "GitHub said " + status + ".";
  if (status === 401) msg = "GitHub didn't accept CLOUD_TOKEN. Make a new token (see README).";
  else if (status === 403) msg = "CLOUD_TOKEN can't write to " + REPO + ". Give it Contents: Read and write (see README).";
  else if (status === 404) msg = "GitHub can't find " + REPO + ". Check CLOUD_REPO and the token's repository access.";
  console.error("Cloud autopilot:", msg, String(text || "").slice(0, 200));
  return Object.assign(new Error(msg), { code: 502 });
}

// ---------- routes ----------
function allowed(req) {
  if (!APP_KEY) { const a = req.socket.remoteAddress || ""; return ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(a) && !req.headers["x-forwarded-for"]; }
  const a = Buffer.from(String(req.headers["x-app-key"] || "")), b = Buffer.from(APP_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function send(res, code, obj) { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); }
function readBody(req) {
  return new Promise((ok, bad) => { const parts = []; let n = 0;
    req.on("data", c => { n += c.length; if (n > MAX_STATE) { bad(Object.assign(new Error("Too big."), { code: 413 })); req.destroy(); } else parts.push(c); });
    req.on("end", () => ok(Buffer.concat(parts).toString("utf8"))); req.on("error", bad); });
}

let queue = Promise.resolve(); // one GitHub write at a time
function route(req, res, url) {
  if (!url.pathname.startsWith("/api/cloud/")) return false;
  const p = url.pathname.slice("/api/cloud/".length);
  (async () => {
    if (p === "status" && req.method === "GET") return send(res, 200, { available: configured(), allowed: allowed(req), repo: configured() ? REPO : "", branch: BRANCH });
    if (!configured()) return send(res, 404, { error: "Cloud autopilot isn't set up on this server (see README)." });
    if (!allowed(req)) return send(res, 401, { error: "This server needs its app key." });
    if (p === "state" && req.method === "GET") {
      const s = await readState();
      if (!s.exists) return send(res, 200, { exists: false });
      if (url.searchParams.get("sha") === s.sha) return send(res, 200, { exists: true, sha: s.sha, same: true });
      return send(res, 200, { exists: true, sha: s.sha, json: s.json });
    }
    if (p === "state" && req.method === "PUT") {
      const b = JSON.parse(await readBody(req) || "{}");
      if (typeof b.json !== "string" || !b.json.startsWith("{")) return send(res, 400, { error: "Nothing to save." });
      const out = await (queue = queue.catch(() => {}).then(() => writeState(b.json, b.baseSha || "")));
      return send(res, out.conflict ? 409 : 200, out);
    }
    send(res, 404, { error: "Not found." });
  })().catch(e => send(res, e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.message || "Cloud sync failed." }));
  return true;
}

module.exports = { route, configured, readState };
