// Render the native app icons and launch screens (Capacitor iOS / Android) from public/icons/icon.svg.
//   node tools/render-native-assets.mjs
// iOS:     AppIcon 1024×1024 (full-bleed, opaque RGB: App Store rejects alpha), Splash 2732×2732 ×3.
// Android: legacy ic_launcher + ic_launcher_round (48–192 px), adaptive-icon foreground/background
//          layers (108 dp: 108–432 px, mark inside the 66 dp safe circle), splash.png per density
//          (landscape; the portrait set is kept for completeness).
// Launch screen = the boot screen's look (#16181a, orange icon tile, GROW EVERYTHING wordmark), so
// the app goes launch screen → boot progress bar → game without a flash.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const root = resolve(import.meta.dirname, '..');
const svg = readFileSync(resolve(root, 'public/icons/icon.svg'), 'utf8');
const defs = svg.match(/<defs>[\s\S]*?<\/defs>/)[0];
const mark = svg.match(/<g id="mark">[\s\S]*?<\/g>/)[0];
const BG = '#16181a';

/** Full-bleed square, gradient background, the mark scaled about the centre (as tools/render-icons.mjs). */
const fullBleed = (scale, background = true) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  ${defs}${background ? '<rect width="512" height="512" fill="url(#bg)"/>' : ''}
  <g transform="translate(256 262) scale(${scale}) translate(-256 -268)">${mark}</g></svg>`;
const circle = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  ${defs}<circle cx="256" cy="256" r="256" fill="url(#bg)"/>
  <g transform="translate(256 262) scale(${scale}) translate(-256 -268)">${mark}</g></svg>`;

/** Launch screen: dark field, rounded icon tile, wordmark under it, centred (survives aspect-fill crops). */
const splashHtml = (w, h) => {
  const s = Math.min(w, h);
  const tile = Math.round(s * 0.2);
  const font = Math.round(tile * 0.17);
  const dataUrl = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  return `<!doctype html><html><head><style>html,body{margin:0;width:${w}px;height:${h}px;background:${BG}}
  body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(tile * 0.16)}px}
  img{width:${tile}px;height:${tile}px;display:block}
  b{font:900 ${font}px/1 system-ui,-apple-system,'Segoe UI',sans-serif;letter-spacing:.14em;color:#ffb347;padding-left:.14em}</style></head>
  <body><img src="${dataUrl}"><b>GROW EVERYTHING</b></body></html>`;
};

const svgHtml = (src, size) =>
  `<!doctype html><html><head><style>html,body{margin:0;background:transparent}img{display:block;width:${size}px;height:${size}px}</style></head><body><img src="data:image/svg+xml;base64,${Buffer.from(src).toString('base64')}"></body></html>`;

const ios = resolve(root, 'ios/App/App/Assets.xcassets');
const res = resolve(root, 'android/app/src/main/res');
const jobs = [];
// iOS: one 1024 icon, opaque.
jobs.push({ out: resolve(ios, 'AppIcon.appiconset/AppIcon-512@2x.png'), w: 1024, h: 1024, html: svgHtml(fullBleed(0.9), 1024), opaque: true });
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) jobs.push({ out: resolve(ios, 'Splash.imageset', f), w: 2732, h: 2732, html: splashHtml(2732, 2732), opaque: true });
// Android launcher icons.
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(dens)) {
  const legacy = Math.round(48 * k);
  const layer = Math.round(108 * k);
  jobs.push({ out: resolve(res, `mipmap-${d}/ic_launcher.png`), w: legacy, h: legacy, html: svgHtml(svg, legacy) });
  jobs.push({ out: resolve(res, `mipmap-${d}/ic_launcher_round.png`), w: legacy, h: legacy, html: svgHtml(circle(0.74), legacy) });
  // Adaptive layers: 108 dp canvas, launchers mask to ≥ 72 dp and keep a 66 dp safe circle.
  jobs.push({ out: resolve(res, `mipmap-${d}/ic_launcher_foreground.png`), w: layer, h: layer, html: svgHtml(fullBleed(0.68, false), layer) });
  jobs.push({ out: resolve(res, `mipmap-${d}/ic_launcher_background.png`), w: layer, h: layer, html: svgHtml(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}<rect width="512" height="512" fill="url(#bg)"/></svg>`, layer), opaque: true });
}
// Android splash (pre-Android 12 window background; 12+ shows the adaptive icon on #16181a).
const land = { mdpi: [480, 320], hdpi: [800, 480], xhdpi: [1280, 720], xxhdpi: [1600, 960], xxxhdpi: [1920, 1280] };
for (const [d, [w, h]] of Object.entries(land)) {
  jobs.push({ out: resolve(res, `drawable-land-${d}/splash.png`), w, h, html: splashHtml(w, h), opaque: true });
  jobs.push({ out: resolve(res, `drawable-port-${d}/splash.png`), w: h, h: w, html: splashHtml(h, w), opaque: true });
}
jobs.push({ out: resolve(res, 'drawable/splash.png'), w: 480, h: 320, html: splashHtml(480, 320), opaque: true });

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const job of jobs) {
  const page = await browser.newPage({ viewport: { width: job.w, height: job.h }, deviceScaleFactor: 1 });
  await page.setContent(job.html);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  const buf = await page.screenshot({ omitBackground: !job.opaque, clip: { x: 0, y: 0, width: job.w, height: job.h } });
  await page.close();
  mkdirSync(dirname(job.out), { recursive: true });
  if (job.opaque) {
    // Re-encode as 8-bit RGB without an alpha channel (App Store icon rule; smaller splash files).
    const png = PNG.sync.read(buf);
    writeFileSync(job.out, PNG.sync.write(png, { colorType: 2, inputHasAlpha: true }));
  } else writeFileSync(job.out, buf);
  console.log(`${job.out.slice(root.length + 1)} ${job.w}×${job.h}`);
}
await browser.close();
