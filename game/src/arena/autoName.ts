import { L } from '../i18n';
import { cleanName } from './nameFilter';

/**
 * Auto-generated nickname (adjective + noun) so a first-time player never has to type before
 * playing. The pair of indices is remembered (not the text), so the same player reads as
 * "闪电齿轮" in Chinese and "Speedy Gear" in English. Every name stays ≤ 16 characters and still
 * goes through the name filter like any typed name.
 */
const ADJ: [zh: string, en: string][] = [
  ['闪电', 'Speedy'], ['铁皮', 'Rusty'], ['迷你', 'Tiny'], ['暴走', 'Turbo'], ['磁力', 'Zappy'], ['霓虹', 'Neon'],
  ['咕噜', 'Hungry'], ['午夜', 'Shadow'], ['火箭', 'Rocket'], ['滚滚', 'Rolling'], ['幸运', 'Lucky'], ['摇摆', 'Wobbly'],
];
const NOUN: [zh: string, en: string][] = [
  ['齿轮', 'Gear'], ['扳手', 'Wrench'], ['螺丝', 'Bolt'], ['铲车', 'Dozer'], ['吞吞', 'Muncher'], ['活塞', 'Piston'],
  ['小钢炮', 'Rover'], ['铁罐', 'Can'], ['磁铁', 'Magnet'], ['废铁王', 'Scrapper'], ['飞轮', 'Flywheel'], ['电池', 'Battery'],
];
const KEY = 'grow-arena-autoname';

function pair(): [number, number] {
  try {
    const m = /^(\d+),(\d+)$/.exec(localStorage.getItem(KEY) ?? '');
    if (m && Number(m[1]) < ADJ.length && Number(m[2]) < NOUN.length) return [Number(m[1]), Number(m[2])];
  } catch {
    /* storage blocked: a fresh name each visit */
  }
  return reroll();
}

/** Pick a new adjective + noun pair (and remember it). */
export function reroll(): [number, number] {
  const p: [number, number] = [Math.floor(Math.random() * ADJ.length), Math.floor(Math.random() * NOUN.length)];
  try {
    localStorage.setItem(KEY, p.join(','));
  } catch {
    /* storage blocked */
  }
  return p;
}

const fallback = () => `${L('玩家', 'Player')}${Math.floor(Math.random() * 900 + 100)}`;

/** This player's generated name in the current language. */
export function autoName(p: [number, number] = pair()): string {
  const [a, n] = p;
  return cleanName(L(`${ADJ[a][0]}${NOUN[n][0]}`, `${ADJ[a][1]} ${NOUN[n][1]}`), fallback());
}

