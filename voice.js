// Story narration: turns text into speech for the narrated story videos.
// Online voices: set one key in .env: ELEVENLABS_API_KEY, OPENAI_API_KEY or GOOGLE_TTS_API_KEY.
// With more than one, TTS_PROVIDER picks (elevenlabs, openai or google).
// Offline voices (free, no key, nothing leaves your computer):
//   - Piper: natural-sounding voices. Run `npm run get-voice` once to download it into ./piper,
//     or point PIPER_PATH at piper(.exe) and PIPER_VOICES at a folder of .onnx voices.
//   - Your computer's own voices: Windows (built in), macOS (say) or Linux (espeak-ng, if installed).
// Set OFFLINE_VOICES=off to hide the offline voices. See README.

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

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

// ---------- emotion ----------
// Each scene says how it feels (its mood, and its beat: hook, build, twist, cliff or end).
// rate: speaking speed (1 = normal). pause: seconds of silence between sentences.
// tone: how an expressive online voice should sound. pitch: semitones for Google voices.
// How each mood is read. A storyteller holding a crowd keeps the pace up and lets punctuation do the
// pausing: pause is the silence between sentences, rate the speed (1 is normal).
const FEEL = {
  eerie: { rate: 0.95, pause: 0.3, tone: "hushed and eerie, like telling a ghost story to a crowd that's leaning in", pitch: -1.5 },
  dark: { rate: 0.96, pause: 0.28, tone: "low, grave and ominous, every word heavy", pitch: -2 },
  tense: { rate: 1.06, pause: 0.18, tone: "tense and urgent, pulling the crowd to the edge of their seats", pitch: 0 },
  mysterious: { rate: 0.98, pause: 0.24, tone: "curious and mysterious, drawing the listeners in", pitch: -0.5 },
  sad: { rate: 0.94, pause: 0.32, tone: "soft and heartbroken, letting the crowd feel the loss", pitch: -1 },
  romantic: { rate: 0.97, pause: 0.24, tone: "warm, tender and intimate", pitch: 0.5 },
  hopeful: { rate: 1.03, pause: 0.2, tone: "warm and rising with hope", pitch: 1 },
  epic: { rate: 1.0, pause: 0.22, tone: "grand, powerful and stirring, like a storyteller at a big gathering", pitch: -0.5 },
  action: { rate: 1.13, pause: 0.12, tone: "fast, breathless and thrilling", pitch: 0.5 },
  calm: { rate: 1.03, pause: 0.2, tone: "clear, warm and engaging", pitch: 0 },
  funny: { rate: 1.07, pause: 0.18, tone: "playful, lively and amused", pitch: 1.5 },
};
const BEAT_FEEL = {
  hook: { rate: 1.06, pause: 0.18, tone: "a gripping, energetic opening that makes everyone stop and listen" },
  twist: { rate: 0.94, pause: 0.4, tone: "shocked, letting the reveal land, with a short pause before the key words" },
  cliff: { rate: 0.93, pause: 0.42, tone: "suspenseful and chilling, leaving the crowd desperate for more" },
  end: { rate: 1.04, pause: 0.2, tone: "friendly, upbeat and inviting" },
};
function delivery(mood, beat) {
  const m = FEEL[mood] || FEEL.tense, b = BEAT_FEEL[beat];
  if (!b) return { ...m, beat: beat || "" };
  // the beat sets the pace; the mood still colours the tone
  return { rate: beat === "hook" || beat === "end" ? b.rate : Math.min(b.rate, m.rate), pause: Math.max(b.pause, beat === "end" ? 0 : m.pause), tone: beat === "end" ? b.tone : m.tone + "; " + b.tone, pitch: m.pitch, beat };
}
// Offline voices skip "…" and some symbols, so turn them into punctuation they do pause on
function speechText(t) {
  return String(t)
    .replace(/[*_#~^<>{}\[\]|\\]/g, " ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/[“”«»„]/g, '"').replace(/[‘’‚]/g, "'")
    .replace(/\.{3,}|…+/g, "…")
    .replace(/\s*…\s*(?=["')]*\s*$|["')])/g, ".")   // trailing off at the end of a line or a quote: a full stop
    .replace(/\s*…\s*/g, ", ")                       // a dramatic pause mid-line: the voice pauses on a comma
    .replace(/\s*[—–]\s*|\s+-\s+/g, ", ")          // dashes: a short pause
    .replace(/([,!?;:])(?=[A-Za-z])/g, "$1 ").replace(/([a-z]{2})\.(?=[A-Z])/g, "$1. ")  // missing space after punctuation
    .replace(/\s+([,.!?;:])/g, "$1").replace(/,\s*(?=[,.!?;:])/g, "").replace(/^[,\s]+/, "")
    .replace(/\s+/g, " ").trim();
}
const feelKey = (f) => [f.rate, f.pause, f.pitch, f.beat].join(",");

// ---------- offline voices ----------
const OFFLINE = String(process.env.OFFLINE_VOICES || "on").toLowerCase() !== "off";
const ROOT = __dirname;
const exe = (n) => (process.platform === "win32" ? n + ".exe" : n);
const PIPER = process.env.PIPER_PATH || path.join(ROOT, "piper", exe("piper"));
const PIPER_VOICES = process.env.PIPER_VOICES || path.join(ROOT, "piper", "voices");

function run(cmd, args, { input, env, timeout = 90000 } = {}) {
  return new Promise((resolve) => {
    let out = "", err = "", done = false;
    let p;
    try { p = spawn(cmd, args, { env: { ...process.env, ...(env || {}) }, windowsHide: true }); }
    catch (e) { return resolve({ code: -1, out: "", err: e.message }); }
    const fin = (code) => { if (!done) { done = true; clearTimeout(timer); resolve({ code, out, err }); } };
    const timer = setTimeout(() => { try { p.kill(); } catch (_) {} fin(-2); }, timeout);
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("error", (e) => { err += e.message; fin(-1); });
    p.on("close", fin);
    if (input != null) { p.stdin.on("error", () => {}); p.stdin.end(input, "utf8"); }
  });
}
const tmpFile = (ext) => path.join(os.tmpdir(), "autopilot-voice-" + crypto.randomBytes(6).toString("hex") + ext);
const GENDER = { ryan: "male", joe: "male", john: "male", norman: "male", bryce: "male", kusal: "male", alan: "male", hfc_male: "male", northern_english_male: "male",
  lessac: "female", amy: "female", kristin: "female", kathleen: "female", ljspeech: "female", hfc_female: "female", jenny_dioco: "female", alba: "female", southern_english_female: "female" };
// "en_US-ryan-high.onnx" -> "Ryan: male, US English, high quality"
function pretty(file) {
  const m = file.replace(/\.onnx$/, "").match(/^([a-z]{2,3})_([A-Z]{2})-(.+?)(?:-(x_low|low|medium|high))?$/);
  if (!m) return file.replace(/\.onnx$/, "");
  const lang = m[1] === "en" ? ({ US: "US English", GB: "British English" }[m[2]] || "English (" + m[2] + ")") : m[1] + "-" + m[2];
  const who = m[3].replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const sex = GENDER[m[3]] ? GENDER[m[3]] + ", " : "";
  return `${who}: ${sex}${lang}${m[4] ? ", " + m[4].replace("x_", "extra ") + " quality" : ""}`;
}
const PS_LIST = "Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name + '|' + $_.VoiceInfo.Gender + '|' + $_.VoiceInfo.Culture }";
const PS_SAY = "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; if($env:TTS_VOICE){ $s.SelectVoice($env:TTS_VOICE) }; $s.Rate=[int]$env:TTS_RATE; $s.SetOutputToWaveFile($env:TTS_OUT); $s.Speak([IO.File]::ReadAllText($env:TTS_IN,[Text.Encoding]::UTF8)); $s.Dispose()";
const ESPEAK_VOICES = [["en-us", "US English: male"], ["en-us+f3", "US English: female"], ["en-gb", "British English: male"], ["en-gb+f3", "British English: female"]];

let local = null; // { at, list: [{ id, name }], engines: { piper, system } }
// Some voices were remade for a newer Piper (their phonemes have more than one letter); this Piper can't read them
function piperCanRead(json) {
  try { return !Object.keys(JSON.parse(fs.readFileSync(json, "utf8")).phoneme_id_map || {}).some((k) => [...k].length > 1); } catch (_) { return false; }
}
async function findLocal() {
  if (!OFFLINE) return { list: [], engines: {} };
  if (local && Date.now() - local.at < 10 * 60000) return local;
  const list = [], engines = {};
  // Piper: every .onnx voice (with its .onnx.json) in PIPER_VOICES
  try {
    if (fs.existsSync(PIPER)) {
      const st = fs.statSync(PIPER_VOICES);
      const files = st.isDirectory() ? fs.readdirSync(PIPER_VOICES).filter((f) => f.endsWith(".onnx")).map((f) => path.join(PIPER_VOICES, f)) : [PIPER_VOICES];
      const rank = (f) => (/-high\.onnx$/.test(f) ? 0 : /-medium\.onnx$/.test(f) ? 1 : 2); // best quality first
      files.filter((f) => fs.existsSync(f + ".json") && piperCanRead(f + ".json")).sort((x, y) => rank(x) - rank(y) || x.localeCompare(y))
        .forEach((f) => list.push({ id: "piper:" + path.basename(f), name: pretty(path.basename(f)) + " (offline)" }));
      if (list.length) engines.piper = true;
    }
  } catch (_) {}
  // The computer's own voices
  if (process.platform === "win32") {
    const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", PS_LIST], { timeout: 30000 });
    r.out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((l) => { const [name, gender, culture] = l.split("|");
      list.push({ id: "sys:" + name, name: `${name.replace(/^Microsoft /, "").replace(/ Desktop$/, "")}: ${String(gender || "").toLowerCase()}, ${culture || ""} (built into Windows)` }); });
    if (r.code === 0 && r.out.trim()) engines.system = "windows";
  } else if (process.platform === "darwin") {
    const r = await run("say", ["-v", "?"], { timeout: 15000 });
    r.out.split("\n").forEach((l) => { const m = l.match(/^(.+?)\s{2,}([a-z]{2}[_-][A-Za-z]+)\s+#/); if (m && /^en/.test(m[2])) list.push({ id: "sys:" + m[1].trim(), name: `${m[1].trim()}: ${m[2]} (built into macOS)` }); });
    if (r.code === 0) engines.system = "mac";
  } else {
    for (const bin of ["espeak-ng", "espeak"]) {
      const r = await run(bin, ["--version"], { timeout: 10000 });
      if (r.code === 0) { engines.system = bin; ESPEAK_VOICES.forEach(([id, name]) => list.push({ id: "sys:" + id, name: name + " (eSpeak, robotic)" })); break; }
    }
  }
  local = { at: Date.now(), list: list.slice(0, 60), engines };
  return local;
}

async function speakLocal(text, voice, feel) {
  const out = tmpFile(".wav"), cleanup = [out];
  try {
    let r;
    if (voice.startsWith("piper:")) {
      const name = voice.slice(6), dir = fs.statSync(PIPER_VOICES).isDirectory() ? PIPER_VOICES : path.dirname(PIPER_VOICES);
      const model = path.join(dir, path.basename(name));
      // length_scale > 1 is slower; noise settings a little above Piper's defaults give livelier, less flat speech
      r = await run(PIPER, ["--model", model, "--output_file", out, "--sentence_silence", String(feel.pause), "--length_scale", (1 / feel.rate).toFixed(3), "--noise_scale", "0.8", "--noise_w", "0.9"], { input: text });
    } else if (process.platform === "win32") {
      const inp = tmpFile(".txt"); cleanup.push(inp); fs.writeFileSync(inp, text, "utf8");
      r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", PS_SAY], { env: { TTS_IN: inp, TTS_OUT: out, TTS_VOICE: voice.slice(4), TTS_RATE: String(Math.round((feel.rate - 1) * 10)) } });
    } else if (process.platform === "darwin") {
      const inp = tmpFile(".txt"); cleanup.push(inp); fs.writeFileSync(inp, text, "utf8");
      r = await run("say", ["-v", voice.slice(4), "-r", String(Math.round(180 * feel.rate)), "-f", inp, "-o", out, "--data-format=LEI16@22050"]);
    } else {
      const inp = tmpFile(".txt"); cleanup.push(inp); fs.writeFileSync(inp, text, "utf8");
      r = await run((local && local.engines.system) || "espeak-ng", ["-v", voice.slice(4), "-s", String(Math.round(160 * feel.rate)), "-g", String(Math.round(feel.pause * 20)), "-f", inp, "-w", out]);
    }
    if (r.code !== 0 || !fs.existsSync(out) || fs.statSync(out).size < 100) throw new Error("Offline voice failed (" + r.code + "): " + (r.err || "").slice(0, 300));
    return { type: "audio/wav", buf: fs.readFileSync(out) };
  } finally { cleanup.forEach((f) => fs.rm(f, { force: true }, () => {})); }
}
const isLocal = (v) => /^(piper|sys):/.test(v || "");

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

async function speak(text, voice, feel) {
  if (PROVIDER === "openai") {
    const body = { model: OPENAI_MODEL, voice, input: text, response_format: "mp3" };
    if (/gpt-4o/.test(OPENAI_MODEL)) body.instructions = `You are a gifted storyteller telling a gripping story to a live crowd, with energy, emotion and enthusiasm, so everyone hangs on every word. For this line, sound ${feel.tone}. Follow the punctuation: brief pauses at commas, a real breath at "…", rising questions, punch on exclamations. Keep the pace lively; never drag.`;
    else body.speed = feel.rate;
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
      // Lower stability and more style give a more emotional read; calm lines stay steadier
      body: JSON.stringify({ text, model_id: ELEVEN_MODEL, voice_settings: { stability: feel.beat === "end" ? 0.5 : 0.32, similarity_boost: 0.75, style: feel.beat === "twist" || feel.beat === "cliff" ? 0.65 : 0.45, use_speaker_boost: true, speed: Math.max(0.8, Math.min(1.15, feel.rate)) } }), signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw new Error("ElevenLabs voice error " + r.status + " " + (await r.text()).slice(0, 300));
    return { type: "audio/mpeg", buf: Buffer.from(await r.arrayBuffer()) };
  }
  if (PROVIDER === "google") {
    const r = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize?key=" + encodeURIComponent(KEYS.google), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: { text }, voice: { languageCode: voice.split("-").slice(0, 2).join("-"), name: voice }, audioConfig: { audioEncoding: "MP3", speakingRate: +(1.04 * feel.rate).toFixed(2), pitch: feel.pitch || 0 } }),
      signal: AbortSignal.timeout(60000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.audioContent) throw new Error("Google voice error " + r.status + " " + JSON.stringify(d).slice(0, 300));
    return { type: "audio/mpeg", buf: Buffer.from(d.audioContent, "base64") };
  }
  throw new Error("no provider");
}

// Online voices first, then offline ones (Piper before the computer's own voices)
async function allVoices() {
  const online = PROVIDER ? await voices() : [], off = await findLocal();
  return { list: [...online, ...off.list], online: online.length, offline: off.list.length };
}
async function status(req, res) {
  if (!allowed(req)) return send(res, 200, { available: false, keyRequired: true });
  const v = await allVoices();
  const name = [v.online ? NAMES[PROVIDER] : "", v.offline ? "offline" : ""].filter(Boolean).join(" and ");
  send(res, 200, { available: v.list.length > 0, provider: name, offline: v.offline > 0, voices: v.list, default: v.list[0] ? v.list[0].id : "" });
}

async function synth(req, res) {
  if (!allowed(req)) return send(res, 403, { error: "Not allowed." });
  if (limited(req.socket.remoteAddress)) return send(res, 429, { error: "Too many narration requests. Try again in a few minutes." });
  let body = "";
  for await (const c of req) { body += c; if (body.length > 20000) return send(res, 413, { error: "Too large" }); }
  let text, voice, feel;
  try {
    const b = JSON.parse(body); text = String(b.text || "").replace(/\s+/g, " ").trim().slice(0, 600); voice = String(b.voice || "");
    feel = delivery(String(b.mood || ""), String(b.beat || ""));
  } catch (_) { return send(res, 400, { error: "Bad request" }); }
  if (!text) return send(res, 400, { error: "Nothing to say." });
  const ids = (await allVoices()).list.map((v) => v.id);
  if (!ids.includes(voice)) voice = ids[0];
  if (!voice) return send(res, 503, { error: "No voices are set up. Run npm run get-voice for a free offline voice, or add a voice service key (see README)." });
  const key = crypto.createHash("sha1").update((isLocal(voice) ? "local" : PROVIDER) + "|" + voice + "|" + feelKey(feel) + "|" + text).digest("hex");
  try {
    let out = cache.get(key);
    if (!out) { out = isLocal(voice) ? await speakLocal(speechText(text), voice, feel) : await speak(text, voice, feel); remember(key, out); }
    res.writeHead(200, { "Content-Type": out.type, "Content-Length": out.buf.length, "Cache-Control": "private, max-age=86400" });
    res.end(out.buf);
  } catch (e) {
    console.error(e.message);
    send(res, 502, { error: isLocal(voice) ? "The offline voice didn't work. See the server window for details." : "The voice service didn't answer. Check your key and credit." });
  }
}

function route(req, res, url) {
  if (url.pathname === "/api/voice/status" && req.method === "GET") { status(req, res); return true; }
  if (url.pathname === "/api/voice" && req.method === "POST") { synth(req, res); return true; }
  return false;
}

// One line for the server's startup message
async function describe() {
  const off = await findLocal();
  const parts = [];
  if (PROVIDER) parts.push(NAMES[PROVIDER] + " voices");
  if (off.engines.piper) parts.push("offline Piper voices");
  if (off.engines.system) parts.push("your computer's built-in voices");
  return parts.length ? "Story narration: " + parts.join(", ") + "."
    : "Note: story narration is off. Run npm run get-voice for a free offline voice, or add a voice service key (see README).";
}

module.exports = { speechText, route, provider: () => NAMES[PROVIDER] || "", describe };
