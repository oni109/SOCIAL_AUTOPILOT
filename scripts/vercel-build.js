// Build step for hosting on Vercel: installs Piper with one voice (Ryan, the same male narrator
// as on your PC) so it fits Vercel's size limit, then tidies the folder so it bundles cleanly.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const DIR = path.join(__dirname, "..", "piper");
const voice = process.env.VERCEL_VOICE || "en_US-ryan-high";
execFileSync(process.execPath, [path.join(__dirname, "get-voice.js"), voice], { stdio: "inherit" });

// Replace library links with real copies (some bundlers drop links) and remove what isn't needed
for (const name of fs.readdirSync(DIR)) {
  const f = path.join(DIR, name);
  const st = fs.lstatSync(f);
  if (st.isSymbolicLink()) { const real = fs.realpathSync(f); fs.unlinkSync(f); fs.copyFileSync(real, f); }
}
for (const extra of ["test.wav", "pkgconfig", "libtashkeel_model.ort", "libespeak-ng.so", "libonnxruntime.so", "libpiper_phonemize.so"]) fs.rmSync(path.join(DIR, extra), { recursive: true, force: true });
console.log("Piper is ready for Vercel.");
