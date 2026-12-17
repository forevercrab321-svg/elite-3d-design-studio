// Capture skin review images: node tools/skin-preview/shoot.mjs (with vite on :5199 from the repo root).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const base = 'http://127.0.0.1:5199/tools/skin-preview/';
const out = 'renders/review/skins/';
mkdirSync(out, { recursive: true });
const shots = (process.env.SHOTS ?? 'chase-t1:tier=1&view=chase,front-t1:tier=1&view=front,chase-t4:tier=4&view=chase,hat-t2:tier=2&view=chase&hat=party')
  .split(',')
  .map((s) => s.split(':'));
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
for (const [name, qs] of shots) {
  await page.goto(`${base}?${qs}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  await page.screenshot({ path: `${out}${name}.png` });
  console.log(name, JSON.stringify(await page.evaluate(() => window.__stats)));
}
await browser.close();
