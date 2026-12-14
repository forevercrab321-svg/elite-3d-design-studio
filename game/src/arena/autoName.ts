import { L, lang } from '../i18n';
import { NATIVE_BUILD } from '../platform/Platform';
import { cleanName } from './nameFilter';
import { ADJ, NOUN, pairFromText, pairText, seededPair, validPair, type NamePair } from './nameWords';

/**
 * Auto-generated nickname (adjective + noun, nameWords.ts) so a first-time player never has to
 * type before playing. The pair of indices is remembered (not the text), so the same player reads
 * as "闪电齿轮" in Chinese and "Speedy Gear" in English. Every name stays ≤ 16 characters and still
 * goes through the name filter like any typed name.
 */
const KEY = 'grow-arena-autoname';

function pair(): NamePair {
  try {
    const m = /^(\d+),(\d+)$/.exec(localStorage.getItem(KEY) ?? '');
    const p = m ? [Number(m[1]), Number(m[2])] : null;
    if (validPair(p)) return p;
  } catch {
    /* storage blocked: a fresh name each visit */
  }
  return reroll();
}

/** Pick a new adjective + noun pair (and remember it). */
export function reroll(): NamePair {
  const p: NamePair = [Math.floor(Math.random() * ADJ.length), Math.floor(Math.random() * NOUN.length)];
  try {
    localStorage.setItem(KEY, p.join(','));
  } catch {
    /* storage blocked */
  }
  return p;
}

const fallback = () => `${L('玩家', 'Player')}${Math.floor(Math.random() * 900 + 100)}`;

/** This player's generated name in the current language. */
export function autoName(p: NamePair = pair()): string {
  return cleanName(pairText(p, lang), fallback());
}

/**
 * Native apps (App Store / Google Play, store-checklist E7): no text a person typed is ever shown.
 * Our own nickname is always a generated one, and every other player's name on screen comes from
 * shownName() instead of the text in their presence.
 */
export const GENERATED_NAMES_ONLY: boolean = NATIVE_BUILD;

/** AI rivals' names (ArenaSession): our own text, shown unchanged everywhere. */
export const AI_NAMES: readonly string[] = ['Rustbucket', 'Magna', 'Gearjaw', 'Scrapper', 'Hoover-9', 'Chomp'];

/**
 * Peer id → account id (the Supabase uid a room peer announces in its presence, NetPeer.by). A peer
 * id changes with every app launch / reconnect; the account id does not, so a website friend who
 * typed a name keeps the same generated name across sessions. Remembered for the page's lifetime
 * (a player who left is still named the same in the results).
 */
const accounts = new Map<string, string>();
export function rememberAccount(peerId: string, accountId: string | null): void {
  if (accountId && accounts.size < 512) accounts.set(peerId, accountId);
}

/**
 * The name to show for a player whose wire name is `raw` and whose id is `seed` (peer id — its
 * account id is used instead when known, see rememberAccount; the room code for a room-browser host). Website / portal builds: `raw` (already filtered), unchanged.
 * Native: an AI rival keeps its name; a generated name (another app, or a site player who kept the
 * generated one) is shown as that same name in this viewer's language, so friends see the name the
 * player sees for themselves; anything else (a typed name) becomes the generated name seeded by the
 * id — the same on every client, never the typed text.
 */
export function shownName(raw: string, seed: string, generatedOnly = GENERATED_NAMES_ONLY): string {
  if (!generatedOnly) return raw;
  if (AI_NAMES.includes(raw)) return raw;
  return pairText(pairFromText(raw) ?? seededPair(accounts.get(seed) ?? seed), lang);
}
