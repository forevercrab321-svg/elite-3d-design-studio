#!/usr/bin/env node
// App Store / Google Play screenshots and the Play feature graphic, rendered from the real native
// app web layer (dist-native, served statically like tools/qa-native.mjs) — landscape only (locked).
//
// Every moment is captured at every device class from the same game frame: the page is re-laid-out
// through CDP (Emulation.setDeviceMetricsOverride: CSS size × DPR = the exact store pixel size, a
// landscape screen orientation, and that device's safe-area insets so the UI sits where it does on
// the phone) and grabbed with Page.captureScreenshot. No notch or device frame is drawn: the PNG is
// the full screen, as the device's own screenshot would be. Alpha is stripped (RGB PNG) and every
// file's size / colour type / non-blank pixels are verified before it is written.
//
// Moments (per language):  01 home with a body-kit skin (the real home screen, progress seeded) ·
//   02 tiny machine among small things · 03 big machine wrecking the street · 04 the landmark coming
//   down (Paris) · 05 Halloween hunt (pumpkin carriage, villains rising) · 06 results card.
// Rounds are solo vs AI with the autopilot driving (?test=1 hooks: window.__ARENA__); Math.random is
// replaced by a seeded generator (--seed) so a rerun on the same build gives the same frames.
//
//   node tools/build-portal.mjs native && node tools/store-shots.mjs
//   node tools/store-shots.mjs --langs en --devices ios-6.9 --shots home,tiny      (subset)
//   node tools/store-shots.mjs --no-feature                                         (skip the feature graphic)
//   node tools/store-shots.mjs --feature-only                                       (only the feature graphic)
// Output: release/store/ios/{6.9,6.5,ipad13}/<lang>-0N-<shot>.png,
//         release/store/android/{phone,tablet}/<lang>-0N-<shot>.png, release/store/android/feature-1024x500.png
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const arg = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const list = (n, d) => arg(n, d).split(',').map((s) => s.trim()).filter(Boolean);
const SEED = Number(arg('--seed', 7)); // Halloween round + home
const PARIS_SEED = Number(arg('--paris-seed', 11)); // first seed tried for the Paris round
const outRoot = resolve(root, arg('--out', 'release/store'));

// Store slots (landscape). CSS viewport × DPR = exact accepted pixel size; insets = the device's
// landscape safe area (the UI keeps clear of the sensor housing / home indicator, as on device).
const DEVICES = {
  'ios-6.9': { dir: 'ios/6.9', w: 956, h: 440, dpr: 3, insets: { left: 62, right: 62, top: 0, bottom: 21 } }, // 2868×1320 (iPhone 16/17 Pro Max)
  'ios-6.5': { dir: 'ios/6.5', w: 896, h: 414, dpr: 3, insets: { left: 44, right: 44, top: 0, bottom: 21 } }, // 2688×1242 (iPhone XS Max / 11 Pro Max)
  'ipad13': { dir: 'ios/ipad13', w: 1376, h: 1032, dpr: 2, insets: { left: 0, right: 0, top: 0, bottom: 20 } }, // 2752×2064 (iPad Pro 13″ M4)
  'android-phone': { dir: 'android/phone', w: 960, h: 540, dpr: 2, insets: { left: 0, right: 0, top: 0, bottom: 0 } }, // 1920×1080 (16:9)
  'android-tablet': { dir: 'android/tablet', w: 1280, h: 720, dpr: 2, insets: { left: 0, right: 0, top: 0, bottom: 0 } }, // 2560×1440 (16:9)
};
const SHOTS = ['home', 'tiny', 'huge', 'landmark', 'hunt', 'results'];
const langs = list('--langs', 'zh,en');
const devices = list('--devices', Object.keys(DEVICES).join(','));
const shots = argv.includes('--feature-only') ? [] : list('--shots', SHOTS.join(','));
const feature = !argv.includes('--no-feature');
for (const d of devices) if (!DEVICES[d]) throw new Error(`unknown device "${d}" (${Object.keys(DEVICES).join(', ')})`);
for (const s of shots) if (!SHOTS.includes(s)) throw new Error(`unknown shot "${s}" (${SHOTS.join(', ')})`);
const num = (s) => String(SHOTS.indexOf(s) + 1).padStart(2, '0');

// ── Static server for dist-native ────────────────────────────────────────────────────────────
const dist = resolve(root, 'dist-native');
if (!existsSync(join(dist, 'index.html'))) throw new Error('dist-native missing: run node tools/build-portal.mjs native');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.hdr': 'application/octet-stream', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const server = createServer((req, res) => {
  let f = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const written = [];
let failures = 0;
const fail = (m) => {
  console.log(`FAIL  ${m}`);
  failures++;
};

/** RGBA PNG buffer → verified RGB PNG on disk. */
function writeRgb(buf, file, W, H) {
  const src = PNG.sync.read(buf);
  if (src.width !== W || src.height !== H) return fail(`${relative(root, file)}: captured ${src.width}×${src.height}, want ${W}×${H}`);
  // Canvas-pixel sanity: not blank / not a flat colour (lost WebGL context, unloaded scene).
  let sum = 0;
  let sq = 0;
  const n = W * H;
  for (let i = 0; i < src.data.length; i += 4 * 7) {
    const l = 0.2126 * src.data[i] + 0.7152 * src.data[i + 1] + 0.0722 * src.data[i + 2];
    sum += l;
    sq += l * l;
  }
  const k = Math.ceil(n / 7);
  const mean = sum / k;
  const sd = Math.sqrt(Math.max(0, sq / k - mean * mean));
  if (mean < 12 || sd < 10) return fail(`${relative(root, file)}: looks blank (mean ${mean.toFixed(0)}, sd ${sd.toFixed(0)})`);
  const out = new PNG({ width: W, height: H, colorType: 2, inputHasAlpha: true });
  src.data.copy(out.data);
  const png = PNG.sync.write(out, { colorType: 2, inputHasAlpha: true, deflateLevel: 9 });
  // Verify what is on disk: IHDR size and colour type 2 (truecolour, no alpha), no tRNS chunk.
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const ct = png[25];
  if (w !== W || h !== H || ct !== 2 || png.includes(Buffer.from('tRNS'))) return fail(`${relative(root, file)}: encoded ${w}×${h} colour type ${ct}`);
  mkdirSync(resolve(file, '..'), { recursive: true });
  writeFileSync(file, png);
  written.push({ file: relative(root, file), w, h, kb: Math.round(png.length / 1024), mean: Math.round(mean), sd: Math.round(sd) });
  console.log(`      ${relative(root, file)}  ${w}×${h} RGB  ${Math.round(png.length / 1024)} KB`);
}

/** Seeded Math.random (mulberry32) so reruns on the same build pick the same rivals, skins and frames. */
const seedRandom = (seed) => {
  let a = seed >>> 0;
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

async function openPage(url, init, seed = SEED, dev = 'ios-6.9') {
  const d = DEVICES[dev];
  const ctx = await browser.newContext({ viewport: { width: d.w, height: d.h }, deviceScaleFactor: d.dpr, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.addInitScript(seedRandom, seed);
  if (init) await p.addInitScript(init.fn, init.arg);
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  // Supabase is unreachable in the sandbox (offline vs AI); those network errors are expected.
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_TUNNEL|supabase|net::|WebSocket/i.test(m.text()) && errors.push(m.text()));
  const cdp = await ctx.newCDPSession(p);
  await p.goto(url);
  return { ctx, p, cdp, errors };
}

/** Re-lay-out the page as `dev`, let the game settle, grab the exact-size PNG. */
async function capture({ p, cdp }, dev, settle) {
  const d = DEVICES[dev];
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: d.w, height: d.h, deviceScaleFactor: d.dpr, mobile: true, screenWidth: d.w, screenHeight: d.h, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: d.insets });
  await p.evaluate(() => window.dispatchEvent(new Event('resize')));
  await settle();
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  return { buf: Buffer.from(data, 'base64'), W: d.w * d.dpr, H: d.h * d.dpr };
}

/** Capture `shot` at every device; written at once, or returned for the caller to keep or drop. */
async function allDevices(page, lang, shot, settle, write = true) {
  console.log(`  ${lang} ${num(shot)}-${shot}`);
  const caps = [];
  for (const dev of devices) {
    const { buf, W, H } = await capture(page, dev, settle);
    caps.push({ buf, W, H, file: resolve(outRoot, DEVICES[dev].dir, `${lang}-${num(shot)}-${shot}.png`) });
  }
  if (write) for (const c of caps) writeRgb(c.buf, c.file, c.W, c.H);
  return caps;
}

// ── 01 Home: the real home screen (no test mode), a body kit equipped through saved progress ──
async function home(lang) {
  // The home's flyover canvas is sized when the page loads, so each device gets its own page load
  // (the rounds below re-lay-out one page instead).
  console.log(`  ${lang} ${num('home')}-home`);
  const seedProgress = () => {
    try {
      localStorage.setItem('grow-arena-progress-v1', JSON.stringify({ coins: 1250, unlocked: 3, wins: 4, played: 11, owned: ['dragon', 'pumpkin', 'party', 'air'], skin: 'dragon', horn: 'air', hat: 'none', gifts: [] }));
      localStorage.setItem('grow-arena-city', 'paris');
    } catch {
      /* storage blocked */
    }
  };
  for (const dev of devices) {
    const page = await openPage(`${base}?lang=${lang}`, { fn: seedProgress }, SEED, dev);
    const { p } = page;
    await p.waitForFunction(() => document.querySelector('#ge-hub [data-a="quick"]') && document.querySelector('#ge-boot')?.classList.contains('out'), null, { timeout: 180000 });
    await p.waitForTimeout(1500);
    const { buf, W, H } = await capture(page, dev, () => p.waitForTimeout(1200));
    writeRgb(buf, resolve(outRoot, DEVICES[dev].dir, `${lang}-${num('home')}-home.png`), W, H);
    if (page.errors.length) fail(`home ${lang} ${dev}: page errors ${page.errors.slice(0, 3).join(' | ')}`);
    await page.ctx.close();
  }
}

// ── Rounds: solo vs AI, autopilot, seeded ────────────────────────────────────────────────────
async function round(lang, city, skin, seed) {
  const page = await openPage(`${base}?mode=arena&net=solo&test=1&award=1&quality=high&lang=${lang}&seed=${seed}`, null, seed);
  const { p } = page;
  await p.waitForFunction(() => window.__ARENA__?.ready, null, { timeout: 180000 });
  await p.evaluate(
    async ({ city, skin }) => {
      const A = window.__ARENA__;
      const S = A.session;
      S.setCity(city);
      S.setCosmetics(skin, 'air', 'none');
      S.start();
      const g = () => A.game();
      for (let i = 0; i < 400 && (!g() || g().phase !== 'playing'); i++) {
        A.step(0.25);
        await new Promise((r) => setTimeout(r, 0));
      }
      const G = g();
      window.__ev = [];
      const prev = G.onEvent;
      G.onEvent = (e) => {
        if (['crunch', 'collapse', 'landmark', 'absorb'].includes(e.kind)) window.__ev.push({ t: G.matchTime, ...e });
        prev?.(e);
      };
      // No rival parked between the camera and the player's machine (a clean read of the player).
      window.__clear = () => {
        const L = G.local;
        if (!L?.alive) return false;
        return G.actors.every((a) => a === L || !a.alive || Math.hypot(a.x - L.x, a.z - L.z) > Math.max(10, (a.diameter + L.diameter) * 1.6));
      };
      // Steer at the nearest remaining landmark part (a player choosing to go for the tower).
      window.__aim = () => {
        const a = G.local;
        const left = G.climaxParts.filter((o) => o.state !== 'absorbed');
        const t = left.sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0] ?? { x: 0, z: 0 };
        window.__steer(t);
      };
      // Halloween: turn to face the villains (the camera follows the heading), as a player looking back would.
      window.__face = () => {
        const hs = G.hunt?.hunters ?? [];
        if (!hs.length) return;
        window.__steer({ x: hs.reduce((n, h) => n + h.x, 0) / hs.length, z: hs.reduce((n, h) => n + h.z, 0) / hs.length });
      };
      window.__steer = (t) => {
        const a = G.local;
        const want = Math.atan2(-(t.x - a.x), -(t.z - a.z));
        const diff = Math.atan2(Math.sin(want - a.heading), Math.cos(want - a.heading));
        G.input.override = { forward: Math.abs(diff) > 1.6 ? 0.3 : 1, right: Math.max(-1, Math.min(1, -diff * 2.5)), dash: false, restart: false, tank: true };
      };
      window.__rank = () => [...G.actors].sort((x, y) => y.mass - x.mass).indexOf(G.local) + 1;
      // Is the world point (x, y, z) inside the middle `k` of the screen, in front of the camera?
      window.__onScreen = (x, y, z, k) => {
        const v = G.camera.position.clone().set(x, y, z).project(G.camera);
        return v.z < 1 && Math.abs(v.x) < k && Math.abs(v.y) < k;
      };
      A.autopilot(true);
    },
    { city, skin },
  );
  return page;
}
const state = (p) => p.evaluate(() => { const G = window.__ARENA__.game(); const L = G.local; return { t: G.matchTime, ph: G.phase, alive: !!L?.alive, mass: Math.round(L?.mass ?? 0), d: +(L?.diameter ?? 0).toFixed(1), left: G.climaxLeft?.() ?? null }; });
/** Step until `pred` (evaluated in the page with the state) holds or `tMax`; returns the state. */
const runUntil = (p, tMax, pred, dt = 0.5, aim = false) =>
  p.evaluate(
    async ({ tMax, pred, dt, aim }) => {
      const A = window.__ARENA__;
      const f = new Function('G', 's', `return (${pred})`);
      for (;;) {
        for (let t = 0; t < dt - 1e-6; t += 0.05) {
          if (aim === 'face') window.__face();
          else if (aim) window.__aim();
          A.step(0.05);
        }
        const G = A.game();
        const s = { t: G.matchTime, ph: G.phase, alive: !!G.local?.alive, mass: G.local?.mass ?? 0, d: G.local?.diameter ?? 0, left: G.climaxLeft?.() ?? null, ev: window.__ev };
        if (G.phase !== 'playing' || s.t >= tMax || f(G, s)) return { t: s.t, ph: s.ph, alive: s.alive, mass: Math.round(s.mass), d: +s.d.toFixed(1), left: s.left, hit: s.t < tMax && G.phase === 'playing' };
        await new Promise((r) => setTimeout(r, 0));
      }
    },
    { tMax, pred, dt, aim },
  );
// A few frames of real time after the re-layout so the camera / post-processing settle, then render.
const settleGame = (p) => () => p.evaluate(() => { for (let i = 0; i < 3; i++) window.__ARENA__.step(1 / 60); window.__ARENA__.render(); });
const hud = (p, on) =>
  p.evaluate((on) => {
    let st = document.getElementById('store-nohud');
    if (!on && !st) {
      st = document.createElement('style');
      st.id = 'store-nohud';
      st.textContent = 'body *:not(canvas){visibility:hidden!important}';
      document.head.appendChild(st);
    }
    if (on && st) st.remove();
  }, on);

let featureArt = null; // HUD-free 2048×1000 game render for the Play feature graphic
async function grabFeatureArt(page) {
  const { p, cdp } = page;
  await hud(p, false);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 500, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 0, right: 0, top: 0, bottom: 0 } });
  await p.evaluate(() => window.dispatchEvent(new Event('resize')));
  await settleGame(p)();
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  await hud(p, true);
  return Buffer.from(data, 'base64');
}

/**
 * Paris (level 3): tiny → huge → the Eiffel Tower coming down → results, in one round. A round only
 * counts when this player's machine is the one that topples the tower and finishes first — the AI
 * driving it does not always manage that, so seeds are tried in order (--paris-seed first) and the frames of
 * a failed attempt are thrown away.
 */
async function paris(lang) {
  const want = (s) => shots.includes(s);
  if (!['tiny', 'huge', 'landmark', 'results'].some(want)) return;
  const seeds = [...new Set([PARIS_SEED, 11, 4, 23, 31, 42])];
  for (const seed of seeds) {
    const page = await round(lang, 'paris', 'dragon', seed);
    const { p } = page;
    const settle = settleGame(p);
    const pending = [];
    const grab = async (shot, st = settle) => want(shot) && pending.push(...(await allDevices(page, lang, shot, st, false)));
    // 02 tiny: first clean view of the small machine from 14 s (cones, boxes, cans around it).
    let s = await runUntil(p, 30, 's.t >= 14 && __clear()', 0.25);
    console.log(`  paris ${lang} seed ${seed}: tiny @${s.t.toFixed(1)}s mass ${s.mass}`);
    await grab('tiny');
    // 03 huge: from 175 s, while this machine leads, right after it swallows a truck-class object or bigger.
    s = await runUntil(p, 175, 'false');
    s = await runUntil(p, 236, '__rank() === 1 && __clear() && s.ev.some((e) => e.t > G.matchTime - 0.5 && e.kind === "absorb" && e.cls >= 6)', 0.1);
    if (!s.hit) s = await runUntil(p, 238, '__rank() <= 2 && __clear()', 0.1);
    console.log(`  paris ${lang} seed ${seed}: huge @${s.t.toFixed(1)}s mass ${s.mass} d ${s.d} (event ${s.hit})`);
    await grab('huge');
    // 04 landmark: from 232 s this machine heads for the tower (the camera turns with it). Keep the
    // frame of the opening ("LANDMARK OPEN!" with the tower on screen), then prefer a frame of the
    // tower's parts actually falling, on screen, if the round gives one.
    s = await runUntil(p, 232, 'false');
    await p.evaluate(() => window.__ARENA__.autopilot(false));
    const towerOnScreen = (k) => `G.climaxParts.some((o) => o.state !== 'absorbed' && __onScreen(o.x, o.y + 4, o.z, ${k}))`;
    s = await runUntil(p, 246, `s.t >= 240.4 && __clear() && ${towerOnScreen(0.6)}`, 0.05, true);
    console.log(`  paris ${lang} seed ${seed}: landmark open @${s.t.toFixed(1)}s (hit ${s.hit})`);
    let landmark = want('landmark') ? await allDevices(page, lang, 'landmark', settle, false) : [];
    s = await runUntil(p, 300, `G.climaxParts.some((o) => o.falling && o.state === 'idle' && __onScreen(o.x, o.y + 2, o.z, 0.7))`, 0.05, true);
    if (s.hit) {
      s = await runUntil(p, s.t + 0.4, 'false', 0.05, true);
      console.log(`  paris ${lang} seed ${seed}: landmark falling @${s.t.toFixed(1)}s, parts left ${s.left}`);
      if (want('landmark')) landmark = await allDevices(page, lang, 'landmark', settle, false);
    }
    pending.push(...landmark);
    // 06 results: finish the tower (or let the clock run out), then the results card.
    s = await runUntil(p, 330, 'false', 0.25, true);
    await p.evaluate(async () => { const A = window.__ARENA__; A.game().input.override = null; for (let i = 0; i < 12; i++) { A.step(0.25); await new Promise((r) => setTimeout(r, 0)); } });
    const end = await p.evaluate(() => { const G = window.__ARENA__.game(); return { ph: window.__ARENA__.summary().phase, mine: G.landmarkBy === G.local.id, rank: window.__rank() }; });
    console.log(`  paris ${lang} seed ${seed}: end @${s.t.toFixed(1)}s phase ${end.ph}, toppled by me ${end.mine}, rank ${end.rank}`);
    if (end.ph === 'results' && end.mine && end.rank === 1) {
      await p.waitForTimeout(800);
      await grab('results', async () => { await settle(); await p.waitForTimeout(500); });
      for (const c of pending) writeRgb(c.buf, c.file, c.W, c.H);
      if (page.errors.length) fail(`paris ${lang}: page errors ${page.errors.slice(0, 3).join(' | ')}`);
      await page.ctx.close();
      return;
    }
    await page.ctx.close();
  }
  fail(`paris ${lang}: no seed of ${seeds.join(', ')} had this machine topple the tower and win`);
}

async function halloween(lang) {
  if (!shots.includes('hunt')) return;
  const page = await round(lang, 'halloween', 'pumpkin', SEED);
  const { p } = page;
  // The hunt: villains rise ~305 s; shoot once they are on screen and close (the shrunken player alive).
  let s = await runUntil(p, 301, 'false');
  await p.evaluate(() => window.__ARENA__.autopilot(false));
  // Villains on screen in front of the player (a chaser right behind the camera reads as nothing).
  const seen = (k, dmax) => `s.alive && G.hunt && G.hunt.stage() === "chase" && G.hunt.hunters.filter((h) => Math.hypot(h.x - G.local.x, h.z - G.local.z) < ${dmax} && __onScreen(h.x, 2, h.z, 0.8)).length >= ${k}`;
  s = await runUntil(p, 340, seen(2, 15), 0.05, 'face'); // close enough to read who they are on a store thumbnail
  if (!s.hit) s = await runUntil(p, 345, seen(2, 35), 0.05, 'face');
  if (!s.hit) s = await runUntil(p, 350, seen(1, 45), 0.05, 'face');
  console.log(`  halloween ${lang} hunt @${s.t.toFixed(1)}s (hit ${s.hit}) alive ${s.alive}`);
  if (!s.hit) fail(`halloween ${lang}: no on-screen villain-near-player frame found`);
  await allDevices(page, lang, 'hunt', settleGame(p));
  if (page.errors.length) fail(`halloween ${lang}: page errors ${page.errors.slice(0, 3).join(' | ')}`);
  await page.ctx.close();
}

/**
 * Feature graphic art: its own Paris round with no other captures, so the frame is the same whatever
 * subset of shots / devices is run. The moment the landmark opens, HUD hidden: this player's dragon
 * machine heading for the Eiffel Tower.
 */
async function featureRound() {
  const page = await round('en', 'paris', 'dragon', PARIS_SEED);
  const { p } = page;
  await runUntil(p, 232, 'false');
  await p.evaluate(() => window.__ARENA__.autopilot(false));
  // The tower standing, on screen and not straight behind the machine (left or right of centre).
  const s = await runUntil(p, 246, `s.t >= 240.2 && G.climaxParts.filter((o) => o.state !== 'absorbed').length === G.climaxParts.length && G.climaxParts.some((o) => __onScreen(o.x, o.y + 6, o.z, 0.7) && !__onScreen(o.x, o.y + 6, o.z, 0.12))`, 0.05, true);
  console.log(`  feature art @${s.t.toFixed(1)}s (hit ${s.hit})`);
  if (!s.hit) fail('feature graphic: no frame with the tower standing on screen');
  featureArt = await grabFeatureArt(page);
  await page.ctx.close();
}

// ── Play feature graphic 1024×500: the landmark render + the game's logo lockup ───────────────
async function featureGraphic() {
  const art = `data:image/png;base64,${featureArt.toString('base64')}`;
  // Same lockup and type stack as the home screen logo (HubUi .logo: small accent "GROW", heavy "EVERYTHING").
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{margin:0;box-sizing:border-box}
    html,body{width:1024px;height:500px;background:#101214;overflow:hidden}
    .bg{position:absolute;inset:0;background:url(${art}) center/cover no-repeat}
    .shade{position:absolute;inset:0;background:radial-gradient(ellipse 62% 58% at 0% 0%,rgba(10,11,13,.78) 0%,rgba(10,11,13,.45) 55%,rgba(10,11,13,0) 100%)}
    .logo{position:absolute;left:56px;top:46px;font-family:'Noto Sans SC','PingFang SC','Microsoft YaHei',system-ui,sans-serif;line-height:1;color:#f2efe8;-webkit-font-smoothing:antialiased}
    .g{display:block;font-size:24px;font-weight:800;letter-spacing:.42em;color:#ffb347}
    .e{display:block;font-size:60px;font-weight:900;letter-spacing:.04em;margin-top:8px;text-shadow:0 3px 22px rgba(0,0,0,.5)}
    .rule{width:56px;height:4px;border-radius:2px;background:#ffb347;margin-top:18px}
  </style></head><body><div class="bg"></div><div class="shade"></div>
  <div class="logo"><span class="g">GROW</span><span class="e">EVERYTHING</span><div class="rule"></div></div></body></html>`;
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.setContent(html);
  await p.waitForTimeout(300);
  writeRgb(await p.screenshot({ type: 'png' }), resolve(outRoot, 'android/feature-1024x500.png'), 1024, 500);
  await ctx.close();
}

const t0 = Date.now();
for (const lang of langs) {
  console.log(`── ${lang}`);
  if (shots.includes('home')) await home(lang);
  await paris(lang);
  await halloween(lang);
}
if (feature) {
  await featureRound();
  await featureGraphic();
}
await browser.close();
server.close();
console.log(`${written.length} PNGs in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log(failures ? `${failures} FAIL` : 'ALL PASS');
process.exit(failures ? 1 : 0);
