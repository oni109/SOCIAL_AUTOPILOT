// Downloads Piper (a free, offline text-to-speech engine) and story-narrator voices into ./piper,
// so the app can narrate videos without any account, key or internet connection.
//   npm run get-voice                        -> Piper plus two voices (US male and US female)
//   npm run get-voice -- en_GB-alan-medium    -> adds more voices by name (see README for a list)
// Piper: https://github.com/rhasspy/piper (MIT licence). Voices: https://huggingface.co/rhasspy/piper-voices
// Each voice has its own licence on its download page; most allow any use.

const fs = require("fs");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

const ROOT = path.join(__dirname, "..");
const DIR = path.join(ROOT, "piper");
const VOICES = path.join(DIR, "voices");
const RELEASE = "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/";
const VOICE_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main/";
const DEFAULT_VOICES = ["en_US-ryan-high", "en_US-lessac-medium"];

const ASSETS = {
  "win32-x64": "piper_windows_amd64.zip",
  "linux-x64": "piper_linux_x86_64.tar.gz",
  "linux-arm64": "piper_linux_aarch64.tar.gz",
  "linux-arm": "piper_linux_armv7l.tar.gz",
  "darwin-x64": "piper_macos_x64.tar.gz",
  "darwin-arm64": "piper_macos_aarch64.tar.gz",
};
const exe = path.join(DIR, process.platform === "win32" ? "piper.exe" : "piper");

async function download(url, dest, label, tries = 3) {
  try { return await downloadOnce(url, dest, label); }
  catch (e) {
    if (tries <= 1) throw e;
    console.log(`\n  ${label}: ${e.message}. Trying again…`);
    return download(url, dest, label, tries - 1);
  }
}

async function downloadOnce(url, dest, label) {
  // Give up on a download that stops sending data for a minute, so a stalled connection can't hang forever
  const ctl = new AbortController();
  let stall = setTimeout(() => ctl.abort(new Error("the download stalled")), 60000);
  const r = await fetch(url, { redirect: "follow", headers: { "User-Agent": "autopilot-social" }, signal: ctl.signal });
  if (!r.ok || !r.body) throw new Error(`Download failed (${r.status}): ${url}`);
  const total = Number(r.headers.get("content-length")) || 0;
  let got = 0, shownAt = 0;
  const body = Readable.fromWeb(r.body);
  body.on("data", (c) => {
    clearTimeout(stall); stall = setTimeout(() => ctl.abort(new Error("the download stalled")), 60000);
    got += c.length;
    if (Date.now() - shownAt > 500) { shownAt = Date.now(); process.stdout.write(`\r  ${label}: ${total ? Math.floor((got / total) * 100) + "%" : (got >> 20) + " MB"}   `); }
  });
  const part = dest + ".part";
  try { await pipeline(body, fs.createWriteStream(part)); } finally { clearTimeout(stall); }
  fs.renameSync(part, dest);
  process.stdout.write(`\r  ${label}: done (${(got / 1048576).toFixed(0)} MB)        \n`);
}

async function getPiper() {
  if (fs.existsSync(exe)) { console.log("Piper is already installed."); return; }
  const asset = ASSETS[`${process.platform}-${process.arch}`];
  if (!asset) throw new Error(`Piper has no download for ${process.platform} ${process.arch}. Your computer's built-in voices still work.`);
  console.log("Downloading Piper…");
  const file = path.join(ROOT, asset);
  await download(RELEASE + asset, file, "Piper");
  console.log("Unpacking…");
  // tar comes with Windows 10 and later, macOS and Linux, and it opens .zip files too
  execFileSync("tar", ["-xf", file, "-C", ROOT], { stdio: "inherit" });
  fs.rmSync(file, { force: true });
  if (!fs.existsSync(exe)) throw new Error("Piper didn't unpack where expected: " + exe);
  if (process.platform !== "win32") fs.chmodSync(exe, 0o755);
}

async function getVoice(name) {
  const m = name.match(/^([a-z]{2,3})_([A-Z]{2})-([\w]+)-(x_low|low|medium|high)$/);
  if (!m) throw new Error(`"${name}" isn't a Piper voice name. Names look like en_US-ryan-high (see README).`);
  const url = `${VOICE_BASE}${m[1]}/${m[1]}_${m[2]}/${m[3]}/${m[4]}/${name}.onnx`;
  const model = path.join(VOICES, name + ".onnx");
  if (fs.existsSync(model) && fs.existsSync(model + ".json")) { console.log(`Voice ${name} is already installed.`); return model; }
  console.log(`Downloading the voice ${name}…`);
  await download(url + ".json", model + ".json", name + " settings");
  // Some voices were remade for a newer Piper, which this Piper can't read: skip those before the big download
  const map = JSON.parse(fs.readFileSync(model + ".json", "utf8")).phoneme_id_map || {};
  if (Object.keys(map).some((k) => [...k].length > 1)) {
    fs.rmSync(model + ".json", { force: true });
    console.log(`  Skipped ${name}: it needs a newer Piper. Try another voice from the README list.`);
    return null;
  }
  await download(url, model, name);
  return model;
}

function test(model) {
  const out = path.join(DIR, "test.wav");
  const r = spawnSync(exe, ["--model", model, "--output_file", out], { input: "The night bus never stops here. Until tonight.", encoding: "utf8", timeout: 120000 });
  const ok = r.status === 0 && fs.existsSync(out) && fs.statSync(out).size > 1000;
  if (ok) console.log(`Test: OK. Listen to it: ${out}`);
  else console.log("Test: Piper didn't make a sound file.\n" + String(r.stderr || r.error || "").slice(0, 800));
  return ok;
}

(async () => {
  try {
    fs.mkdirSync(VOICES, { recursive: true });
    await getPiper();
    const names = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_VOICES;
    let last = null;
    for (const n of names) last = (await getVoice(n)) || last;
    if (last && !test(last)) process.exit(1);
    console.log("\nOffline voices are ready. Restart the server (Ctrl+C, then npm start) and pick a voice under");
    console.log("Story studio → Story autopilot → Narrator. Voices marked (offline) run on this computer for free.");
  } catch (e) {
    console.error("\n" + (e.message || e));
    console.error("If a download keeps failing, check your internet connection and run npm run get-voice again.");
    process.exit(1);
  }
})();
