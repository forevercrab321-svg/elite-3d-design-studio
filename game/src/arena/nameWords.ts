/**
 * The generated-name vocabulary (adjective + noun, Chinese and English) and the pure rules on top
 * of it. No imports, so tools/mobile-names-test.mjs can load it straight into Node.
 *   · pairText: the name of a pair in one language ("闪电齿轮" / "Speedy Gear");
 *   · pairFromText: a text that IS a generated name, in either language → its pair (else null);
 *   · seededPair: a stable pair for any id (the native apps name other players from their id).
 * The native apps never show text a person typed (docs/mobile/store-checklist.md E7); every name
 * they show is built from these lists.
 */
export type NamePair = [adjective: number, noun: number];

export const ADJ: readonly (readonly [zh: string, en: string])[] = [
  ['闪电', 'Speedy'], ['铁皮', 'Rusty'], ['迷你', 'Tiny'], ['暴走', 'Turbo'], ['磁力', 'Zappy'], ['霓虹', 'Neon'],
  ['咕噜', 'Hungry'], ['午夜', 'Shadow'], ['火箭', 'Rocket'], ['滚滚', 'Rolling'], ['幸运', 'Lucky'], ['摇摆', 'Wobbly'],
];
export const NOUN: readonly (readonly [zh: string, en: string])[] = [
  ['齿轮', 'Gear'], ['扳手', 'Wrench'], ['螺丝', 'Bolt'], ['铲车', 'Dozer'], ['吞吞', 'Muncher'], ['活塞', 'Piston'],
  ['小钢炮', 'Rover'], ['铁罐', 'Can'], ['磁铁', 'Magnet'], ['废铁王', 'Scrapper'], ['飞轮', 'Flywheel'], ['电池', 'Battery'],
];

export function validPair(p: unknown): p is NamePair {
  return Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[0] >= 0 && p[0] < ADJ.length && p[1] >= 0 && p[1] < NOUN.length;
}

export function pairText([a, n]: NamePair, lang: 'zh' | 'en'): string {
  return lang === 'zh' ? `${ADJ[a][0]}${NOUN[n][0]}` : `${ADJ[a][1]} ${NOUN[n][1]}`;
}

const norm = (s: string): string => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
let lookup: Map<string, NamePair> | null = null;

/** The pair behind a generated name in either language, or null for anything else. */
export function pairFromText(text: string): NamePair | null {
  if (!lookup) {
    lookup = new Map();
    for (let a = 0; a < ADJ.length; a++)
      for (let n = 0; n < NOUN.length; n++) for (const l of ['zh', 'en'] as const) lookup.set(norm(pairText([a, n], l)), [a, n]);
  }
  const p = lookup.get(norm(text));
  return p ? [p[0], p[1]] : null;
}

/** A stable pair for an id (FNV-1a 32-bit): every client derives the same name from the same id. */
export function seededPair(seed: string): NamePair {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193) >>> 0;
  }
  // Final avalanche so ids that differ only in the last character still spread over both lists.
  h = (h ^ (h >>> 16)) >>> 0;
  h = Math.imul(h, 0x45d9f3b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return [h % ADJ.length, Math.floor(h / ADJ.length) % NOUN.length];
}
