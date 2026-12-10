#!/usr/bin/env node
// Home screen review shots: renders/review/mobile/home-<W>x<H>-<lang>[-<skin>].jpg
// Starts its own Vite dev server (HMR and file watching off, so saves elsewhere in the tree do not
// reload the page mid-shot) and opens /game/?hub=demo (dev-only fake room directory: "23 online",
// sample rooms). Phones get touch, a 47/47/21 safe-area inset and CSS-pixel JPEGs.
//   node tools/home-shots.mjs                      → 844×390, 800×360, 1280×720 × zh, en (first-time player)
//   SKIN=shark node tools/home-shots.mjs           → same with a body kit + party hat equipped and 1,250 coins
//   SIZES=844x390 LANGS=zh SHEETS=1 node tools/home-shots.mjs   → also the friends / level / settings sheets and the shop
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = resolve(root, process.env.OUT ?? 'renders/review/mobile');
mkdirSync(out, { recursive: true });
const sizes = (process.env.SIZES ?? '844x390,800x360,1280x720').split(',').map((s) => s.split('x').map(Number));
const langs = (process.env.LANGS ?? 'zh,en').split(',');
const skin = process.env.SKIN ?? '';

const server = await createServer({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0;
for (const [W, H] of sizes) {
  const phone = H < 500;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  for (const lang of langs) {
    const p = await ctx.newPage();
    if (phone) await (await ctx.newCDPSession(p)).send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 47, right: 47, top: 0, bottom: 21 } });
    if (skin)
      await p.addInitScript(
        (s) => localStorage.setItem('grow-arena-progress-v1', JSON.stringify({ coins: 1250, unlocked: 2, wins: 1, played: 6, owned: [s, 'party'], skin: s, horn: 'clown', hat: 'party', gifts: [] })),
        skin,
      );
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    p.on('console', (m) => m.type() === 'error' && !/supabase|net::|Failed to load|WebSocket|ERR_/i.test(m.text()) && errs.push(m.text()));
    await p.goto(`${base}game/?hub=demo&quality=low&lang=${lang}`);
    await p.waitForFunction(() => document.querySelector('#ge-hub [data-a="quick"]') && document.querySelector('#ge-boot')?.classList.contains('out'), null, { timeout: 180000 });
    await p.waitForTimeout(1500);
    const tag = `${W}x${H}-${lang}${skin ? `-${skin}` : ''}`;
    await p.screenshot({ path: `${out}/home-${tag}.jpg`, type: 'jpeg', quality: 72 });
    if (process.env.SHEETS) {
      for (const [a, n] of [['friends', 'friends'], ['city', 'cities'], ['settings', 'settings']]) {
        await p.click(`#ge-hub [data-a="${a}"]`);
        await p.waitForTimeout(400);
        await p.screenshot({ path: `${out}/home-${n}-${tag}.jpg`, type: 'jpeg', quality: 72 });
        await p.keyboard.press('Escape');
        await p.waitForTimeout(250);
      }
      await p.click('#ge-hub [data-a="shop"]');
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${out}/home-shop-${tag}.jpg`, type: 'jpeg', quality: 72 });
    }
    console.log(`home-${tag}.jpg`, errs.length ? `ERRORS ${errs.slice(0, 3).join(' | ')}` : 'ok');
    if (errs.length) failed++;
    await p.close();
  }
  await ctx.close();
}
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
