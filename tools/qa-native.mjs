#!/usr/bin/env node
// QA: the native-app web layer (dist-native) on a phone in landscape, with a simulated notch.
// Serves dist-native statically (as the Capacitor WebView would), opens it in Chromium as an
// iPhone-class phone (844×390, touch, DPR 3) with safe-area insets 47/47/21 (CDP override), then:
// home (no text field; › vehicle; friends / level / settings sheets audited) → tap PLAY → round
// starts with the home's vehicle → joystick drag + DASH tap → HUD / buttons inside the safe area and
// ≥ 44 px → back button (leave-round card) → lobby → invite link → panels → home → friends sheet:
// Create room and Join by code each reach a lobby.
// Screenshots (CSS-pixel JPEGs) go to renders/review/mobile/.
//   npm run build:native (or node tools/build-portal.mjs native) && node tools/qa-native.mjs [--w 844 --h 390]
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const arg = (n, d) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : d);
const W = Number(arg('--w', 844));
const H = Number(arg('--h', 390));
const SAFE = { left: Number(arg('--inset', 47)), right: Number(arg('--inset', 47)), top: 0, bottom: 21 };
const dir = resolve(root, 'dist-native');
if (!existsSync(join(dir, 'index.html'))) throw new Error('dist-native missing: run node tools/build-portal.mjs native');
const out = resolve(root, 'renders/review/mobile');
mkdirSync(out, { recursive: true });
const tag = `${W}x${H}`;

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

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: SAFE });
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
// The sandbox blocks Supabase (the game falls back to offline vs AI); those network errors are expected.
p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_TUNNEL|supabase|net::|WebSocket/i.test(m.text()) && errors.push(m.text()));

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`);
  if (!c) fails++;
};
const shot = async (name) => {
  await p.screenshot({ path: `${out}/${name}-${tag}.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
  console.log(`      → renders/review/mobile/${name}-${tag}.jpg`);
};
const until = async (fn, arg, ms = 120000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 250 });

/**
 * Every visible control in `scope`: inside the safe area, ≥ 44 px, no two overlapping. Boxes are
 * clipped by scrolling / overflow-hidden ancestors (a list item scrolled half out of its column is
 * judged by its visible part); a checkbox inside a <label> is judged by the label (the tap target).
 */
const audit = (scope) =>
  p.evaluate(
    ({ scope, safe, W, H }) => {
      const clip = (e) => {
        let r = e.getBoundingClientRect();
        let box = { l: r.left, t: r.top, r: r.right, b: r.bottom };
        for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
          const s = getComputedStyle(a);
          if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
          const c = a.getBoundingClientRect();
          box = { l: Math.max(box.l, c.left), t: Math.max(box.t, c.top), r: Math.min(box.r, c.right), b: Math.min(box.b, c.bottom) };
        }
        return box;
      };
      const target = (e) => (e.matches('input[type="checkbox"], input[type="radio"]') && e.closest('label')) || e;
      const els = [...new Set([...document.querySelectorAll(scope)].map(target))].filter((e) => {
        const s = getComputedStyle(e);
        const v = clip(e);
        return v.r - v.l > 1 && v.b - v.t > 1 && s.visibility !== 'hidden' && s.display !== 'none' && e.closest('[hidden]') === null && v.r > 0 && v.b > 0 && v.l < W && v.t < H;
      });
      const name = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''}${e.dataset.a ? `[${e.dataset.a}]` : e.dataset.e ? `[e${e.dataset.e}]` : ''} "${(e.textContent ?? '').trim().slice(0, 18)}"`;
      const small = [];
      const unsafe = [];
      const boxes = els.map((e) => ({ e, r: e.getBoundingClientRect(), v: clip(e) }));
      for (const { e, r, v } of boxes) {
        // A read-only field (the invite link next to its Copy button) is for reading, not tapping.
        if (e.matches('button, a, input:not([readonly]), label, [role="radio"]') && Math.min(r.width, r.height) < 44 - 0.5) small.push(`${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}`);
        if (v.l < safe.left - 0.5 || v.r > W - safe.right + 0.5 || v.t < safe.top - 0.5 || v.b > H - safe.bottom + 0.5) unsafe.push(`${name(e)} [${Math.round(v.l)},${Math.round(v.t)} → ${Math.round(v.r)},${Math.round(v.b)}]`);
      }
      const overlap = [];
      const btns = boxes.filter(({ e }) => e.matches('button, a, input, label')).map(({ e, v }) => ({ e, r: { left: v.l, top: v.t, right: v.r, bottom: v.b } }));
      for (let i = 0; i < btns.length; i++)
        for (let j = i + 1; j < btns.length; j++) {
          const a = btns[i].r;
          const b = btns[j].r;
          if (btns[i].e.contains(btns[j].e) || btns[j].e.contains(btns[i].e)) continue;
          const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ix > 1 && iy > 1) overlap.push(`${name(btns[i].e)} × ${name(btns[j].e)}`);
        }
      // Text that overflows its own box (clipped labels).
      const overflow = els.filter((e) => e.matches('button, .chip, h1, h2, .title, .brand') && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible').map(name);
      return { count: els.length, small, unsafe, overlap, overflow };
    },
    { scope, safe: SAFE, W, H },
  );
const report = (label, a) => {
  ok(a.unsafe.length === 0, `${label}: ${a.count} elements, all inside the safe area ${a.unsafe.length ? '— ' + a.unsafe.slice(0, 6).join(' | ') : ''}`);
  ok(a.small.length === 0, `${label}: tap targets ≥ 44 px ${a.small.length ? '— ' + a.small.slice(0, 8).join(' | ') : ''}`);
  ok(a.overlap.length === 0, `${label}: no overlapping buttons ${a.overlap.length ? '— ' + a.overlap.slice(0, 4).join(' | ') : ''}`);
  ok(a.overflow.length === 0, `${label}: no clipped labels ${a.overflow.length ? '— ' + a.overflow.slice(0, 4).join(' | ') : ''}`);
};

// ── 1. Cold start → room browser ────────────────────────────────────────────────────────────
const t0 = Date.now();
await p.goto(`${base}?lang=en&name=Thumb&quality=low`);
await until(() => document.querySelector('#ge-hub [data-a="quick"]') && document.querySelector('#ge-boot')?.classList.contains('out'));
ok(true, `home screen up in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
ok((await p.$$('.ge-rotate, .ge-full, .ge-a2hs')).length === 0, 'native build installs no rotate card, ⛶ button or A2HS sheet');
await p.waitForTimeout(600);
await shot('01-hub');
const homeSel = '#ge-hub button, #ge-hub input, #ge-hub h1, #ge-hub .title, #ge-hub .chip';
report('home', await audit(homeSel));
// Home = one screen, one thing: nothing to type before playing (the name lives in settings).
ok(!(await p.evaluate(() => [...document.querySelectorAll('#ge-hub input')].some((i) => i.offsetParent !== null))), 'home has no text field on the first screen');
const vName = () => p.$eval('#ge-hub .vname .n', (e) => e.textContent);
const v0 = await vName();
await p.tap('#ge-hub [data-a="next"]');
const v1 = await vName();
ok(!!v0 && !!v1 && v0 !== v1, `› changes the vehicle on the home (${v0} → ${v1})`);
// Every sheet: opens by touch, its controls pass the same audit, ✕ closes it.
for (const [btn, sheet, label] of [['friends', 'friends', 'friends sheet'], ['city', 'cities', 'level picker'], ['settings', 'settings', 'settings sheet']]) {
  await p.tap(`#ge-hub [data-a="${btn}"]`);
  await p.waitForSelector(`#ge-hub .sheet[data-sheet="${sheet}"]:not([hidden])`, { timeout: 5000 });
  await p.waitForTimeout(350); // slide-in
  await shot(`01-home-${sheet}`);
  report(label, await audit(`#ge-hub .sheet[data-sheet="${sheet}"] button, #ge-hub .sheet[data-sheet="${sheet}"] input, #ge-hub .sheet[data-sheet="${sheet}"] a`));
  if (sheet === 'settings') ok(!!(await p.$('#ge-hub .sheet[data-sheet="settings"] input.nick')), 'the nickname is editable in settings');
  await p.tap(`#ge-hub .sheet[data-sheet="${sheet}"] .x`);
  ok(await p.evaluate((s) => document.querySelector(`#ge-hub .sheet[data-sheet="${s}"]`)?.hidden === true, sheet), `${label}: ✕ closes it`);
}

// ── 2. Quick play by touch → a round starts (offline vs AI here: Supabase is blocked) ─────────
await p.tap('#ge-hub [data-a="quick"]');
await until(() => window.__ARENA__?.game?.()?.phase === 'playing', null, 180000);
ok(true, 'tapping "Quick play" starts a round');
const drove = await p.evaluate(() => window.__ARENA__.game()?.local?.vehicle.id);
ok(drove === 'dozer', `the vehicle picked on the home drives in the round (${drove})`);
await p.waitForTimeout(1500);
await shot('02-round');
const hudSel = '#hud .panel, #arena .timer, #arena .board, #arena .map, #arena .emotes button, #arena .warm button, .ge-dash';
report('round HUD', await audit(hudSel));

// Joystick: left-side drag (CDP touch) must move the machine.
const me = () => p.evaluate(() => { const a = window.__ARENA__.game()?.local; return a ? { x: a.x, z: a.z, alive: a.alive } : null; });
const thumb = { x: Math.round(SAFE.left + 90), y: Math.round(H - SAFE.bottom - 90) };
const under = await p.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 24)}` : null; }, thumb);
ok(/^canvas/.test(under ?? ''), `left thumb spot (${thumb.x}, ${thumb.y}) is free canvas for the joystick [${under}]`);
const before = await me();
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: thumb.x, y: thumb.y, id: 1 }] });
for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: thumb.x, y: thumb.y - k * 9, id: 1 }] });
// Software rendering runs at a few frames per second: hold for 1.5 s of *game* time, not wall time.
const tHold = await p.evaluate(() => window.__ARENA__.game().matchTime);
await until((t) => window.__ARENA__.game().matchTime > t + 1.5, tHold, 60000);
await shot('03-joystick');
const held = await me();
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const moved = before && held ? Math.hypot(held.x - before.x, held.z - before.z) : 0;
ok(moved > 1, `joystick drag moves the machine (${moved.toFixed(1)} m in 1.5 s of game time)`);
const stickBox = await p.evaluate(() => { const r = document.querySelector('.ge-stick')?.getBoundingClientRect(); return r ? { l: r.left, b: r.bottom } : null; });
ok(!stickBox || stickBox.l >= SAFE.left, `joystick ring clear of the notch (${JSON.stringify(stickBox)})`);
const dash = await p.$('.ge-dash');
const db = dash ? await dash.boundingBox() : null;
ok(!!db && db.x + db.width <= W - SAFE.right && db.y + db.height <= H - SAFE.bottom && db.width >= 44, `DASH inside the safe area and ≥ 44 px (${JSON.stringify(db)})`);
// Count the game's own 'dash' event (the dash itself lasts a fraction of a second in real time).
await until(() => (window.__ARENA__.game()?.local?.dashCooldown ?? 1) <= 0, null, 15000).catch(() => null);
await p.evaluate(() => {
  const g = window.__ARENA__.game();
  const prev = g.onEvent;
  g.onEvent = (e) => {
    if (e.kind === 'dash') window.__dashes = (window.__dashes ?? 0) + 1;
    prev?.(e);
  };
});
if (dash) await dash.tap();
const dashed = await until(() => (window.__dashes ?? 0) > 0, null, 20000).then(() => true, () => false);
const dashState = await p.evaluate(() => { const a = window.__ARENA__.game()?.local; return a ? { cd: +a.dashCooldown.toFixed(2), t: +a.dashTime.toFixed(2), alive: a.alive, ph: window.__ARENA__.game().phase } : null; });
const hit = db ? await p.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName.toLowerCase()}.${e.className}` : null; }, { x: db.x + db.width / 2, y: db.y + db.height / 2 }) : null;
ok(dashed, `tapping DASH fires a dash (${JSON.stringify(dashState)}, under the finger: ${hit})`);

// ── 3. Android back button in a round → "Leave this round?" card ──────────────────────────
const handled = await p.evaluate(() => window.__ARENA__.back());
await p.waitForSelector('.ge-confirm', { timeout: 5000 });
ok(handled === true, 'back in a round is handled by the game (no abrupt quit)');
await shot('04-back-leave-card');
report('leave card', await audit('.ge-confirm button, .ge-confirm h3'));
await p.tap('.ge-confirm .no');
ok((await p.$('.ge-confirm')) === null && (await p.evaluate(() => window.__ARENA__.game()?.phase)) === 'playing', '"Keep playing" closes the card, the round goes on');
await p.evaluate(() => window.__ARENA__.back());
await p.waitForSelector('.ge-confirm');
await p.tap('.ge-confirm .yes');
await until(() => window.__ARENA__.session.match.ph === 'lobby', null, 20000);
ok(true, '"Leave" returns to the lobby');
await p.waitForTimeout(800);
await shot('05-lobby');
report('lobby', await audit('#arena .lobby button, #arena .lobby input, #arena .lobby .chip, #arena .lobby .title, #arena .lobby .brand'));

// ── 4. Invite link points at the public site, not the app's own origin ────────────────────
const invite = await p.$('#arena [data-a="copy"]');
if (invite) {
  await invite.tap();
  await p.waitForSelector('#arena .panel .linkrow input', { timeout: 5000 });
  const link = await p.$eval('#arena .panel .linkrow input', (i) => i.value);
  ok(/^https:\/\/grow-everything\.vercel\.app\/game\//.test(link) && !link.includes('127.0.0.1'), `invite link is the public game URL (${link})`);
  await shot('06-invite');
  report('invite panel', await audit('#arena .panel button, #arena .panel input, #arena .panel a'));
  const legal = await p.$$eval('#arena .panel .links a', (as) => as.map((a) => a.getAttribute('href')));
  ok(true, `legal links in the panel (rewritten to the public site on device): ${legal.join(', ') || 'none'}`);
  ok(await p.evaluate(() => window.__ARENA__.back()), 'back with a panel open closes the panel');
  ok(!(await p.evaluate(() => !!document.querySelector('#arena .panel:not([hidden])'))), 'panel closed');
} else ok(false, 'lobby has an invite button');

// ── 5. Back in the lobby → room browser ──────────────────────────────────────────────────────
await Promise.all([p.waitForNavigation({ timeout: 20000 }).catch(() => null), p.evaluate(() => window.__ARENA__.back())]);
await until(() => document.querySelector('#ge-hub [data-a="quick"]'));
ok(true, 'back in the lobby goes to the home screen');
ok((await vName()) === v1, `the home remembers the vehicle (${await vName()})`);

// ── 6. Play with friends: Create room, and Join by code, each reach a room's lobby ──────────
const lobbyUp = () => until(() => window.__ARENA__?.session?.match?.ph === 'lobby' && !document.querySelector('#ge-hub') && !!document.querySelector('#arena .lobby:not([hidden])'), null, 60000);
await p.tap('#ge-hub [data-a="friends"]');
await p.waitForSelector('#ge-hub .sheet[data-sheet="friends"]:not([hidden])');
await p.tap('#ge-hub [data-a="create"]');
await lobbyUp();
ok(true, 'friends sheet → Create room reaches a lobby');
await Promise.all([p.waitForNavigation({ timeout: 20000 }).catch(() => null), p.evaluate(() => window.__ARENA__.back())]);
await until(() => document.querySelector('#ge-hub [data-a="friends"]'));
await p.tap('#ge-hub [data-a="friends"]');
await p.waitForSelector('#ge-hub .sheet[data-sheet="friends"]:not([hidden])');
await p.tap('#ge-hub input.code');
await p.keyboard.type('qa7k2');
await p.tap('#ge-hub .codeform button[type="submit"]');
await lobbyUp();
const joined = await p.evaluate(() => new URL(location.href).searchParams.get('room'));
ok(joined === 'QA7K2', `friends sheet → Join by code reaches that room (${joined})`);

ok(errors.length === 0, `no page / console errors ${errors.slice(0, 3).join(' | ')}`);
writeFileSync(`${out}/qa-native-${tag}.json`, JSON.stringify({ base, safe: SAFE, moved, dash: db, errors }, null, 1));
await browser.close();
server.close();
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exit(fails ? 1 : 0);
