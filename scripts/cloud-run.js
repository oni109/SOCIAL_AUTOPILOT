// One cloud autopilot run: starts the app's server, opens the app in headless Chrome in
// runner mode, lets the autopilot work until there's nothing left to do (write story parts,
// make and upload videos, publish due posts), saves the data back to the cloud and exits.
// GitHub Actions runs this every hour (.github/workflows/autopilot.yml). Needs: npm i playwright

const { spawn, execSync } = require("child_process");
const path = require("path");

const PORT = Number(process.env.RUNNER_PORT || 3123);
const MAX_MINUTES = Number(process.env.RUN_MINUTES || 40);
const base = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const stamp = () => new Date().toISOString().slice(11, 19);
const say = m => console.log(`[${stamp()}] ${m}`);

async function main() {
  if (!process.env.CLOUD_SECRET) { say("Cloud autopilot isn't set up: add the CLOUD_SECRET secret (see README). Nothing to do."); return 0; }
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], { env: { ...process.env, PORT: String(PORT), APP_KEY: "" }, stdio: ["ignore", "inherit", "inherit"] });
  const stop = () => { try { server.kill(); } catch (_) {} };
  process.on("exit", stop);
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + "/health")).ok) break; } catch (_) {} await sleep(200); }

  // Use the time zone the app was set up in, so "19:00" means 19:00 where you are.
  let tz = "UTC";
  try { const d = await (await fetch(base + "/api/cloud/state")).json();
    if (d.error) throw new Error(d.error);
    if (d.exists) { const s = JSON.parse(d.json); if (s.cloud && s.cloud.tz) tz = s.cloud.tz; } }
  catch (e) { say("Couldn't read the cloud copy: " + e.message); stop(); return 1; }

  const { chromium } = require("playwright");
  const args = ["--autoplay-policy=no-user-gesture-required"];
  let browser;
  try { browser = await chromium.launch({ channel: "chrome", args }); } // GitHub's runners have Chrome installed
  catch (_) {
    try { browser = await chromium.launch({ args }); }
    catch (_) { say("No browser found, installing Chromium…"); execSync("npx playwright install --with-deps chromium", { stdio: "inherit" }); browser = await chromium.launch({ args }); }
  }
  const page = await (await browser.newContext({ timezoneId: tz, viewport: { width: 1280, height: 900 } })).newPage();
  page.on("pageerror", e => say("Page error: " + e.message));
  await page.goto(base + "/?runner=1");

  let R = null;
  for (let i = 0; i < 120 && !(R && (R.ready || R.off || R.error)); i++) { await sleep(500); R = await page.evaluate(() => window.__runner || null); }
  if (!R || R.error) { say("The run couldn't start: " + ((R && R.error) || "the app didn't load.")); await browser.close(); stop(); return R && R.off ? 0 : 1; }
  if (R.off) { say("Cloud autopilot is turned off in the app. Nothing to do."); await browser.close(); stop(); return 0; }
  say(`Autopilot running (time zone ${tz}).`);
  const startLog = await page.evaluate(() => S.log.length ? S.log[S.log.length - 1].t : 0);

  const until = Date.now() + MAX_MINUTES * 60e3; let idle = 0, last = "";
  await sleep(20000);
  while (Date.now() < until) {
    const st = await page.evaluate(() => ({ idle: window.__runnerIdle(), msg: tmp.playMsg || "" }));
    if (st.msg && st.msg !== last) { say(st.msg); last = st.msg; }
    idle = st.idle ? idle + 1 : 0;
    if (idle >= 4) break; // idle across a full autopilot tick (15 s)
    await sleep(5000);
  }
  if (Date.now() >= until) say(`Stopping after ${MAX_MINUTES} minutes; the next run carries on.`);
  const saved = await page.evaluate(() => window.__cloudFlush());
  const out = await page.evaluate(t0 => ({ log: S.log.filter(l => l.t > t0).map(l => (l.kind === "warn" ? "! " : "") + l.msg), err: tmp.cloud.err || "" }), startLog);
  out.log.forEach(l => say("Log: " + l));
  if (!saved) say("Couldn't save to the cloud: " + (out.err || "unknown error"));
  await browser.close(); stop();
  return saved ? 0 : 1;
}

main().then(code => process.exit(code), e => { console.error(e); process.exit(1); });
