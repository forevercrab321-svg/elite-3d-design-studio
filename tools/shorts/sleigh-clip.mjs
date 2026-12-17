// Portrait flyover of Santa's sleigh over Christmas Village (real game, headless Chromium) for the
// opening shot of a Christmas Short: a camera that rides beside the sleigh and slowly swings round
// to its front while the village passes below. HUD hidden. Frames f00000.jpg… at 30 fps.
//   CAPTURE_BASE=http://127.0.0.1:4410/game/ SHORT_OUT=/tmp/claude-0/shorts/sleigh [SECS=3.5] node tools/shorts/sleigh-clip.mjs
import { chromium } from '@playwright/test';
import { mkdirSync, rmSync } from 'node:fs';
const out = process.env.SHORT_OUT ?? '/tmp/claude-0/shorts/sleigh';
const secs = +(process.env.SECS ?? 3.5);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 1 });
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto(`${process.env.CAPTURE_BASE ?? 'http://127.0.0.1:4410/game/'}?mode=arena&net=solo&test=1&quality=high&name=You&lang=en&clip=1&seed=${process.env.SEED ?? 1}`);
await p.waitForFunction(() => window.__ARENA__?.ready, null, { timeout: 180000 });
await p.evaluate(async () => {
  const S = window.__ARENA__.session;
  S.setCity('christmas');
  S.start();
  const g = () => window.__ARENA__.game();
  for (let i = 0; i < 400 && (!g() || g().phase !== 'playing'); i++) { window.__ARENA__.step(0.25); await new Promise((r) => setTimeout(r, 0)); }
  window.__ARENA__.autopilot(true);
});
// Run to the first pass, then to the point where the sleigh is over the village.
await p.evaluate(() => {
  const g = window.__ARENA__.game();
  for (let i = 0; i < 800 && !(g.sleigh?.pass); i++) window.__ARENA__.step(0.25);
  if (!g.sleigh?.pass) throw new Error(`no sleigh pass (phase ${g.phase}, t ${g.matchTime})`);
  const s = g.sleigh;
  const { len } = s.span(s.pass);
  const target = s.pass.t0 + (len * 0.3) / 21;
  while (g.matchTime < target) window.__ARENA__.step(0.1);
});
await p.addStyleTag({ content: 'body > *:not(canvas) { display: none !important; }' });
const frames = Math.round(secs * 30);
for (let i = 0; i < frames; i++) {
  await p.evaluate((k) => {
    const g = window.__ARENA__.game();
    window.__ARENA__.step(1 / 30);
    const s = g.sleigh;
    const pos = s.sleighAt(g.matchTime);
    if (!pos) return;
    const pa = s.pass;
    const h = Math.atan2(-(pa.bx - pa.ax), -(pa.bz - pa.az));
    const fwd = [-Math.sin(h), -Math.cos(h)];
    const side = [Math.cos(h), -Math.sin(h)];
    // Front three-quarter: the team flies at the camera with the sleigh behind it (a portrait frame is too
    // narrow for a side view of the whole team); the camera eases in and drifts to the side.
    const ahead = 19 - 8 * k;
    const off = 4 + 3 * k;
    const cx = pos.x + fwd[0] * ahead + side[0] * off;
    const cz = pos.z + fwd[1] * ahead + side[1] * off;
    g.camera.position.set(cx, pos.y + 2.2, cz);
    g.camera.fov = 50;
    g.camera.updateProjectionMatrix();
    g.camera.lookAt(pos.x + fwd[0] * 3, pos.y + 0.2, pos.z + fwd[1] * 3);
    window.__ARENA__.render();
  }, i / (frames - 1));
  await p.screenshot({ path: `${out}/f${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92 });
}
console.log('frames', frames, out);
await b.close();
