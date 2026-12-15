// Per-map render budget comparison (technical-art.md budgets): plays an autopilot arena round on
// each map and samples renderer.info (draw calls, triangles) plus CPU step and synced render time
// at fixed match times. Headless Chromium rasterises in software (SwiftShader): times are RELATIVE
// evidence between maps on the same machine, never absolute FPS.
// node tools/map-perf.mjs [--cities christmas,paris,halloween] [--tiers high,low] [--at 20,90,180,240]
import { chromium } from 'playwright';

const root = '/home/user/cinema-video-director-1.0.0';
const arg = (n, f) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : f);
const cities = arg('--cities', 'christmas,paris,halloween').split(',');
const tiers = arg('--tiers', 'high,low').split(',');
const at = arg('--at', '20,90,180,240').split(',').map(Number);
const vite = await import('vite');
const server = await vite.createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5215, strictPort: false, hmr: false } });
await server.listen();
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const rows = [];
for (const tier of tiers)
  for (const city of cities) {
    const p = await b.newPage({ viewport: { width: 844, height: 390 } });
    p.on('pageerror', (e) => console.log('pageerror', e.message));
    console.log('loading', tier, city);
    await p.goto(`${server.resolvedUrls.local[0]}game/?mode=arena&net=solo&test=1&quality=${tier}&name=You&lang=en`);
    await p.waitForFunction(() => window.__ARENA__?.ready, null, { timeout: 240000 });
    await p.evaluate((c) => {
      const S = window.__ARENA__.session;
      S.setCity(c);
      S.start();
      window.__ARENA__.step(0.2);
      window.__ARENA__.autopilot(true);
    }, city);
    for (const t of at) {
      const r = await p.evaluate(async (t) => {
        const A = window.__ARENA__;
        let s;
        const t0 = performance.now();
        let steps = 0;
        // Small steps with microtask yields: the loop-back transport delivers between steps.
        for (;;) {
          s = A.step(1 / 15);
          steps++;
          await null;
          await null;
          if (s.t >= t || s.phase === 'results' || steps > 15 * 400) break;
        }
        const stepMs = (performance.now() - t0) / (steps * 4);
        const r0 = performance.now();
        A.render();
        const renderMs = performance.now() - r0;
        const st = A.stats();
        return { t: +s.t.toFixed(0), phase: s.phase, calls: st.calls, tris: st.triangles, stepMs: +stepMs.toFixed(2), renderMs: Math.round(renderMs), d: s.actors.find((a) => a.kind !== 'bot')?.d };
      }, t);
      rows.push({ tier, city, ...r });
      console.log(tier, city, JSON.stringify(r));
      if (r.phase === 'results') break;
    }
    await p.close();
  }
await b.close();
await server.close();
