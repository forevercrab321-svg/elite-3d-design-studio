// Capture hunter review images (starts its own vite).
//   node tools/hunter-preview/shoot.mjs [--cast site|app] [--only face,quarter] → renders/review/hunters[-app]/
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const arg = (n, d) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : d);
const app = arg('--cast', 'site') === 'app';
if (app) process.env.VITE_PORTAL = 'native'; // HunterModel picks the cast from the build target
const only = arg('--only', '').split(',').filter(Boolean);
const vite = await import('vite');
const server = await vite.createServer({ root: process.cwd(), logLevel: 'error', cacheDir: `node_modules/.vite-hunter-${app ? 'app' : 'site'}`, server: { host: '127.0.0.1', port: app ? 5199 : 5198, strictPort: false, hmr: false } });
await server.listen();
const base = `${server.resolvedUrls.local[0]}tools/hunter-preview/`;
const out = `renders/review/hunters${app ? '-app' : ''}/`;
mkdirSync(out, { recursive: true });
const shots = [
  ['lineup', 'view=lineup'], ['quarter', 'view=quarter'], ['top', 'view=top'], ['back', 'view=back'], ['face', 'view=face'],
  ['poses-shock', 'view=poses&kind=shock'], ['poses-cannibal', 'view=poses&kind=cannibal'], ['poses-motel', 'view=poses&kind=motel'],
].filter(([n]) => !only.length || only.includes(n));
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let printed = false;
await Promise.all([0, 1, 2].map(async (w) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  for (const [name, qs] of shots.filter((_, i) => i % 3 === w)) {
    await page.goto(`${base}?${qs}`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
    await page.screenshot({ path: `${out}${name}.png` });
    if (!printed) { printed = true; console.log(JSON.stringify(await page.evaluate(() => window.__stats))); }
  }
}));
await browser.close();
await server.close();
