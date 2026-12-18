// Soak / leak probe: plays several consecutive autopilot rounds on a map and samples JS heap,
// renderer.info.memory (geometries, textures), programs and scene object count every --every
// match seconds. Steady growth across rounds = a leak that eventually kills a phone WebView.
// node tools/soak.mjs [--city christmas] [--rounds 3] [--every 60] [--quality medium]
import { chromium } from 'playwright';

const root = '/home/user/cinema-video-director-1.0.0';
const arg = (n, f) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : f);
const city = arg('--city', 'christmas');
const rounds = Number(arg('--rounds', 3));
const every = Number(arg('--every', 60));
const quality = arg('--quality', 'medium');
const vite = await import('vite');
const server = await vite.createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5216, strictPort: false, hmr: false } });
await server.listen();
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const p = await b.newPage({ viewport: { width: 844, height: 390 } });
p.on('pageerror', (e) => console.log('pageerror', e.message));
p.on('console', (m) => m.type() === 'error' && console.log('console.error', m.text().slice(0, 200)));
await p.goto(`${server.resolvedUrls.local[0]}game/?mode=arena&net=solo&test=1&quality=${quality}&name=You&lang=en`);
await p.waitForFunction(() => window.__ARENA__?.ready && window.__GROW_RENDERER__, null, { timeout: 240000 });
const sample = (label) =>
  p.evaluate((label) => {
    globalThis.gc?.();
    const R = window.__GROW_RENDERER__;
    const A = window.__ARENA__;
    A.render();
    let objs = 0;
    const g = A.game();
    let root = g?.scene ?? g?.world?.scene ?? null;
    if (!root) for (const k of Object.keys(g ?? {})) if (g[k]?.isScene) root = g[k];
    while (root?.parent) root = root.parent;
    root?.traverse?.(() => objs++);
    return { label, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), geo: R.info.memory.geometries, tex: R.info.memory.textures, progs: R.info.programs?.length ?? 0, objs, world: A.stats().objects };
  }, label);
for (let round = 1; round <= rounds; round++) {
  if (round > 1)
    await p.evaluate(async () => {
      window.__ARENA__.session.toLobby();
      for (let i = 0; i < 4; i++) {
        window.__ARENA__.step(0.05);
        await new Promise((r) => setTimeout(r, 0));
      }
    });
  await p.evaluate((c) => {
    const S = window.__ARENA__.session;
    S.setCity(c);
    S.start();
    window.__ARENA__.step(0.2);
    window.__ARENA__.autopilot(true);
  }, city);
  for (let t = every; ; t += every) {
    const s = await p.evaluate(async (t) => {
      const A = window.__ARENA__;
      let s, steps = 0;
      for (;;) {
        s = A.step(1 / 15);
        if (++steps % 30 === 0) A.render();
        await null;
        await null;
        if (s.t >= t || s.phase === 'results' || steps > 15 * 400) break;
      }
      return { t: Math.round(s.t), phase: s.phase };
    }, t);
    console.log(JSON.stringify({ round, ...s, ...(await sample(`r${round}`)) }));
    if (s.phase === 'results' || s.t < t - 5) break;
  }
}
await b.close();
await server.close();
