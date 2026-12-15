// Christmas Village review renders (root CLAUDE.md §17): fixed map views + gameplay stills.
// node tools/christmas-shots.mjs [--quality high|medium|low] [--only name,name] [--phone] [--play]
//   → renders/review/christmas/<shot>[-phone].jpg
// Map views hide the HUD (canvas only); --play adds autopilot gameplay stills with the HUD.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const root = '/home/user/cinema-video-director-1.0.0';
const arg = (n, f) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : f);
const quality = arg('--quality', 'high');
const only = arg('--only', null)?.split(',');
const phone = process.argv.includes('--phone');
const play = process.argv.includes('--play');
const out = `${root}/renders/review/christmas/`;
await mkdir(out, { recursive: true });

// [name, camera position, look target, fov]
const SHOTS = [
  ['01-overview', [120, 95, 120], [0, 4, 0], 50],
  ['02-plaza-tree', [26, 9, 52], [0, 22, 0], 55],
  ['03-plaza-street', [6, 2.2, 40], [0, 6, 10], 60],
  ['04-market', [-30, 14, -30], [-56, 1, -56], 55],
  ['05-market-street', [-50, 2.4, -37.5], [-56, 2.2, -50], 60],
  ['06-workshop', [36, 10, -30], [62, 5, -68], 55],
  ['07-sleigh', [40, 3.2, -34], [50, 1.2, -42], 55],
  ['08-cottages', [-28, 16, 30], [-56, 4, 60], 55],
  ['09-village-street', [-50, 2.2, 44], [-56, 6, 58], 62],
  ['10-pond', [30, 14, 28], [54, 0, 52], 55],
  ['11-candy-forest', [64, 7, 22], [88, 3, 50], 58],
  ['12-tree-base', [16, 3, 16], [0, 10, 0], 62],
  ['13-under-canopy', [6, 18, 12], [-6, 2, 40], 60],
];

const vite = await import('vite');
const server = await vite.createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5211, strictPort: false, hmr: false } });
await server.listen();
const base = `${server.resolvedUrls.local[0]}game/`;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const viewport = phone ? { width: 844, height: 390 } : { width: 1280, height: 720 };
const p = await b.newPage({ viewport, deviceScaleFactor: 1, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await p.goto(`${base}?mode=arena&net=solo&test=1&quality=${quality}&name=You&lang=en`);
await p.waitForFunction(() => window.__ARENA__?.ready, null, { timeout: 240000 });
await p.evaluate(() => {
  const S = window.__ARENA__.session;
  S.setCity('christmas');
  S.start();
  window.__ARENA__.step(0.5);
});
const suffix = phone ? '-phone' : '';
const hud = await p.addStyleTag({ content: '* { visibility: hidden !important; } canvas { visibility: visible !important; }' });
for (const [name, pos, at, fov] of SHOTS) {
  if (only && !only.includes(name)) continue;
  const stats = await p.evaluate(
    ({ pos, at, fov }) => {
      const A = window.__ARENA__;
      const g = A.game();
      g.camera.position.set(...pos);
      g.camera.fov = fov;
      g.camera.updateProjectionMatrix();
      g.camera.lookAt(...at);
      g.camera.updateMatrixWorld();
      g.atmosphere?.update(0.016, g.time, g.camera);
      A.render();
      return A.stats();
    },
    { pos, at, fov },
  );
  await p.locator('canvas').first().screenshot({ path: `${out}${name}${suffix}.jpg`, type: 'jpeg', quality: 82 });
  console.log(name, JSON.stringify(stats));
}
if (play) {
  await hud.evaluate((el) => el.remove());
  await p.evaluate(() => window.__ARENA__.autopilot(true));
  for (const [t, name] of [[20, 'play-20s'], [90, 'play-90s'], [200, 'play-200s'], [246, 'play-tree-open'], [262, 'play-end']]) {
    // Small steps with microtask yields so the loop-back transport delivers (claims, grants).
    const s = await p.evaluate(async (t) => {
      let s;
      for (let i = 0; i < 15 * 400; i++) {
        s = window.__ARENA__.step(1 / 15);
        await null;
        await null;
        if (s.t >= t || s.phase === 'results') break;
      }
      return { t: s.t, phase: s.phase, climaxLeft: s.climaxLeft };
    }, t);
    console.log(name, JSON.stringify(s));
    await p.evaluate(() => window.__ARENA__.render());
    await p.screenshot({ path: `${out}${name}${suffix}.jpg`, type: 'jpeg', quality: 82 });
    console.log(name, JSON.stringify(await p.evaluate(() => window.__ARENA__.stats())));
  }
}
console.log('objects', await p.evaluate(() => window.__ARENA__.game().world.objects.length));
if (errors.length) console.log('ERRORS', errors.slice(0, 10).join('\n'));
await b.close();
await server.close();
