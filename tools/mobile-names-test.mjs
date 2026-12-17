#!/usr/bin/env node
// GROW EVERYTHING — generated-name rules for the native apps (E7): every generated name passes the
// name filter unchanged, a generated name is recognised in either language, a typed name never is,
// and the seeded name of a player id is the same on every client.
// Usage: node --experimental-strip-types --no-warnings tools/mobile-names-test.mjs
import { ADJ, NOUN, pairFromText, pairText, seededPair } from '../game/src/arena/nameWords.ts';
import { cleanName } from '../game/src/arena/nameFilter.ts';

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log(`FAIL  ${m}`);
  }
};

let n = 0;
for (let a = 0; a < ADJ.length; a++)
  for (let b = 0; b < NOUN.length; b++)
    for (const lang of ['zh', 'en']) {
      const t = pairText([a, b], lang);
      n++;
      ok(cleanName(t, '#fallback') === t, `generated name passes the filter unchanged: "${t}"`);
      ok(t.length <= 16, `generated name ≤ 16 characters: "${t}"`);
      const back = pairFromText(t);
      ok(!!back && back[0] === a && back[1] === b, `"${t}" is recognised as pair ${a},${b} (got ${back})`);
    }
console.log(`${n} generated names checked`);

for (const typed of ['Bob', 'TypedBob', 'xX_Gamer_Xx', '小明', 'Speedy', 'Gear', 'Speedy Gear 2', '', '闪电', 'Player', 'Rustbucket'])
  ok(pairFromText(typed) === null, `typed name "${typed}" is not taken for a generated one`);
// Spacing / case variants of a generated name are still that name (it is our text either way).
ok(pairFromText('  speedy   gear ')?.join() === '0,0', 'whitespace / case variants of "Speedy Gear" are recognised');

// Seeded names: deterministic, in range, and spread over the list.
const ids = Array.from({ length: 2000 }, (_, i) => `p-${(i * 2654435761 >>> 0).toString(36)}`);
for (const id of ids.slice(0, 50)) {
  const p1 = seededPair(id);
  const p2 = seededPair(String(id));
  ok(p1[0] === p2[0] && p1[1] === p2[1], `seededPair(${id}) is deterministic`);
  ok(p1[0] >= 0 && p1[0] < ADJ.length && p1[1] >= 0 && p1[1] < NOUN.length, `seededPair(${id}) in range`);
}
const seen = new Set(ids.map((id) => seededPair(id).join()));
ok(seen.size >= ADJ.length * NOUN.length * 0.9, `seeded names cover the list (${seen.size}/${ADJ.length * NOUN.length})`);
ok(seededPair('p-abc').join() !== seededPair('p-abd').join() || seededPair('p-abc').join() !== seededPair('p-abe').join(), 'nearby ids get different names');

console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exit(fails ? 1 : 0);
