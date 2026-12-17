#!/usr/bin/env node
// Review renders for Santa's gift airdrop (arena/sleigh.ts): the sleigh up close, the sleigh as a
// player sees it from the chase camera, a landing marker, the Golden Gift with its beacon (near and
// across the map), confetti, and the Santa hats in play. Real game in headless Chromium.
//   node tools/christmas-sleigh-shots.mjs [--city christmas] [--quality low|high] [--phone]
// → renders/review/christmas-sleigh/shot-*.jpg
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const arg = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const quality = arg('--quality', 'high');
const phone = process.argv.includes('--phone');
const out = resolve(root, 'renders/review/christmas-sleigh');
mkdirSync(out, { recursive: true });

const vite = await import('vite');
const server = await vite.createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5235, strictPort: false, hmr: false } });
await server.listen();
const base = `${server.resolvedUrls.local[0]}game/`;
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const vp = phone ? { width: 844, height: 390 } : { width: 1280, height: 720 };
const p = await browser.newPage({ viewport: vp, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone });
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
await p.goto(`${base}?mode=arena&net=solo&test=1&quality=${quality}&lang=en&xmas=1&name=You`);
await p.waitForFunction(() => window.__ARENA__?.ready, null, { timeout: 180000 });
const city =
  arg('--city', null) ??
  (await p.evaluate(async () => ((await import('/game/src/world/cities/index.ts')).cityById('christmas') ? 'christmas' : 'paris')));
console.log('city', city);
await p.evaluate((c) => {
  const S = window.__ARENA__.session;
  S.setCity(c);
  S.start();
  window.__ARENA__.step(0.1);
}, city);
await p.evaluate(() => window.__ARENA__.step(4));
await p.evaluate(() => window.__ARENA__.autopilot(true));
const step = (s) => p.evaluate((x) => window.__ARENA__.step(x), s);
const tag = phone ? '-phone' : '';

/** Render with a free camera (the rig is restored on the next step). */
async function freeCam(name, cam, look, fov = 50) {
  await p.evaluate(({ cam, look, fov }) => {
    const g = window.__ARENA__.game();
    g.camera.position.set(cam[0], cam[1], cam[2]);
    g.camera.fov = fov;
    g.camera.updateProjectionMatrix();
    g.camera.lookAt(look[0], look[1], look[2]);
    window.__ARENA__.render();
  }, { cam, look, fov });
  await p.screenshot({ path: `${out}/shot-${name}${tag}.jpg`, quality: 88 });
  await p.evaluate(() => {
    const g = window.__ARENA__.game();
    g.camera.fov = 56;
    g.camera.updateProjectionMatrix();
  });
  console.log('shot', name);
}

/** Park the local machine at (x, z) facing `yaw` and render the normal chase camera. */
async function chase(name, x, z, yaw, mass) {
  await p.evaluate(({ x, z, yaw, mass }) => {
    const g = window.__ARENA__.game();
    window.__ARENA__.autopilot(false);
    // Open ground near the wanted spot (never inside a building or a prop).
    const open = g.sleigh.landingSpot(x, z, 2) ?? { x, z };
    x = open.x;
    z = open.z;
    const me = g.local;
    if (mass) g.setMass(me, mass);
    me.diameter = me.targetDiameter;
    me.x = x;
    me.z = z;
    me.heading = yaw;
    me.speed = 0;
    g.rig.yaw = yaw;
    g.rig.snap(x, z, yaw, me.diameter);
    me.invulnerableUntil = g.matchTime + 30;
  }, { x, z, yaw, mass });
  await step(0.1);
  await p.evaluate(() => window.__ARENA__.render());
  await p.screenshot({ path: `${out}/shot-${name}${tag}.jpg`, quality: 88 });
  console.log('shot', name);
}

const S = () => p.evaluate(() => {
  const g = window.__ARENA__.game();
  const s = g.sleigh;
  return { t: g.matchTime, pass: s.pass, gifts: [...s.gifts.values()].map((x) => ({ id: x.id, kind: x.kind, x: x.x, z: x.z, tr: x.tr, fall: x.fall, eatBy: x.eatBy })) };
});

// 1. First pass: the sleigh up close (model review) and from the ground.
let st = await S();
while (!st.pass) {
  await step(1);
  st = await S();
}
// Mid-line: the sleigh is over the map.
await p.evaluate(() => {
  const g = window.__ARENA__.game();
  const s = g.sleigh;
  const { len } = s.span(s.pass);
  g.matchTime = s.pass.t0 + (len * 0.42) / 21;
});
await step(0.05);
const sp = await p.evaluate(() => {
  const g = window.__ARENA__.game();
  const pos = g.sleigh.sleighAt(g.matchTime);
  const pa = g.sleigh.pass;
  const h = Math.atan2(-(pa.bx - pa.ax), -(pa.bz - pa.az));
  return { x: pos.x, y: pos.y, z: pos.z, h };
});
const fwd = [-Math.sin(sp.h), -Math.cos(sp.h)];
const side = [Math.cos(sp.h), -Math.sin(sp.h)];
await freeCam('sleigh-closeup', [sp.x + side[0] * 7 + fwd[0] * 4, sp.y + 2.2, sp.z + side[1] * 7 + fwd[1] * 4], [sp.x + fwd[0] * -1.5, sp.y + 0.9, sp.z + fwd[1] * -1.5], 45);
await freeCam('sleigh-front', [sp.x + fwd[0] * 13 + side[0] * 3, sp.y + 1.5, sp.z + fwd[1] * 13 + side[1] * 3], [sp.x + fwd[0] * -2, sp.y + 1, sp.z + fwd[1] * -2], 45);
// From the ground near its track, looking up.
const gx = sp.x + fwd[0] * 30 + side[0] * 6;
const gz = sp.z + fwd[1] * 30 + side[1] * 6;
const og = await p.evaluate(({ gx, gz }) => window.__ARENA__.game().sleigh.landingSpot(gx, gz, 2) ?? { x: gx, z: gz }, { gx, gz });
await freeCam('sleigh-from-ground', [og.x, 2.5, og.z], [sp.x, sp.y, sp.z], 60);
// The normal chase camera of a small machine ahead of the sleigh, facing it.
await chase('sleigh-chasecam', sp.x + fwd[0] * 55, sp.z + fwd[1] * 55, Math.atan2(fwd[0], fwd[1]), 0);
console.log('sleigh on screen (NDC)', await p.evaluate(() => {
  const g = window.__ARENA__.game();
  const pos = g.sleigh.sleighAt(g.matchTime);
  if (!pos) return null;
  const v = pos.clone().project(g.camera);
  return { x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(3), alt: +pos.y.toFixed(1), dist: +Math.hypot(pos.x - g.local.x, pos.z - g.local.z).toFixed(1) };
}));

// 2. A falling gift and its landing marker.
for (let i = 0; i < 60; i++) {
  st = await S();
  const f = st.gifts.find((g) => g.eatBy === null && st.t > g.tr + 0.5 && st.t < g.tr + g.fall - 0.5 && g.kind !== 3);
  if (f) {
    await chase('landing-marker', f.x + 4, f.z + 4, Math.atan2(4, 4), 0);
    break;
  }
  await step(0.25);
}
// 3. Jump to the golden pass (the third) and let the golden gift land.
// Fast-forward pass by pass (each pass is only due after the previous one).
for (let guard = 0; guard < 6; guard++) {
  const n = await p.evaluate(() => {
    const g = window.__ARENA__.game();
    const s = g.sleigh;
    if (s.pass.n >= 2) return s.pass.n;
    g.matchTime = Math.max(g.matchTime, s.nextStart(s.pass.n, s.pass.t0) - 0.2);
    return s.pass.n;
  });
  if (n >= 2) break;
  await step(0.5);
}
// Keep the AI off the gold for the review shots.
await p.evaluate(() => {
  const g = window.__ARENA__.game();
  for (const a of g.actors) if (a.kind === 'bot') {
    a.alive = false;
    a.respawnAt = Infinity;
  }
});
for (let i = 0; i < 80; i++) {
  st = await S();
  const gold = st.gifts.find((g) => g.kind === 3);
  if (gold && st.t > gold.tr + gold.fall * 0.5 && st.t < gold.tr + gold.fall - 0.3) {
    await chase('golden-falling', gold.x + 6, gold.z + 6, Math.atan2(6, 6), 0);
  }
  if (gold && st.t > gold.tr + gold.fall + 0.6) {
    await chase('golden-near', gold.x + 5, gold.z + 5, Math.atan2(5, 5), 0);
    await chase('golden-far', gold.x + 55, gold.z + 40, Math.atan2(55, 40), 60);
    await freeCam('golden-wide', [gold.x + 70, 28, gold.z + 70], [gold.x, 4, gold.z], 55);
    // Eat it: confetti.
    await p.evaluate(({ x, z }) => {
      const g = window.__ARENA__.game();
      g.setMass(g.local, 60);
      g.local.diameter = g.local.targetDiameter;
      g.local.x = x + 0.3;
      g.local.z = z + 0.3;
    }, gold);
    await step(0.45);
    await p.evaluate(({ x, z }) => {
      const g = window.__ARENA__.game();
      g.rig.snap(g.local.x, g.local.z, g.rig.yaw, g.local.diameter);
    }, gold);
    await step(0.05);
    await p.evaluate(() => window.__ARENA__.render());
    await p.screenshot({ path: `${out}/shot-golden-confetti${tag}.jpg`, quality: 88 });
    console.log('shot golden-confetti');
    break;
  }
  await step(0.25);
}
// 4. Santa hats in play: a few machines side by side.
await p.evaluate(() => {
  const g = window.__ARENA__.game();
  const me = g.local;
  g.actors.forEach((a, i) => {
    if (a === me) return;
    a.x = me.x - 1.2 + i * 1.1;
    a.z = me.z - 2.2;
    a.heading = me.heading + Math.PI;
    a.speed = 0;
  });
});
await step(0.05);
const hp = await p.evaluate(() => {
  const g = window.__ARENA__.game();
  return { x: g.local.x, z: g.local.z, h: g.local.heading };
});
await freeCam('hats-in-play', [hp.x - Math.sin(hp.h) * 4.5, 2.2, hp.z - Math.cos(hp.h) * 4.5], [hp.x - Math.sin(hp.h) * -0.5, 0.3, hp.z - Math.cos(hp.h) * -0.5], 50);
console.log('page errors', errors.slice(0, 5));
await browser.close();
await server.close();
