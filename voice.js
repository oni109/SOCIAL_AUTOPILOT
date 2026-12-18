// Story narration: turns text into speech through a voice service, for the narrated story videos.
// Set one key in .env: ELEVENLABS_API_KEY, OPENAI_API_KEY or GOOGLE_TTS_API_KEY (see README).
// With more than one, TTS_PROVIDER picks (elevenlabs, openai or google).

const crypto = require("crypto");

const KEYS = {
  elevenlabs: process.env.ELEVENLABS_API_KEY || "",
  openai: process.env.OPENAI_API_KEY || "",
  google: process.env.GOOGLE_TTS_API_KEY || "",
};
const PROVIDER = (() => {
  const want = (process.env.TTS_PROVIDER || "").toLowerCase();
  if (want && KEYS[want]) return want;
  return ["elevenlabs", "openai", "google"].find((p) => KEYS[p]) || "";
})();
const APP_KEY = process.env.APP_KEY || "";
const OPENAI_MODEL = process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts";
const ELEVEN_MODEL = process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2";
const NAMES = { elevenlabs: "ElevenLabs", openai: "OpenAI", google: "Google" };

const OPENAI_VOICES = [
  ["onyx", "Onyx: deep, male"], ["ash", "Ash: warm, male"], ["echo", "Echo: calm, male"], ["fable", "Fable: storyteller"],
  ["sage", "Sage: soft, female"], ["coral", "Coral: bright, female"], ["nova", "Nova: young, female"], ["shimmer", "Shimmer: clear, female"],
  ["ballad", "Ballad: expressive"], ["verse", "Verse: dramatic"], ["alloy", "Alloy: neutral"],
];
const GOOGLE_VOICES = [
  ["en-US-Neural2-D", "US English: male, deep"], ["en-US-Neural2-J", "US English: male"], ["en-US-Neural2-F", "US English: female"],
  ["en-US-Neural2-H", "US English: female, bright"], ["en-GB-Neural2-B", "British English: male"], ["en-GB-Neural2-A", "British English: female"],
];

let elevenVoices = { at: 0, list: [] };
async function voices() {
  if (PROVIDER === "openai") return OPENAI_VOICES.map(([id, name]) => ({ id, name }));
  if (PROVIDER === "google") return GOOGLE_VOICES.map(([id, name]) => ({ id, name }));
  if (PROVIDER === "elevenlabs") {
    if (Date.now() - elevenVoices.at < 10 * 60000 && elevenVoices.list.length) return elevenVoices.list;
    try {
      const r = await fetch("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": KEYS.elevenlabs }, signal: AbortSignal.timeout(15000) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && Array.isArray(d.voices)) elevenVoices = { at: Date.now(), list: d.voices.slice(0, 60).map((v) => ({ id: v.voice_id, name: String(v.name || v.voice_id) })) };
      else console.error("ElevenLabs voices failed", r.status);
    } catch (e) { console.error("ElevenLabs voices failed:", e.message); }
    return elevenVoices.list;
  }
  return [];
}

// Small memory cache so a preview and the export that follows don't pay twice
const cache = new Map();
function remember(key, value) { cache.set(key, value); if (cache.size > 300) cache.delete(cache.keys().next().value); }

const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 10 * 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 300; // about 25 narrated parts per 10 minutes
}
function allowed(req) {
  if (!APP_KEY) return true;
  const a = Buffer.from(String(req.headers["x-app-key"] || "")), b = Buffer.from(APP_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const send = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };

async function speak(text, voice) {
  if (PROVIDER === "openai") {
    const body = { model: OPENAI_MODEL, voice, input: text, response_format: "mp3" };
    if (/gpt-4o/.test(OPENAI_MODEL)) body.instructions = "You narrate short, gripping story videos. Speak like a skilled storyteller: vivid, suspenseful, natural pace, with tension in dramatic moments.";
    const r = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST", headers: { Authorization: "Bearer " + KEYS.openai, "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw new Error("OpenAI voice error " + r.status + " " + (await r.text()).slice(0, 300));
    return { type: "audio/mpeg", buf: Buffer.from(await r.arrayBuffer()) };
  }
  if (PROVIDER === "elevenlabs") {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
      method: "POST", headers: { "xi-api-key": KEYS.elevenlabs, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: ELEVEN_MODEL }), signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw new Error("ElevenLabs voice error " + r.status + " " + (await r.text()).slice(0, 300));
    return { type: "audio/mpeg", buf: Buffer.from(await r.arrayBuffer()) };
  }
  if (PROVIDER === "google") {
    const r = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize?key=" + encodeURIComponent(KEYS.google), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: { text }, voice: { languageCode: voice.split("-").slice(0, 2).join("-"), name: voice }, audioConfig: { audioEncoding: "MP3", speakingRate: 1.04 } }),
      signal: AbortSignal.timeout(60000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.audioContent) throw new Error("Google voice error " + r.status + " " + JSON.stringify(d).slice(0, 300));
    return { type: "audio/mpeg", buf: Buffer.from(d.audioContent, "base64") };
  }
  throw new Error("no provider");
}

async function status(req, res) {
  if (!PROVIDER) return send(res, 200, { available: false });
  if (!allowed(req)) return send(res, 200, { available: false, keyRequired: true });
  const list = await voices();
  send(res, 200, { available: list.length > 0, provider: NAMES[PROVIDER], voices: list, default: list[0] ? list[0].id : "" });
}

async function synth(req, res) {
  if (!PROVIDER) return send(res, 503, { error: "Narration isn't set up. Add a voice service key to .env (see README)." });
  if (!allowed(req)) return send(res, 403, { error: "Not allowed." });
  if (limited(req.socket.remoteAddress)) return send(res, 429, { error: "Too many narration requests. Try again in a few minutes." });
  let body = "";
  for await (const c of req) { body += c; if (body.length > 20000) return send(res, 413, { error: "Too large" }); }
  let text, voice;
  try { const b = JSON.parse(body); text = String(b.text || "").replace(/\s+/g, " ").trim().slice(0, 600); voice = String(b.voice || ""); } catch (_) { return send(res, 400, { error: "Bad request" }); }
  if (!text) return send(res, 400, { error: "Nothing to say." });
  const ids = (await voices()).map((v) => v.id);
  if (!ids.includes(voice)) voice = ids[0];
  if (!voice) return send(res, 503, { error: "No voices are available from the voice service." });
  const key = crypto.createHash("sha1").update(PROVIDER + "|" + voice + "|" + text).digest("hex");
  try {
    let out = cache.get(key);
    if (!out) { out = await speak(text, voice); remember(key, out); }
    res.writeHead(200, { "Content-Type": out.type, "Content-Length": out.buf.length, "Cache-Control": "private, max-age=86400" });
    res.end(out.buf);
  } catch (e) {
    console.error(e.message);
    send(res, 502, { error: "The voice service didn't answer. Check your key and credit." });
  }
}

function route(req, res, url) {
  if (url.pathname === "/api/voice/status" && req.method === "GET") { status(req, res); return true; }
  if (url.pathname === "/api/voice" && req.method === "POST") { synth(req, res); return true; }
  return false;
}

module.exports = { route, provider: () => NAMES[PROVIDER] || "" };
