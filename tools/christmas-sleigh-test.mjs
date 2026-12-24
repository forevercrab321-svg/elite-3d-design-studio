#!/usr/bin/env node
// Christmas map — Santa's gift airdrop end-to-end test (config/christmas.ts, arena/sleigh.ts).
// Real game in headless Chromium, deterministic game-time steps through window.__ARENA__.
//
//   solo   one page, you + AI on autopilot: passes start on schedule, 4–6 gifts each, a Golden
//          Gift every third pass, every landing spot obeys the landing rules (in bounds, open
//          ground, no eater next to it), gifts get eaten (mass goes up by the gain), every machine
//          wears the Santa hat, the round still ends normally.
//   duo    two pages over LocalNet (?net=local): identical passes and gifts on both pages, a page
//          opened mid-round (late joiner) sees the gifts already on the ground, eats agree.
//
// Runs on the Christmas map when it exists, else on another city with `?xmas=1` (test-only switch).
// Screenshots: renders/review/christmas-sleigh/*.jpg · exit 1 on any failed check.
//   node tools/christmas-sleigh-test.mjs [--only solo|duo] [--city christmas]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const arg = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const only = arg('--only', null);
const shots = resolve(root, 'renders/review/christmas-sleigh');
mkdirSync(shots, { recursive: true });

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!cond) failures++;
};

const vite = await import('vite');
const server = await vite.createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5233, strictPort: false, hmr: false } });
await server.listen();
const base = `${server.resolvedUrls.local[0]}game/`;
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function openPage(ctx, query) {
  const p = await ctx.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && !/favicon|404|Failed to load resource|supabase/i.test(m.text()) && errors.push(m.text()));
  await p.goto(`${base}?mode=arena&test=1&quality=low&lang=en&xmas=1&${query}`);
  await p.waitForFunction(() => window.__ARENA__?.ready, null, { timeout: 180000 });
  return { p, errors };
}


/** Pick the Christmas map if the build has it, else Paris. */
async function pickCity(p) {
  const want = arg('--city', null);
  if (want) return want;
  return p.evaluate(async () => {
    const mod = await import('/game/src/world/cities/index.ts');
    return mod.cityById('christmas') ? 'christmas' : 'paris';
  });
}

/** Sleigh state on a page. */
const sleighState = (p) =>
  p.evaluate(() => {
    const g = window.__ARENA__.game();
    const s = g.sleigh;
    if (!s) return null;
    return {
      t: g.matchTime,
      pass: s.pass,
      gifts: [...s.gifts.values()].map((x) => ({ id: x.id, kind: x.kind, x: x.x, z: x.z, tr: x.tr, eatBy: x.eatBy, gain: x.gain })),
      hats: g.actors.map((a) => a.hat?.group.name ?? null),
    };
  });

async function stepTo(p, t, chunk = 1) {
  for (;;) {
    const s = await p.evaluate((c) => window.__ARENA__.step(c), chunk);
    if (s.t >= t || s.phase === 'results' || s.phase === 'lobby') return s;
  }
}

// ── Solo ────────────────────────────────────────────────────────────────────
async function solo() {
  const ctx = await browser.newContext();
  const { p, errors } = await openPage(ctx, 'net=solo&name=You');
  const city = await pickCity(p);
  console.log(`      city: ${city}`);
  await p.evaluate((c) => {
    const S = window.__ARENA__.session;
    S.setCity(c);
    S.start();
    window.__ARENA__.step(0.1);
    window.__ARENA__.autopilot(true);
  }, city);
  let s = await stepTo(p, 3);
  // Record every eat this page applies to a machine it owns: mass before / after vs the gain.
  await p.evaluate(() => {
    const s = window.__ARENA__.game().sleigh;
    const orig = s.applyEat.bind(s);
    window.__giftMass = [];
    s.applyEat = (gift, a, at, gain, news) => {
      const before = a.mass;
      const fresh = gift.eatBy === null;
      orig(gift, a, at, gain, news);
      if (fresh && news && a.owned) window.__giftMass.push([a.name, before, a.mass, gain]);
    };
  });
  let sl = await sleighState(p);
  ok(sl && sl.hats.every((h) => h === 'DECO_Hat_santa'), `[solo] every machine wears the Santa hat [${sl?.hats.join(', ')}]`);
  ok(sl && !sl.pass, '[solo] no pass before the first one is due');
  // Track every pass and gift over the whole round.
  const passes = new Map();
  const gifts = new Map();
  const bad = [];
  let shotPass = false;
  let shotMarker = false;
  let shotGolden = false;
  let goldenEaten = null;
  let massChecks = 0;
  for (let t = 4; ; t += 0.5) {
    s = await stepTo(p, t, 0.5);
    sl = await sleighState(p);
    if (!sl) break;
    if (sl.pass && !passes.has(sl.pass.n)) passes.set(sl.pass.n, { ...sl.pass, seenAt: sl.t });
    for (const gf of sl.gifts) {
      if (!gifts.has(gf.id)) {
        gifts.set(gf.id, { ...gf, firstSeen: sl.t });
        // Landing rules, checked on the page with the game's own rule as soon as the gift exists:
        // in bounds, open ground (sleigh.validSpot without the machine part), and no machine that
        // could eat it within the eater clearance (2 m slack: machines moved since the release).
        const v = await p.evaluate(({ x, z, kind }) => {
          const g = window.__ARENA__.game();
          const s = g.sleigh;
          const ground = s.validSpot(x, z, kind, false);
          const req = [0.3, 0.6, 0.9, 0.6][kind];
          const eaters = g.actors.filter((a) => a.alive && a.power >= req && Math.hypot(a.x - x, a.z - z) < a.diameter * 0.5 + 4 - 2 - a.speed * 0.5).map((a) => a.name);
          return { ground, eaters };
        }, gf);
        if (!v.ground || (sl.t - gf.tr < 0.6 && v.eaters.length)) bad.push({ ...gf, ...v });
      }
      const rec = gifts.get(gf.id);
      if (gf.eatBy !== null && rec.eatBy === null) Object.assign(rec, { eatBy: gf.eatBy, gain: gf.gain, eatenAt: sl.t });
    }
    // Screenshots: the sleigh overhead, a landing marker, the golden gift.
    if (!shotPass && sl.pass && sl.t > sl.pass.t0 + 3) {
      shotPass = true;
      await aimAtSleigh(p);
      await p.screenshot({ path: `${shots}/solo-sleigh-pass.jpg` });
    }
    const falling = sl.gifts.find((g) => g.eatBy === null && sl.t > g.tr + 0.4 && sl.t < g.tr + 1.8);
    if (!shotMarker && falling) {
      shotMarker = true;
      await aimAt(p, falling.x, falling.z, 9);
      await p.screenshot({ path: `${shots}/solo-landing-marker.jpg` });
    }
    const gold = sl.gifts.find((g) => g.kind === 3 && g.eatBy === null && sl.t > g.tr + 3.6);
    if (!shotGolden && gold) {
      shotGolden = true;
      await aimAt(p, gold.x, gold.z, 12);
      await p.screenshot({ path: `${shots}/solo-golden-gift.jpg` });
    }
    for (const g of sl.gifts) if (g.kind === 3 && g.eatBy && !goldenEaten) goldenEaten = g;
    if (s.phase === 'results' || s.t > 330) break;
  }
  const list = [...passes.values()];
  console.log(`      passes at: ${list.map((x) => x.t0.toFixed(1)).join(', ')}`);
  ok(list.length >= 5, `[solo] Santa flies at least 5 passes in a round [${list.length}]`);
  const gaps = list.slice(1).map((x, i) => x.t0 - list[i].t0);
  ok(gaps.every((d) => d >= 34.9 && d <= 52), `[solo] passes ~35–45 s apart [${gaps.map((d) => d.toFixed(1)).join(', ')}]`);
  const byPass = new Map();
  for (const g of gifts.values()) byPass.set(Math.floor(g.id / 8), [...(byPass.get(Math.floor(g.id / 8)) ?? []), g]);
  const counts = list.map((x) => (byPass.get(x.n) ?? []).filter((g) => g.kind !== 3).length);
  const skipped = await p.evaluate(() => [...window.__ARENA__.game().sleigh.skipped]);
  // The round can end while Santa is still over the map: that last pass may have dropped fewer.
  ok(counts.every((c, i) => c <= 6 && (c >= 4 || i === counts.length - 1)), `[solo] 4–6 gifts per pass [${counts.join(', ')}; skipped drops: ${skipped.length}]`);
  const goldenPasses = list.filter((x) => (byPass.get(x.n) ?? []).some((g) => g.kind === 3)).map((x) => x.n);
  ok(goldenPasses.length >= 1 && goldenPasses.every((n) => (n + 1) % 3 === 0), `[solo] a Golden Gift on every third pass [passes ${goldenPasses.join(', ')}]`);
  ok(bad.length === 0, `[solo] every landing spot is in bounds, on open ground, never inside a building or big prop${bad.length ? ` ${JSON.stringify(bad.slice(0, 3))}` : ''}`);
  const eaten = [...gifts.values()].filter((g) => g.eatBy);
  console.log(`      gifts: ${gifts.size} dropped, ${eaten.length} eaten; golden: ${goldenEaten ? `${goldenEaten.eatBy} +${goldenEaten.gain} kg` : 'not eaten'}`);
  ok(eaten.length >= gifts.size * 0.5, `[solo] machines race for the gifts (${eaten.length}/${gifts.size} eaten)`);
  ok(!!goldenEaten, '[solo] a Golden Gift was eaten');
  ok(s.phase === 'results', `[solo] the round ends normally [${s.phase} at ${s.t.toFixed(1)} s]`);
  await p.screenshot({ path: `${shots}/solo-results.jpg` });
  ok(errors.length === 0, `[solo] no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  const masses = await p.evaluate(() => window.__giftMass);
  massChecks = masses.length;
  const wrong = masses.filter(([, b, a, g]) => Math.abs(a - b - g) > 0.01 || g <= 0);
  ok(massChecks >= gifts.size * 0.5 && wrong.length === 0, `[solo] each eater's mass rises by exactly the gift's gain (${massChecks} eats checked${wrong.length ? `, wrong: ${JSON.stringify(wrong.slice(0, 3))}` : ''}; e.g. ${masses.slice(0, 2).map(([n, b, a, g]) => `${n} ${b.toFixed(1)}→${a.toFixed(1)} (+${g})`).join(', ')})`);
  await ctx.close();
}

/** Point the chase camera at the sleigh for a screenshot (test page only). */
async function aimAtSleigh(p) {
  await p.evaluate(() => {
    const g = window.__ARENA__.game();
    const pos = g.sleigh.sleighAt(g.matchTime);
    if (!pos) return;
    const me = g.local;
    // Look from the local machine towards the sleigh's ground track.
    g.rig.yaw = Math.atan2(-(pos.x - me.x), -(pos.z - me.z));
  });
  await p.evaluate(() => window.__ARENA__.step(0.3));
}

/** Park the local machine a few metres from (x, z), facing it, and render. */
async function aimAt(p, x, z, back) {
  await p.evaluate(({ x, z, back }) => {
    const g = window.__ARENA__.game();
    const me = g.local;
    window.__ARENA__.autopilot(false);
    const a = Math.atan2(me.x - x, me.z - z);
    me.x = x + Math.sin(a) * back;
    me.z = z + Math.cos(a) * back;
    me.heading = a;
    me.speed = 0;
    g.rig.yaw = a;
    g.rig.snap(me.x, me.z, a, me.diameter);
  }, { x, z, back });
  await p.evaluate(() => window.__ARENA__.step(0.15));
  await p.evaluate(() => window.__ARENA__.autopilot(true));
}

// ── Duo over LocalNet ───────────────────────────────────────────────────────
async function duo() {
  const ctx = await browser.newContext();
  const room = `XM${Date.now() % 100000}`;
  const A = await openPage(ctx, `net=local&room=${room}&name=Hosty`);
  const B = await openPage(ctx, `net=local&room=${room}&name=Guesty`);
  const city = await pickCity(A.p);
  const pages = [A, B];
  const hostLog = [];
  const all = async (secs, chunk = 0.25) => {
    for (let t = 0; t < secs; t += chunk) {
      const hosts = [];
      for (const pg of pages) hosts.push(await pg.p.evaluate((c) => {
        window.__ARENA__.step(c);
        const G = window.__ARENA__.game();
        return window.__ARENA__.session.isHost() ? (G ? Math.round(G.matchTime) : -1) : null;
      }, chunk));
      if (pages.length >= 2 && hosts.filter((h) => h !== null).length !== 1 && hostLog.length < 6) hostLog.push(hosts.map((h) => (h === null ? '-' : `H@${h}`)).join('/'));
      await new Promise((r) => setTimeout(r, 5));
    }
    return Promise.all(pages.map((pg) => pg.p.evaluate(() => window.__ARENA__.summary())));
  };
  let [a] = await all(4);
  const hostPage = a.isHost ? A : B;
  const guestPage = a.isHost ? B : A;
  await guestPage.p.evaluate(() => window.__ARENA__.session.setReady(true));
  await all(2);
  await hostPage.p.evaluate((c) => {
    const S = window.__ARENA__.session;
    S.setCity(c);
    S.start();
  }, city);
  [a] = await all(5);
  const [sa, sb] = await Promise.all([A, B].map((pg) => pg.p.evaluate(() => window.__ARENA__.summary())));
  ok(sa.phase === 'playing' && sb.phase === 'playing' && sa.city === city, `[duo] both pages playing ${city} [${sa.phase}/${sb.phase}]`);
  for (const pg of pages) await pg.p.evaluate(() => window.__ARENA__.autopilot(true));
  // Run through two passes (the third, golden one, comes later; jump there afterwards).
  await all(60, 0.25);
  const [ha, gb] = [await sleighState(hostPage.p), await sleighState(guestPage.p)];
  const key = (s) => JSON.stringify({ pass: s.pass && [s.pass.n, s.pass.t0, s.pass.ax, s.pass.az, s.pass.bx, s.pass.bz], gifts: s.gifts.map((g) => [g.id, g.kind, g.x, g.z, g.tr]).sort((p, q) => p[0] - q[0]) });
  console.log(`      host:  ${key(ha)}`);
  console.log(`      guest: ${key(gb)}`);
  ok(ha.pass && key(ha) === key(gb), '[duo] identical pass and gifts (id, kind, landing spot, release) on both pages');
  // Compare eaters by seat: a guest that dropped in took over an AI's seat, so the host may still name 'bot-N' for an eat
  // the guest's page credits to the seat's new occupant.
  const seatOf = (pg) => pg.p.evaluate(() => {
    const G = window.__ARENA__.game();
    const out = {};
    for (const x of G.sleigh.gifts.values()) if (x.eatBy) out[x.id] = x.eatBy.startsWith('bot-') ? `seat${x.eatBy.slice(4)}` : `seat${G.byId.get(x.eatBy)?.slot ?? '?'}`;
    return out;
  });
  const eatsH = await seatOf(hostPage);
  const eatsG = await seatOf(guestPage);
  ok(Object.keys(eatsH).every((id) => !eatsG[id] || eatsG[id] === eatsH[id]), `[duo] both pages agree on who ate each gift [${JSON.stringify(eatsH)} / ${JSON.stringify(eatsG)}]`);
  // Jump to the third (golden) pass and let it land.
  for (const pg of pages) await pg.p.evaluate(() => window.__ARENA__.autopilot(false));
  for (let guard = 0; guard < 6; guard++) {
    const at = await hostPage.p.evaluate(() => {
      const s = window.__ARENA__.game().sleigh;
      return s.pass.n >= 2 ? -1 : s.nextStart(s.pass.n, s.pass.t0) - 0.2;
    });
    if (at < 0) break;
    for (const pg of pages) await pg.p.evaluate((t) => (window.__ARENA__.game().matchTime = Math.max(window.__ARENA__.game().matchTime, t)), at);
    await all(1, 0.25);
  }
  // Let the golden pass land. Watch the Golden Gift each second: a host bot may eat it, and eaten gifts are pruned 8 s later.
  let seenGold = null;
  let goldEaters = null;
  const goldLog = [];
  for (let i = 0; i < 16; i++) {
    await all(1, 0.25);
    const g = await hostPage.p.evaluate(() => {
      const G = window.__ARENA__.game();
      for (const x of G.sleigh.gifts.values()) if (x.kind === 3) return { id: x.id, eatBy: x.eatBy, t: Math.round(G.matchTime * 10) / 10, land: Math.round((x.tr + x.fall) * 10) / 10 };
      return null;
    });
    goldLog.push(g ? `${g.t}:${g.id}/${g.eatBy === null ? 'live' : g.eatBy || 'faded'}/land${g.land}` : 'none');
    if (g && !seenGold) seenGold = g;
    if (g && g.eatBy && !goldEaters) {
      goldEaters = await Promise.all(pages.map((pg) => pg.p.evaluate((id) => window.__ARENA__.game().sleigh.gifts.get(id)?.eatBy ?? 'gone', g.id)));
      if (goldEaters.some((x) => x === null)) {
        await all(1, 0.25);
        goldEaters = await Promise.all(pages.map((pg) => pg.p.evaluate((id) => window.__ARENA__.game().sleigh.gifts.get(id)?.eatBy ?? 'gone', g.id)));
      }
    }
  }
  // A third page opens now: a late joiner (spectator) must build the gifts already on the ground.
  const C = await openPage(ctx, `net=local&room=${room}&name=Latey`);
  pages.push(C);
  await all(4, 0.25);
  const [h2, g2, c2] = [await sleighState(hostPage.p), await sleighState(guestPage.p), await sleighState(C.p)];
  const live = (s) => JSON.stringify(s.gifts.filter((g) => g.eatBy === null).map((g) => [g.id, g.kind, g.x, g.z]).sort((p, q) => p[0] - q[0]));
  console.log(`      live gifts host ${live(h2)}`);
  ok(!!seenGold || h2.gifts.some((g) => g.kind === 3), '[duo] the third pass drops a Golden Gift');
  ok(live(h2) === live(g2), '[duo] guest sees the same gifts on the ground');
  ok(c2 && live(c2) === live(h2), `[duo] a page that joins mid-round sees the gifts already on the ground [${c2 ? live(c2) : 'no game'}]`);
  // Guest eats the golden gift: park the guest's machine on it; the host decides; all pages agree and the guest's mass rises.
  const gold = h2.gifts.find((g) => g.kind === 3 && g.eatBy === null);
  if (gold) {
    const before = await guestPage.p.evaluate(() => window.__ARENA__.game().local.mass);
    for (let i = 0; i < 30; i++) {
      await guestPage.p.evaluate(({ x, z }) => {
        const g = window.__ARENA__.game();
        g.local.x = x + 0.2;
        g.local.z = z;
        g.local.speed = 0;
        // Big enough for a class-2 box.
        if (g.local.power < 0.7) g.setMass(g.local, Math.max(g.local.mass, 40));
      }, gold);
      await all(0.25, 0.25);
      const st = await hostPage.p.evaluate((id) => window.__ARENA__.game().sleigh.gifts.get(id)?.eatBy ?? 'gone', gold.id);
      if (st) break;
    }
    await all(1.5, 0.25);
    const states = await Promise.all(pages.map((pg) => pg.p.evaluate((id) => window.__ARENA__.game().sleigh.gifts.get(id)?.eatBy ?? 'gone', gold.id)));
    const me = await guestPage.p.evaluate(() => window.__ARENA__.game().local.id);
    const after = await guestPage.p.evaluate(() => window.__ARENA__.game().local.mass);
    const gain = await hostPage.p.evaluate((id) => window.__ARENA__.game().sleigh.gifts.get(id)?.gain ?? 0, gold.id);
    ok(states[0] === me && states[1] === me && (states[2] === me || states[2] === 'gone'), `[duo] the guest ate the Golden Gift, every page agrees [${states.join(', ')}]`);
    ok(after >= before + gain * 0.99 - 0.5 && gain > 0, `[duo] the guest's own page added the gain [${before.toFixed(1)} → ${after.toFixed(1)}, gain ${gain}]`);
    await guestPage.p.screenshot({ path: `${shots}/duo-guest-golden-eaten.jpg` });
  } else {
    // A host-side bot can reach the Golden Gift during the 16 s landing wait. That is legal play, so check the
    // consensus part instead: every page must name the same eater (the guest-gain part needs a later run).
    if (!goldEaters && seenGold) {
      const st = await Promise.all([hostPage, guestPage].map((pg) => pg.p.evaluate((id) => window.__ARENA__.game().sleigh.gifts.get(id)?.eatBy ?? 'gone', seenGold.id)));
      if (st[0] && st[0] !== 'gone') goldEaters = st;
    }
    if (goldEaters) {
      const states = goldEaters.slice(0, 2); // the late joiner was not open yet
      console.log('      a bot reached the Golden Gift before the guest; checking that host and guest agree on the eater instead');
      ok(states.every((x) => x === states[0] && x && x !== 'gone'), `[duo] host and guest agree who ate the Golden Gift [${states.join(', ')}]`);
    } else ok(false, `[duo] no Golden Gift on the ground after the third pass [${goldLog.join(' ')}]`);
  }
  ok(hostLog.length === 0, `[duo] exactly one page acts as host at every step${hostLog.length ? ` [${hostLog.join(' ')}]` : ''}`);
  for (const pg of pages) ok(pg.errors.length === 0, `[duo] no page errors${pg.errors.length ? `: ${pg.errors.slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}

try {
  if (!only || only === 'solo') await solo();
  if (!only || only === 'duo') await duo();
} finally {
  await browser.close();
  await server.close();
}
console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');
process.exit(failures ? 1 : 0);
