// Touch joystick feel probe (Task 3, mobile UI plan): drives the floating joystick with real CDP
// touch events like a thumb (touch down, then a short drag over a few frames), steps the game at
// the fixed 1/60 s tick and measures, per scenario:
//   launch   — time from touch-down to 90 % of top speed (a 45 px "comfortable" thumb throw, and a
//              full 80 px throw), plus the speed ratio reached;
//   turn90 / turn180 — after driving up the screen, the thumb swings to the right / pulls down:
//              heading settle time (|error| < 5° for good), overshoot past the target, heading-rate
//              reversals (wobble), and camera lag (time until the camera sits within 10° of the heading);
//   reaim    — hold the thumb right while the camera swings round, then swing it back up: time for
//              the heading to settle on "up the screen as it is now";
//   tremble  — a light 12 px off-axis touch with ±1.5 px noise for 2.5 s: net rotation and reversals
//              (must hold a direction, never slowly orbit);
//   repress  — drive, turn right, lift the thumb for 0.15 s and push "up" again: how far the machine
//              swerves away from the way it was facing (0° = "up" means straight ahead);
//   jitter   — touch down at rest and wiggle 3 px (a resting thumb): heading change and metres moved.
// The rivals are frozen far away and the machine is reset to the spawn for each scenario so
// the numbers compare across builds.  `node tools/feel/stick.mjs [base] [--mass 2000] [--steer 0.7]` (steering sensitivity setting)
import { chromium } from '@playwright/test';
const args = process.argv.slice(2);
const base = args.find((a) => a.startsWith('http')) ?? 'http://127.0.0.1:5195/game/';
const mass = args.includes('--mass') ? Number(args[args.indexOf('--mass') + 1]) : 0;
const steer = args.includes('--steer') ? Number(args[args.indexOf('--steer') + 1]) : 1;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true });
const p = await ctx.newPage();
await p.addInitScript((steer) => localStorage.setItem('grow-settings-v1', JSON.stringify({ steer })), steer);
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto(`${base}?mode=arena&net=solo&test=1&quality=low&name=You&lang=en`);
await p.waitForFunction(() => window.__ARENA__?.ready, null, { timeout: 180000 });
await p.evaluate(async () => { const S = __ARENA__.session; S.setCity('paris'); S.start(); const g = () => __ARENA__.game(); for (let i = 0; i < 400 && (!g() || g().phase !== 'playing'); i++) { __ARENA__.step(0.25); await new Promise((r) => setTimeout(r, 0)); } });
const spawn = await p.evaluate((mass) => {
  const g = __ARENA__.game();
  // Rivals stay in the round (a round with one machine ends) but are frozen far away.
  g.actors.filter((a) => a !== g.local).forEach((a, i) => Object.assign(a, { stunUntil: 1e9, invulnerableUntil: 1e9, x: (i % 2 ? 1 : -1) * 400, z: (i < 2 ? 1 : -1) * 400 }));
  const a = g.local;
  a.invulnerableUntil = 1e9;
  if (mass) g.setMass(a, mass);
  return { x: a.x, z: a.z, h: a.heading };
}, mass);
const cdp = await ctx.newCDPSession(p);
const O = { x: 150, y: 250 };
// Chrome delivers pointermove aligned to animation frames: wait one frame so the move has landed.
const touch = async (type, dx = 0, dy = 0) => {
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: O.x + dx, y: O.y + dy, id: 1 }] });
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))));
};
const log = [];
const frames = (n) =>
  p.evaluate((n) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      __ARENA__.step(1 / 60);
      const g = __ARENA__.game();
      const a = g.local;
      out.push({ t: g.matchTime, h: a.heading, v: a.speed, top: g.topSpeed(a), cam: g.rig.yaw, x: a.x, z: a.z });
    }
    return out;
  }, n);
const run = async (n) => { const s = await frames(n); log.push(...s); return s; };
const reset = () =>
  p.evaluate((s) => {
    const g = __ARENA__.game();
    const a = g.local;
    Object.assign(a, { x: s.x, z: s.z, heading: s.h, speed: 0, dashTime: 0 });
    g.rig.snap(a.x, a.z, a.heading, a.diameter);
  }, spawn);
/** A thumb drag from (fx,fy) to (tx,ty) (px from the touch-down point) over `n` frames along an arc around the stick centre. */
async function drag(fx, fy, tx, ty, n = 4, arc = true) {
  const r0 = Math.hypot(fx, fy), r1 = Math.hypot(tx, ty);
  let a0 = Math.atan2(fy, fx), a1 = Math.atan2(ty, tx);
  let da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
  for (let k = 1; k <= n; k++) {
    const f = k / n;
    const [x, y] = arc && r0 > 5 && r1 > 5 ? [Math.cos(a0 + da * f) * (r0 + (r1 - r0) * f), Math.sin(a0 + da * f) * (r0 + (r1 - r0) * f)] : [fx + (tx - fx) * f, fy + (ty - fy) * f];
    await touch('touchMove', x, y);
    await run(1);
  }
}
const wrap = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const deg = (r) => (r * 180) / Math.PI;
const fx = (v, d = 2) => (v === null ? '—' : v.toFixed(d));

async function launch(px) {
  await reset();
  await run(6);
  const t0 = log.at(-1).t;
  await touch('touchStart');
  await drag(0, 0, 0, -px, 4, false);
  const s = await run(84);
  await touch('touchEnd');
  await run(30);
  const hit = s.find((f) => f.v >= 0.9 * f.top);
  return { t90: hit ? hit.t - t0 : null, ratio: Math.max(...s.map((f) => f.v / f.top)) };
}

async function turn(name, toX, toY, arc) {
  await reset();
  await run(6);
  await touch('touchStart');
  await drag(0, 0, 0, -45, 4, false);
  await run(90);
  const h0 = log.at(-1).h;
  const t0 = log.at(-1).t;
  const target = h0 + Math.atan2(-toX, -toY); // stick right → heading −90°, stick down → +180°
  await drag(0, -45, toX, toY, 5, arc);
  const s = await run(150);
  await touch('touchEnd');
  await run(30);
  const all = log.filter((f) => f.t > t0);
  const err = all.map((f) => wrap(f.h - target));
  let settle = null;
  for (let i = err.length - 1; i >= 0; i--) if (Math.abs(err[i]) >= (5 * Math.PI) / 180) { settle = i + 1 < err.length ? all[i + 1].t - t0 : null; break; }
  if (settle === null && Math.abs(err[0]) < (5 * Math.PI) / 180) settle = 0;
  const sign0 = Math.sign(wrap(h0 - target));
  const overshoot = Math.max(0, ...err.map((e) => -sign0 * e));
  let rev = 0, prev = 0;
  for (let i = 1; i < all.length; i++) {
    const r = wrap(all[i].h - all[i - 1].h);
    if (Math.abs(r) < 1e-4) continue;
    if (prev && Math.sign(r) !== Math.sign(prev)) rev++;
    prev = r;
  }
  const camOk = all.findIndex((f, i) => i > 3 && all.slice(i).every((g) => Math.abs(wrap(g.cam - g.h)) < (10 * Math.PI) / 180));
  const camLag = camOk >= 0 ? all[camOk].t - t0 : null;
  const maxCamErr = Math.max(...all.map((f) => Math.abs(deg(wrap(f.cam - f.h)))));
  const minSpeed = Math.min(...s.map((f) => f.v / f.top));
  if (process.env.DBG) console.log(all.filter((_, i) => i % 6 === 0).map((f) => `${deg(wrap(f.h - target)).toFixed(0)}/${deg(wrap(f.cam - f.h)).toFixed(0)}/${f.v.toFixed(1)}`).join(' '));
  console.log(`${name}: settle ${fx(settle)} s · overshoot ${deg(overshoot).toFixed(1)}° · rate reversals ${rev} · camera within 10° after ${fx(camLag)} s (max cam−heading ${maxCamErr.toFixed(0)}°) · min speed ${(minSpeed * 100).toFixed(0)} %`);
  return { settle, overshoot: deg(overshoot), rev, camLag, maxCamErr, minSpeed };
}

async function repress() {
  await reset();
  await run(6);
  await touch('touchStart');
  await drag(0, 0, 0, -45, 4, false);
  await run(60);
  await drag(0, -45, 45, 0, 5, true);
  await run(36);
  await touch('touchEnd');
  const hRel = log.at(-1).h;
  await run(9);
  await touch('touchStart');
  await drag(0, 0, 0, -45, 4, false);
  const s = await run(48);
  await touch('touchEnd');
  await run(30);
  const dev = Math.max(...s.map((f) => Math.abs(deg(wrap(f.h - hRel)))));
  console.log(`repress: max swerve from the facing direction ${dev.toFixed(1)}° (0° = "up" drives straight ahead)`);
  return dev;
}

async function reaim() {
  // Drive up, swing the thumb right and hold it while the camera comes round, then swing it back
  // up: "up" now should mean up the screen as it is (the camera's view), not as it was.
  await reset();
  await run(6);
  await touch('touchStart');
  await drag(0, 0, 0, -45, 4, false);
  await run(60);
  await drag(0, -45, 45, 0, 5, true);
  await run(90);
  const f0 = log.at(-1);
  const t0 = f0.t;
  const screenUp = f0.cam;
  const i0 = log.length;
  await drag(45, 0, 0, -45, 5, true);
  await run(90);
  const s = log.slice(i0); // includes the swing frames, like turn()
  await touch('touchEnd');
  await run(30);
  const err = s.map((f) => Math.abs(wrap(f.h - screenUp)));
  let settle = null;
  for (let i = err.length - 1; i >= 0; i--) if (err[i] >= (5 * Math.PI) / 180) { settle = i + 1 < err.length ? s[i + 1].t - t0 : null; break; }
  if (settle === null && err[0] < (5 * Math.PI) / 180) settle = 0;
  const r = { settle, camOff: Math.abs(deg(wrap(f0.cam - f0.h))), endErr: deg(err.at(-1)) };
  console.log(`reaim (hold right 1.5 s, swing back up): heading settles on screen-up ${fx(settle)} s after the swing starts (swing itself 0.08 s) (camera was ${r.camOff.toFixed(0)}° off the heading; error after 1.5 s ${r.endErr.toFixed(1)}°)`);
  return r;
}

async function tremble() {
  // A light touch held off-axis (12 px out at 45° right of up, just past the dead zone) with
  // ±1.5 px tremble for 2.5 s: the machine must hold a direction, not slowly orbit.
  await reset();
  await run(6);
  await touch('touchStart');
  const bx = 12 * Math.sin(Math.PI / 4), by = -12 * Math.cos(Math.PI / 4);
  await drag(0, 0, bx, by, 3, false);
  await run(90); // a light touch turns slowly (heavy: ~0.7 s for 45°): measure once it has turned
  const i0 = log.length;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 3 - 1.5;
  for (let k = 0; k < 150; k++) {
    await touch('touchMove', bx + rnd(), by + rnd());
    await run(1);
  }
  await touch('touchEnd');
  await run(20);
  const s = log.slice(i0, i0 + 150);
  let rev = 0, prev = 0;
  for (let i = 1; i < s.length; i++) {
    const r = wrap(s[i].h - s[i - 1].h);
    if (Math.abs(r) < 1e-3) continue; // ignore sub-0.06° numeric noise
    if (prev && Math.sign(r) !== Math.sign(prev)) rev++;
    prev = r;
  }
  if (process.env.DBG) console.log('   heading° vs start, every 0.25 s:', s.filter((_, i) => i % 15 === 0).map((f) => deg(wrap(f.h - s[0].h)).toFixed(1)).join(' '), '| camera−heading°:', s.filter((_, i) => i % 30 === 0).map((f) => deg(wrap(f.cam - f.h)).toFixed(0)).join(' '));
  // Orbit = sustained rotation: the mean heading over the last second vs the first second.
  const rel = s.map((f) => deg(wrap(f.h - s[0].h)));
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const drift = mean(rel.slice(-60)) - mean(rel.slice(0, 60));
  const r = { rev, drift, rate: drift / 1.5, band: Math.max(...rel) - Math.min(...rel) };
  console.log(`tremble (12 px light touch ±1.5 px, 2.5 s): sustained rotation ${drift.toFixed(1)}° (${r.rate.toFixed(1)}°/s), heading band ${r.band.toFixed(1)}°, heading-rate reversals ${rev}`);
  return r;
}

async function jitter() {
  await reset();
  await run(6);
  const h0 = log.at(-1).h;
  const p0 = log.at(-1);
  await touch('touchStart');
  for (let k = 0; k < 18; k++) {
    await touch('touchMove', [3, -2, 1, 2][k % 4], [1, 3, -3, -1][k % 4]);
    await run(1);
  }
  await touch('touchEnd');
  await run(6);
  const e = log.at(-1);
  const r = { turned: Math.abs(deg(wrap(e.h - h0))), moved: Math.hypot(e.x - p0.x, e.z - p0.z) };
  console.log(`jitter (3 px resting thumb): heading changed ${r.turned.toFixed(1)}°, moved ${r.moved.toFixed(2)} m`);
  return r;
}

const l45 = await launch(45);
const l80 = await launch(80);
console.log(`launch 45 px throw: 90 % speed after ${fx(l45.t90)} s (reaches ${(l45.ratio * 100).toFixed(0)} %) · 80 px throw: ${fx(l80.t90)} s (${(l80.ratio * 100).toFixed(0)} %)`);
const t90 = await turn('turn90 (thumb swings up → right)', 45, 0, true);
const t180 = await turn('turn180 (thumb pulls up → down)', 0, 45, false);
const rp = await repress();
const ra = await reaim();
const tr = await tremble();
const jt = await jitter();
const m = await p.evaluate(() => Math.round(__ARENA__.game().local.mass));
console.log(JSON.stringify({ mass: m, launch45: l45, launch80: l80, turn90: t90, turn180: t180, repress: rp, reaim: ra, tremble: tr, jitter: jt }));
await b.close();
