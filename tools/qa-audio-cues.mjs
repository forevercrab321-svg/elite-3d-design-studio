// Regression: every SFX cue the arena can fire must schedule without throwing.
// Web Audio throws a RangeError on exponentialRampToValueAtTime(0, …); one such throw inside the
// frame loop froze the iOS app for good on the first Christmas sleigh pass (build 1.0 (2)).
// Test mode disables audio, so the playtests never reached these paths: this drives them directly.
// node tools/qa-audio-cues.mjs   (exit 1 on any throw)
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const root = '/home/user/cinema-video-director-1.0.0';
const src = readFileSync(`${root}/game/src/audio/AudioEngine.ts`, 'utf8');
const kinds = [...src.slice(src.indexOf('handle(e')).matchAll(/case '([a-zA-Z]+)'/g)].map((m) => m[1]);
const vite = await import('vite');
const server = await vite.createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5217, strictPort: false, hmr: false } });
await server.listen();
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
await p.goto(`${server.resolvedUrls.local[0]}game/`);
const res = await p.evaluate(async (kinds) => {
  const { AudioEngine } = await import('/game/src/audio/AudioEngine.ts');
  const a = new AudioEngine();
  a.start();
  for (let i = 0; i < 50 && a.ctx?.state !== 'running'; i++) await new Promise((r) => setTimeout(r, 20));
  const fails = [];
  if (a.ctx?.state !== 'running') fails.push('AudioContext never reached running: cue checks would be vacuous');
  // Per-frame update with degenerate inputs must not throw.
  for (const v of [0, -1, 1e6, NaN, Infinity, -Infinity])
    try {
      a.update(v, v, 1);
    } catch (err) {
      fails.push(`update(${v}): ${err.message}`);
    }
  let calls = 0;
  const vals = { golden: [false, true], cls: [0, 3, 5, 10], size: [0, 1, 20], level: [0, 0.01, 0.5, 1], high: [false, true], me: [false, true], horn: [0, 1, 2, 3] };
  for (const kind of [...new Set(kinds)])
    for (const golden of vals.golden) for (const cls of vals.cls) for (const size of vals.size) for (const level of vals.level) {
      const e = { kind, golden, cls, size, level, high: cls > 3, me: golden, horn: cls % 4 };
      for (let rep = 0; rep < 3; rep++) {
        calls++;
        try {
          a.handle(e);
        } catch (err) {
          fails.push(`${kind} ${JSON.stringify(e)}: ${err.message}`);
          break;
        }
      }
    }
  // While the context is suspended (mute / iOS interruption) cues must be dropped, not queued.
  await a.ctx.suspend();
  let made = 0;
  const orig = a.ctx.createOscillator.bind(a.ctx);
  a.ctx.createOscillator = () => (made++, orig());
  for (let i = 0; i < 200; i++) a.handle({ kind: 'absorb', cls: 5, size: 3 });
  a.ctx.createOscillator = orig;
  if (made) fails.push(`suspended context still created ${made} oscillators for 200 absorbs`);
  await a.ctx.resume();
  return { calls, fails: [...new Set(fails)].slice(0, 20), nFails: fails.length, kinds: [...new Set(kinds)].length };
}, kinds);
await b.close();
await server.close();
console.log(`${res.kinds} cue kinds, ${res.calls} calls, ${res.nFails} throws`);
for (const f of res.fails) console.log('FAIL', f);
console.log(res.nFails ? 'FAILED' : 'ALL PASS');
process.exit(res.nFails ? 1 : 0);
