#!/usr/bin/env node
// QA: store privacy rules in the native-app build (dist-native) — docs/mobile/store-checklist.md E5 / E7.
//   1. Room browser: a public room whose host TYPED a name is listed under a generated name (seeded by
//      the room code), never the typed text. The lobby directory is a stubbed Supabase RPC here.
//   2. Delete my data, success path, against a stubbed Supabase (auth, REST, the delete-account
//      Edge Function): the function is called with the player's token, then local progress / name /
//      vehicle / sign-in are cleared, a NEW anonymous account signs in and the app is back home.
//      (The offline path, with Supabase really unreachable, is in tools/qa-native.mjs.)
//   3. Two pages in one room over LocalNet (?net=local): the guest uses a TYPED name (as a website
//      player would); on the host's page that text never appears — lobby slots, name tags, board,
//      feed lines, results — and the guest shows as the generated name seeded by its peer id, the
//      same one this script derives independently.
// Screenshots: renders/review/mobile/privacy-*.jpg.
//   node tools/build-portal.mjs native && node --experimental-strip-types --no-warnings tools/qa-native-privacy.mjs [--lang en|zh]
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { pairText, seededPair } from '../game/src/arena/nameWords.ts';

const root = resolve(import.meta.dirname, '..');
const arg = (n, d) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : d);
const LANG = arg('--lang', 'en');
const dir = resolve(root, 'dist-native');
if (!existsSync(join(dir, 'index.html'))) throw new Error('dist-native missing: run node tools/build-portal.mjs native');
const out = resolve(root, 'renders/review/mobile');
mkdirSync(out, { recursive: true });

// The Supabase project the build talks to (its URL is baked into the bundle).
const bundle = readdirSync(join(dir, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(dir, 'assets', f), 'utf8')).join('\n');
const SB = /https:\/\/[a-z0-9]{20}\.supabase\.co/.exec(bundle)?.[0];
if (!SB) throw new Error('no Supabase URL in dist-native (needs .env.local)');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.hdr': 'application/octet-stream' };
const server = createServer((req, res) => {
  let f = join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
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

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`);
  if (!c) fails++;
};
const gen = (seed) => pairText(seededPair(seed), LANG);
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const phone = { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

// ── Stubbed Supabase ──────────────────────────────────────────────────────────────────────────
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, is_anonymous: true })}.sig`;
const backend = { users: [], deleted: [], snapshot: null };
async function stubSupabase(ctx) {
  await ctx.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (u.pathname === '/auth/v1/signup') {
      const id = `00000000-0000-4000-8000-${String(backend.users.length + 1).padStart(12, '0')}`;
      backend.users.push(id);
      const user = { id, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
      return json(200, { access_token: jwt(id), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `r-${id}`, user });
    }
    if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    if (u.pathname === '/functions/v1/delete-account') {
      const tok = (req.headers()['authorization'] ?? '').replace(/^Bearer /, '');
      const sub = tok.split('.').length === 3 ? JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()).sub : null;
      if (!sub) return json(401, { error: 'unauthenticated' });
      backend.deleted.push(sub);
      return json(200, { ok: true });
    }
    if (u.pathname === '/rest/v1/rpc/lobby_snapshot') return json(200, backend.snapshot ?? { online: 0, rooms: 0, public: 0, list: [] });
    if (u.pathname.startsWith('/rest/v1/rpc/')) return json(200, null);
    if (u.pathname.startsWith('/rest/v1/')) return json(req.method() === 'GET' ? 200 : 201, req.method() === 'GET' ? [] : null);
    return json(404, {});
  });
}

// ── 1 + 2. Room browser host names; Delete my data (success) ──────────────────────────────────
{
  const ctx = await browser.newContext(phone);
  await stubSupabase(ctx);
  backend.snapshot = { online: 7, rooms: 2, public: 2, list: [
    { code: 'TYPD1', name: 'TypedHost', city: 'scrap', players: 1, max: 4, phase: 'waiting', public: true, bots: true, age: 1 },
    { code: 'GENR2', name: pairText([3, 5], LANG === 'en' ? 'zh' : 'en'), city: 'scrap', players: 2, max: 4, phase: 'warmup', public: true, bots: true, age: 2 },
  ] };
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(`${base}?lang=${LANG}&quality=low`);
  await p.waitForFunction(() => document.querySelector('#ge-hub [data-a="quick"]') && document.querySelector('#ge-boot')?.classList.contains('out'), null, { timeout: 120000 });
  await p.tap('#ge-hub [data-a="friends"]');
  await p.waitForSelector('#ge-hub .list .card .nm', { timeout: 30000 });
  const cards = await p.$$eval('#ge-hub .list .card .nm', (es) => es.map((e) => e.textContent));
  const typedShown = await p.evaluate(() => document.body.innerText.includes('TypedHost'));
  const want1 = LANG === 'en' ? `${gen('TYPD1')}'s room` : `${gen('TYPD1')}的房间`;
  const want2 = LANG === 'en' ? `${pairText([3, 5], 'en')}'s room` : `${pairText([3, 5], 'zh')}的房间`;
  ok(!typedShown, 'room browser: the typed host name "TypedHost" appears nowhere');
  ok(cards.includes(want1), `room browser: typed host → generated name seeded by the room code (${cards[0]} / want ${want1})`);
  ok(cards.includes(want2), `room browser: a generated host name is shown in this viewer's language (${cards[1]} / want ${want2})`);
  await p.screenshot({ path: `${out}/privacy-room-browser-${LANG}.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
  await p.tap('#ge-hub .sheet[data-sheet="friends"] .x');

  // Something to delete: coins, a skin, a remembered vehicle / level.
  await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('sb-')), null, { timeout: 30000 });
  const firstUser = backend.users[0];
  await p.evaluate(() => {
    localStorage.setItem('grow-arena-progress-v1', JSON.stringify({ coins: 4321, unlocked: 3, wins: 5, played: 9, owned: ['gold'], skin: 'gold', horn: 'clown', hat: 'none', gifts: [] }));
    localStorage.setItem('grow-arena-vehicle', 'dozer');
    localStorage.setItem('grow-arena-city', 'scrap');
    localStorage.setItem('grow-arena-name', 'TypedOld');
  });
  const nameBefore = await p.evaluate(() => localStorage.getItem('grow-arena-autoname'));
  await p.tap('#ge-hub [data-a="settings"]');
  await p.waitForSelector('#ge-hub .sheet[data-sheet="settings"]:not([hidden]) [data-n="delete"]');
  await p.tap('#ge-hub [data-n="delete"]');
  await p.waitForSelector('.ge-confirm .yes');
  await p.screenshot({ path: `${out}/privacy-delete-confirm-1-${LANG}.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
  await p.tap('.ge-confirm .yes');
  await p.waitForSelector('.ge-confirm .yes.danger:not(:disabled)', { timeout: 5000 });
  await p.screenshot({ path: `${out}/privacy-delete-confirm-2-${LANG}.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
  await p.tap('.ge-confirm .yes.danger');
  await p.waitForSelector('.ge-status .row:not([hidden]) button', { timeout: 60000 });
  const doneText = await p.$eval('.ge-status', (e) => e.textContent);
  await p.screenshot({ path: `${out}/privacy-delete-done-${LANG}.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
  ok(/deleted|已删除/i.test(doneText), `success card (${doneText.slice(0, 70)}…)`);
  ok(backend.deleted.length === 1 && backend.deleted[0] === firstUser, `delete-account called once with the player's own token (${backend.deleted.join(',')} / ${firstUser})`);
  const mid = await p.evaluate(() => ({ keys: Object.keys(localStorage).filter((k) => k.startsWith('grow-arena-')), sb: Object.keys(localStorage).filter((k) => k.startsWith('sb-')) }));
  ok(mid.keys.length === 0, `local progress / name / vehicle / level cleared (${mid.keys.join(',') || 'none left'})`);
  ok(backend.users.length === 2 && backend.users[1] !== firstUser, `a new anonymous account signed in (${backend.users.join(' → ')})`);
  await Promise.all([p.waitForNavigation({ timeout: 30000 }), p.tap('.ge-status button')]);
  await p.waitForFunction(() => document.querySelector('#ge-hub [data-a="quick"]') && document.querySelector('#ge-boot')?.classList.contains('out'), null, { timeout: 120000 });
  const after = await p.evaluate(() => ({ progress: JSON.parse(localStorage.getItem('grow-arena-progress-v1') ?? 'null'), vehicle: localStorage.getItem('grow-arena-vehicle'), typed: localStorage.getItem('grow-arena-name'), pair: localStorage.getItem('grow-arena-autoname'), coinsChip: document.querySelector('#ge-hub .coins')?.textContent ?? null }));
  ok(!after.progress || after.progress.coins === 0, `after restart: no coins / cosmetics survive (${JSON.stringify(after.progress)})`);
  ok(after.vehicle === null && after.typed === null, 'after restart: no remembered vehicle or typed name');
  ok(after.pair !== null, `after restart: a fresh generated name (pair ${nameBefore} → ${after.pair})`);
  ok(new URL(p.url()).searchParams.get('room') === null, `back on the home screen (${p.url()})`);
  await p.screenshot({ path: `${out}/privacy-after-delete-${LANG}.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
  ok(errors.length === 0, `no page errors ${errors.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

// ── 3. Remote typed names never reach the screen ───────────────────────────────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  const room = `NM${Date.now() % 100000}`;
  const pages = [];
  const open = async () => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('pageerror', String(e)));
    await p.goto(`${base}?mode=arena&test=1&net=local&room=${room}&quality=low&lang=${LANG}`);
    await p.waitForFunction(() => window.__ARENA__?.ready, null, { timeout: 180000 });
    pages.push(p);
    return p;
  };
  const step = async (secs, chunk = 0.25) => {
    for (let t = 0; t < secs; t += chunk) for (const p of pages.filter((x) => !x.isClosed())) await p.evaluate((c) => window.__ARENA__.step(c), chunk);
  };
  const host = await open();
  await step(1);
  // Two guests behave like website players who typed a name (the app itself cannot type one).
  const bob = await open();
  const cat = await open();
  await bob.evaluate(() => window.__ARENA__.session.setNickname('TypedBob'));
  await cat.evaluate(() => window.__ARENA__.session.setNickname('TypedCat'));
  await step(3);
  const sum = await host.evaluate(() => window.__ARENA__.summary());
  ok(sum.isHost, `(setup) the first page hosts (${sum.host} / ${sum.me})`);
  const bobId = await bob.evaluate(() => window.__ARENA__.session.selfId());
  const catId = await cat.evaluate(() => window.__ARENA__.session.selfId());
  const wantBob = gen(bobId);
  const wantCat = gen(catId);
  const screen = () => host.evaluate(() => document.body.innerText);
  const typedOnScreen = async () => /Typed(Bob|Cat)/.exec(await screen())?.[0] ?? null;
  const wire = await host.evaluate(() => window.__ARENA__.session.lobbyPlayers().map((p) => p.name));
  ok(wire.includes('TypedBob') && wire.includes('TypedCat'), `(setup) the guests' presence really carries typed names (${wire.join(', ')})`);
  ok(!(await typedOnScreen()), "lobby: no typed name on the host's screen");
  const lobbyText = await screen();
  ok(lobbyText.includes(wantBob) && lobbyText.includes(wantCat), `lobby slots show the guests as "${wantBob}" / "${wantCat}" (seeded by their ids)`);
  await host.screenshot({ path: `${out}/privacy-lobby-${LANG}.jpg`, type: 'jpeg', quality: 70 });

  for (const g of [bob, cat]) await g.evaluate(() => window.__ARENA__.session.setReady(true));
  await step(1);
  await host.evaluate(() => window.__ARENA__.session.start());
  await step(1);
  await host.evaluate(() => {
    window.__feed = [];
    const g = window.__ARENA__.game();
    const prev = g.onFeed;
    g.onFeed = (t, tone) => {
      window.__feed.push(t);
      prev?.(t, tone);
    };
  });
  await step(5);
  await step(3);
  const s2 = await host.evaluate(() => window.__ARENA__.summary());
  const names = Object.fromEntries(s2.actors.map((x) => [x.id, x.name]));
  ok(s2.phase === 'playing' && names[bobId] === wantBob && names[catId] === wantCat, `round: the guests' machines are "${names[bobId]}" / "${names[catId]}"`);
  ok(!(await typedOnScreen()), 'round: name tags / board / feed show no typed name');
  await host.screenshot({ path: `${out}/privacy-round-${LANG}.jpg`, type: 'jpeg', quality: 70 });
  // Cat leaves mid-round → "<name> left the match" on the host.
  await cat.close();
  await step(8);
  const feed = await host.evaluate(() => window.__feed);
  ok(feed.length > 0 && feed.every((t) => !/Typed(Bob|Cat)/.test(t)), `feed lines never carry a typed name (${feed.length}: ${feed.slice(-2).join(' | ')})`);
  ok(feed.some((t) => t.includes(wantCat)), `the leave line names the guest by its generated name (${feed.filter((t) => t.includes(wantCat)).join(' | ') || 'none'})`);
  // Results: the host's own machine and the AI rivals shrink so a guest wins, then the round ends.
  // The standings come from the host with the roster's own (wire) names.
  await host.evaluate(() => {
    const g = window.__ARENA__.game();
    for (const a of g.actors) if (a.owned) a.mass = 0.2;
    g.matchTime = 1e4;
  });
  await step(2);
  const st = await host.evaluate(() => ({ ph: window.__ARENA__.session.match.ph, names: (window.__ARENA__.session.match.standings ?? []).map((s) => s.name) }));
  ok(st.ph === 'results', `round ended (${st.ph})`);
  const champ = st.names[0];
  ok(/^Typed(Bob|Cat)$/.test(champ), `(wire) standings keep the roster's own names for other clients, a guest first (${st.names.join(', ')})`);
  const res = await host.evaluate(() => document.querySelector('#arena .res .line')?.textContent ?? '');
  const wantChamp = champ === 'TypedBob' ? wantBob : wantCat;
  ok(res.includes(wantChamp), `results: the winner line names the guest "${wantChamp}" ("${res}")`);
  ok(!(await typedOnScreen()), 'results: no typed name on screen');
  await host.screenshot({ path: `${out}/privacy-results-${LANG}.jpg`, type: 'jpeg', quality: 70 });
  await ctx.close();
}

await browser.close();
server.close();
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exit(fails ? 1 : 0);
