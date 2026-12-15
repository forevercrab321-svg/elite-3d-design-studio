/**
 * CHRISTMAS VILLAGE — Santa's gift airdrop (docs/superpowers/plans/2026-12-15-christmas-map.md, Task 2).
 * Balance for the Christmas map only; every other city keeps arenaConfig as it is.
 *
 * Every ~35–45 s Santa's sleigh crosses the sky on a seeded line and drops 4–6 gift boxes along
 * it; every third pass also drops one Golden Gift with a light beacon. Each gift shows a landing
 * marker from the moment it leaves the sleigh until touchdown. Gifts are food like any object:
 * the first machine big enough to eat one gets it. The host decides the landing spots (open ground
 * only, never right under a machine that could eat it at once) and who ate what; every page
 * spawns the same gifts from the host's word (arena/sleigh.ts, ArenaSession `xp` / `xg`).
 *
 * Every machine wears a Santa hat on this map (entities/Hat.ts, `santa`).
 */
export const CHRISTMAS_CITY = 'christmas';

export const isChristmas = (city: string | undefined): boolean => city === CHRISTMAS_CITY;

/** Christmas season (1 Dec – 6 Jan, player's local date): the pickers list Christmas Village first. */
export function christmasSeason(now = new Date()): boolean {
  const m = now.getMonth();
  return m === 11 || (m === 0 && now.getDate() <= 6);
}

/** Level-picker order: in season, Christmas Village moves to the top; otherwise campaign order. */
export function pickerOrder<T extends { id: string }>(cities: readonly T[], now = new Date()): T[] {
  if (!christmasSeason(now)) return [...cities];
  return [...cities.filter((c) => isChristmas(c.id)), ...cities.filter((c) => !isChristmas(c.id))];
}

/**
 * Test harness only (`?test=1&xmas=1`): run the airdrop and the hats on any map, so the system can
 * be checked before or apart from the Christmas map itself. Never on in a normal page.
 */
const FORCE: boolean = typeof location !== 'undefined' && /[?&]test=1(&|$)/.test(location.search) && /[?&]xmas=1(&|$)/.test(location.search);

/** Santa's airdrop and the forced Santa hat run on this map. */
export const festiveMap = (city: string | undefined): boolean => isChristmas(city) || FORCE;

/** The hat every machine wears on the Christmas map. */
export const FESTIVE_HAT = 'santa';

export interface GiftKind {
  /** Size class (SIZE_CLASSES): who may eat it. */
  cls: number;
  /** Box size [w, h, d] in metres (real gift boxes, a little generous so they read from the chase camera). */
  size: [number, number, number];
  /** Mass reward: max(base kg, eater mass × share), × the catch-up multiplier like any pickup. */
  base: number;
  share: number;
}

export const SLEIGH = {
  /** First pass (match s), then one every intervalMin–intervalMax s (seeded per pass). */
  firstPassAt: 22,
  intervalMin: 35,
  intervalMax: 45,
  /** No new pass in the last seconds of the round (gifts would land after the whistle). */
  lastCallSeconds: 18,
  /** Gifts per pass (inclusive range). */
  giftsMin: 4,
  giftsMax: 6,
  /** Every `goldenEvery`-th pass (3rd, 6th …) also drops one Golden Gift. */
  goldenEvery: 3,
  /** Flight: ground speed (m/s), cruise altitude over the map (m), entry / exit height (m). */
  speed: 21,
  altitude: 17,
  entryAltitude: 34,
  /** Over a tall landmark near its line the sleigh cruises this far above it (m), up to maxAltitude. */
  clearAbove: 7,
  maxAltitude: 90,
  /** The line runs this far past the map edges (m) so the sleigh flies in and out of view. */
  overfly: 45,
  /** The line passes within this share of the half-size from the centre (drops land in play). */
  centreSpread: 0.6,
  /** Drops happen between these fractions of the in-bounds part of the line. */
  dropFrom: 0.14,
  dropTo: 0.86,
  /** Seconds from release to touchdown (the landing marker shows for all of it). */
  fallSeconds: 2.4,
  /** Golden gifts float down a little slower (more time to race for the marker). */
  goldenFallSeconds: 3.4,
  /** Landing rules: keep this far inside the bounds (m). */
  edgeMargin: 8,
  /** Clear ground around the box: no building, wall or class ≥ 2 prop within the box radius + this (m). */
  clearance: 0.8,
  /**
   * No landing within this many metres (plus the machine's radius) of a machine that could eat the
   * gift: it would vanish into it before anyone saw it land.
   */
  eaterClearance: 4,
  /** Search for a valid spot around the sleigh's drop point: rings of this step (m), up to this radius. */
  searchStep: 2.5,
  searchRadius: 14,
  /** Pickup reach: machine radius × (1 + reachFactor) + the box half-size. */
  reachFactor: 0.15,
  /** At most this many gifts on the ground; the oldest one fades out when another lands. */
  maxLive: 14,
  /** An unclaimed gift fades out after this long on the ground (s). */
  maxGroundSeconds: 40,
  /** Kinds per drop: [weight, kind] (regular gifts). */
  mix: [
    [0.3, 0],
    [0.4, 1],
    [0.3, 2],
  ] as readonly (readonly [number, number])[],
  /** Golden gift: worth much more (like a golden crate, × 1.5), beacon visible across the map. */
  goldenBeaconHeight: 60,
} as const;

/** Regular gift kinds (index 0–2) and the Golden Gift (index GOLDEN). */
export const GIFT_KINDS: readonly GiftKind[] = [
  { cls: 1, size: [0.34, 0.28, 0.34], base: 6, share: 0.02 },
  { cls: 2, size: [0.6, 0.44, 0.52], base: 14, share: 0.03 },
  { cls: 3, size: [0.92, 0.66, 0.8], base: 30, share: 0.04 },
  { cls: 2, size: [0.72, 0.6, 0.72], base: 60, share: 0.12 },
];
export const GOLDEN = 3;
