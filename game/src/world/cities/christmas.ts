import * as THREE from 'three';
import type { Palette } from '../../art/environment';
import type { MaterialLibrary } from '../../art/materials';
import { CHRISTMAS_CITY } from '../../config/christmas';
import { OBJECT_TYPES, type ObjectTypeId } from '../../config/objects';
import { createSeededRandom } from '../../core/rng';
import { Batch } from '../architecture';
import type { CityBuild, CityDef, SpawnPoint } from '../city';
import type { Cluster, Placement, StaticBlock } from '../scrapCity';


/**
 * CHRISTMAS VILLAGE — the seasonal event map (plan: docs/superpowers/plans/2026-12-15-christmas-map.md).
 * A snowy village at blue hour around a central plaza with the Giant Christmas Tree. Real-world
 * metres, −Z = north, the same 192 m playable square as the other maps:
 *
 *              NW  CHRISTMAS MARKET     │      NE  SANTA'S WORKSHOP
 *     timber stalls round the carousel, │  the workshop hall, the parked sleigh and its
 *     toy trains, nutcrackers, the      │  light-up reindeer team, elf cottages, giant
 *     gingerbread manor                 │  gifts and nutcracker guards
 *   ──── cobbled lane ────(  PLAZA r 30 · GIANT TREE  )──── cobbled lane ────
 *              SW  THE VILLAGE          │      SE  FROZEN POND
 *     cottages and bakeries round the   │  skating pond, skate hut, ice sculptures,
 *     clock tower, gingerbread houses   │  snowmen; the candy-cane forest on the east edge
 *
 * Every size class exists with the same reward per class as the cities: sweets and trinkets
 * (0–2) → snowmen, sleds, wreaths, presents (3) → reindeer, trains, stalls, lamps (4) → big
 * snowmen, sculptures, gingerbread houses (5) → the sleigh, the carousel, giant gifts and canes,
 * decorated firs (6) → cottages, bakeries, giant figures (7, a 6.5 m machine) → the workshop,
 * the clock tower, the gingerbread manors (8, 9.5 m). The landmark is the Giant Christmas Tree
 * (~58 m): four cast-iron stand legs hold the trunk, three canopy tiers and the star; it opens
 * at landmarkOpenSeconds like every other landmark and topples when the legs go.
 * A snow-capped stone wall closes the square; a snowy fir forest stands beyond it.
 * Everything is seeded, so all players generate the same map.
 */
const HALF = 96;
const PLAZA_R = 30;
const RING: [number, number] = [30, 35]; // cobbled ring lane around the plaza
const LANE_W = 6; // axis lanes
const Q = Math.PI / 2;

/**
 * Blue hour: the sun has just set. A cool key light high enough for readable shadows, a bright
 * blue-white sky fill (snow bounces a lot of it back) and a warm afterglow along the horizon;
 * windows, lamps and bulbs supply the warmth. Readability first: machines and gifts stand out
 * against the soft blue snow.
 */
const BLUE_HOUR: Palette = {
  sunDirection: new THREE.Vector3(-0.42, 0.5, -0.76).normalize(),
  sunColor: new THREE.Color(0xc9d6ff),
  sunIntensity: 2.3,
  sky: { top: new THREE.Color(0x13224c), mid: new THREE.Color(0x40609e), horizon: new THREE.Color(0xf0a684), ground: new THREE.Color(0x283046), sun: new THREE.Color(0xdfe8ff) },
  clouds: -0.1,
  fog: new THREE.Color(0x6a7aa6),
  fogNear: 80,
  fogFar: 430,
  hemiSky: new THREE.Color(0xa8bcf0),
  hemiGround: new THREE.Color(0x8a90b0),
  hemiIntensity: 2.1,
  envIntensity: 1.15,
  cloudTint: new THREE.Color(0.55, 0.58, 0.75),
};

/** Four arena spawns at the lane ends, facing the tree. */
const SPAWNS: SpawnPoint[] = [
  { x: 0, z: HALF - 8, heading: 0 },
  { x: 0, z: -HALF + 8, heading: Math.PI },
  { x: -HALF + 8, z: 0, heading: -Q },
  { x: HALF - 8, z: 0, heading: Q },
];

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** Hand-planned districts. */
const MARKET: Rect = { x0: -76, x1: -36, z0: -76, z1: -36 }; // cobbled market square
const MARKET_C = { x: -56, z: -56 };
const POND = { x: 54, z: 52, r: 15 };
const VILLAGE_C = { x: -56, z: 56 }; // clock-tower square
const WORKSHOP_AT = { x: 64, z: -72 };

/** yaw that turns a model's front (−Z) toward (tx, tz) from (x, z). */
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(-(tx - x), -(tz - z));

type Kit = [ObjectTypeId, number, number, number][]; // type, count, min radius, max radius
/** Fill kits per quadrant (counts are tries; collisions drop a few). Hand-placed set pieces come first. */
const ZONES: { sx: number; sz: number; kit: Kit; food: ObjectTypeId[][] }[] = [
  {
    // NW market.
    sx: -1,
    sz: -1,
    kit: [
      ['COTTAGE', 2, 50, 92], ['BAKERY', 1, 45, 90], ['GIANT_NUTCRACKER', 1, 42, 85], ['DECORATED_FIR', 1, 38, 88], ['GIANT_GIFT', 1, 40, 88],
      ['CAROUSEL_HORSE', 3, 38, 88], ['GINGERBREAD_HOUSE', 3, 38, 88], ['NUTCRACKER_GUARD', 2, 38, 88], ['TOY_TRAIN', 3, 38, 90],
      ['WICKER_REINDEER', 1, 38, 88], ['PRESENT_STACK', 5, 38, 90], ['WREATH_STAND', 4, 38, 90], ['SNOWMAN', 3, 38, 90], ['SLED', 3, 38, 90],
    ],
    food: [['PEPPERMINT', 'STAR_COOKIE', 'JINGLE_BELL'], ['CANDY_CANE', 'GINGERBREAD_MAN', 'ORNAMENT'], ['GIFT_BOX', 'NUTCRACKER', 'STOCKING']],
  },
  {
    // NE workshop.
    sx: 1,
    sz: -1,
    kit: [
      ['COTTAGE', 3, 45, 92], ['GIANT_SNOWMAN', 1, 42, 88], ['GIANT_GIFT', 1, 38, 88], ['DECORATED_FIR', 1, 38, 88],
      ['BIG_SNOWMAN', 2, 38, 88], ['GINGERBREAD_HOUSE', 2, 38, 88], ['NUTCRACKER_GUARD', 3, 38, 88], ['TOY_TRAIN', 2, 38, 90],
      ['PRESENT_STACK', 8, 38, 90], ['SLED', 4, 38, 90], ['SNOWMAN', 3, 38, 90], ['NORTH_POLE_MAILBOX', 2, 38, 85],
    ],
    food: [['JINGLE_BELL', 'PEPPERMINT', 'STAR_COOKIE'], ['ORNAMENT', 'MITTEN', 'CANDY_CANE'], ['GIFT_BOX', 'GIFT_BOX', 'NUTCRACKER']],
  },
  {
    // SE frozen pond.
    sx: 1,
    sz: 1,
    kit: [
      ['GIANT_SNOWMAN', 2, 45, 90], ['COTTAGE', 1, 50, 92], ['GIANT_NUTCRACKER', 1, 42, 85], ['DECORATED_FIR', 1, 38, 88],
      ['ICE_SCULPTURE', 4, 40, 90], ['BIG_SNOWMAN', 4, 38, 90], ['CAROUSEL_HORSE', 3, 38, 88], ['GINGERBREAD_HOUSE', 2, 38, 88], ['WICKER_REINDEER', 2, 38, 90],
      ['SNOWMAN', 7, 38, 90], ['SLED', 6, 38, 90], ['WREATH_STAND', 3, 38, 90], ['PRESENT_STACK', 3, 38, 90],
    ],
    food: [['PEPPERMINT', 'JINGLE_BELL', 'STAR_COOKIE'], ['MITTEN', 'SNOW_GLOBE', 'CANDY_CANE'], ['SNOWBALL', 'HAND_LANTERN', 'STOCKING']],
  },
  {
    // SW village.
    sx: -1,
    sz: 1,
    kit: [
      ['GIANT_SNOWMAN', 1, 45, 90], ['GIANT_NUTCRACKER', 1, 42, 85], ['DECORATED_FIR', 1, 38, 88],
      ['BIG_SNOWMAN', 3, 38, 88], ['GINGERBREAD_HOUSE', 3, 38, 88], ['ICE_SCULPTURE', 2, 38, 88], ['CAROUSEL_HORSE', 2, 38, 88], ['WICKER_REINDEER', 1, 38, 90],
      ['SNOWMAN', 5, 38, 90], ['SLED', 4, 38, 90], ['WREATH_STAND', 4, 38, 90], ['PRESENT_STACK', 4, 38, 90], ['NORTH_POLE_MAILBOX', 2, 38, 85],
    ],
    food: [['STAR_COOKIE', 'PEPPERMINT', 'JINGLE_BELL'], ['GINGERBREAD_MAN', 'SNOW_GLOBE', 'ORNAMENT'], ['HAND_LANTERN', 'GIFT_BOX', 'SNOWBALL']],
  },
];

/** In the plaza, on a lane or a spawn clearing (with `pad` metres to spare). */
function onLane(x: number, z: number, pad: number): boolean {
  const r = Math.hypot(x, z);
  if (r < RING[1] + pad) return true;
  if (Math.abs(x) < LANE_W / 2 + pad || Math.abs(z) < LANE_W / 2 + pad) return true;
  return SPAWNS.some((s) => Math.hypot(s.x - x, s.z - z) < 9 + pad);
}

/**
 * The Giant Christmas Tree. Four stand legs on the diagonals carry the trunk (bowl + trunk);
 * the canopy tiers and the star stack on the trunk. Pull every leg and the trunk fails; each
 * tier above topples away from the last leg pulled.
 */
function giantTree(): Placement[] {
  const out: Placement[] = [];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    out.push({ type: 'TREE_LEG', x: dx * 5.6, z: dz * 5.6, yaw: Math.atan2(-dx, -dz), tag: `tl${i}` });
  }
  out.push({ type: 'TREE_TRUNK', x: 0, z: 0, tag: 'tt', supports: ['tl0', 'tl1', 'tl2', 'tl3'] });
  out.push({ type: 'TREE_TIER_LOW', x: 0, z: 0, y: 10, tag: 't0', supports: ['tt'] });
  out.push({ type: 'TREE_TIER_MID', x: 0, z: 0, y: 25.5, tag: 't1', supports: ['t0'], yaw: 0.4 });
  out.push({ type: 'TREE_TIER_TOP', x: 0, z: 0, y: 39.5, tag: 't2', supports: ['t1'], yaw: 0.9 });
  out.push({ type: 'TREE_STAR', x: 0, z: 0, y: 53.6, supports: ['t2'] });
  return out;
}

function build(): CityDef {
  const rand = createSeededRandom(1225);
  const placements: Placement[] = [...giantTree()];
  const clusters: Cluster[] = [];
  const trees: { x: number; z: number; y: number }[] = [];
  const taken: { x: number; z: number; r: number }[] = [{ x: 0, z: 0, r: 10 }];
  const lanterns: { x: number; y: number; z: number }[] = [];
  const pondRect: Rect = { x0: POND.x - POND.r - 1, x1: POND.x + POND.r + 1, z0: POND.z - POND.r - 1, z1: POND.z + POND.r + 1 };
  const reserved: Rect[] = [MARKET, pondRect];
  const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
  const radius = (type: ObjectTypeId) => {
    const [w, , d] = OBJECT_TYPES[type].size;
    return Math.max(w, d) / 2;
  };
  const inRect = (x: number, z: number, r: number, q: Rect) => x + r > q.x0 && x - r < q.x1 && z + r > q.z0 && z - r < q.z1;
  const inPond = (x: number, z: number, r: number) => Math.hypot(x - POND.x, z - POND.z) < POND.r + r + 1.5;
  const free = (x: number, z: number, r: number, pad: number) => taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r + pad);
  const place = (type: ObjectTypeId, x: number, z: number, yaw: number) => {
    placements.push({ type, x, z, yaw });
    taken.push({ x, z, r: radius(type) });
    if (type === 'VICTORIAN_LAMP') lanterns.push({ x, y: 0, z });
  };
  /** Free-standing placement: off lanes and plaza, inside the wall, off the ice, clear of others. */
  const fits = (type: ObjectTypeId, x: number, z: number, pad: number, allowReserved = false) => {
    const r = radius(type);
    if (Math.abs(x) + r > HALF - 2 || Math.abs(z) + r > HALF - 2) return false;
    if (onLane(x, z, r * 0.9)) return false;
    if (inPond(x, z, r)) return false;
    if (!allowReserved && reserved.some((q) => inRect(x, z, r + 0.5, q))) return false;
    return free(x, z, r, pad);
  };
  const tryPlace = (type: ObjectTypeId, x: number, z: number, yaw: number, pad = 0.6, allowReserved = false) => {
    if (!fits(type, x, z, pad, allowReserved)) return false;
    place(type, x, z, yaw);
    return true;
  };

  // ── Plaza: gifts under the tree, decorated firs and lamps round the rim ──
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.2;
    const x = Math.cos(a) * 13.5;
    const z = Math.sin(a) * 13.5;
    place('GIANT_GIFT', x, z, a * 1.7);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.45;
    const r = 18 + (i % 3) * 2.2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (free(x, z, radius('PRESENT_STACK'), 0.8)) place('PRESENT_STACK', x, z, rand() * 6);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    place('DECORATED_FIR', Math.cos(a) * 26.5, Math.sin(a) * 26.5, rand() * 6);
    const b = a + Math.PI / 8;
    place('VICTORIAN_LAMP', Math.cos(b) * 28.6, Math.sin(b) * 28.6, b);
  }
  clusters.push({ type: 'ORNAMENT', x: 0, z: 0, radius: 24, count: 26 }, { type: 'JINGLE_BELL', x: 0, z: 0, radius: 26, count: 30 });

  // ── Lanes: lamps alternating sides, candy-cane posts at the junctions, food along ──
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    let k = 0;
    for (let d = 42; d < HALF - 10; d += 11, k++) {
      const side = k % 2 ? 1 : -1;
      const off = LANE_W / 2 + 0.9;
      const x = ax * d + (az ? side * off : 0);
      const z = az * d + (ax ? side * off : 0);
      if (free(x, z, 0.4, 0.3)) place('VICTORIAN_LAMP', x, z, 0);
      const t: ObjectTypeId = k % 3 === 0 ? 'PEPPERMINT' : k % 3 === 1 ? 'CANDY_CANE' : 'GIFT_BOX';
      clusters.push({ type: t, x: ax * (d + 5) + (az ? -side * 6 : 0), z: az * (d + 5) + (ax ? -side * 6 : 0), radius: 3, count: OBJECT_TYPES[t].objectClass === 0 ? 12 : OBJECT_TYPES[t].objectClass === 1 ? 7 : 4 });
    }
    for (const side of [-1, 1]) {
      const x = ax * 38 + (az ? side * (LANE_W / 2 + 1.2) : 0);
      const z = az * 38 + (ax ? side * (LANE_W / 2 + 1.2) : 0);
      if (free(x, z, 0.5, 0.2)) place('CANDY_CANE_POLE', x, z, face(x, z, 0, 0) + Q);
    }
  }

  // ── NW: the Christmas market round the carousel ──
  place('CAROUSEL', MARKET_C.x, MARKET_C.z, 0);
  // Two rings of stalls facing each other across a market lane (counters on both sides).
  for (let side = 0; side < 4; side++) {
    for (const t of [-7, 0, 7]) {
      const [x, z] = side === 0 ? [MARKET_C.x + t, MARKET_C.z - 11] : side === 1 ? [MARKET_C.x + 11, MARKET_C.z + t] : side === 2 ? [MARKET_C.x + t, MARKET_C.z + 11] : [MARKET_C.x - 11, MARKET_C.z + t];
      place('MARKET_STALL', x, z, face(x, z, 2 * x - MARKET_C.x, 2 * z - MARKET_C.z));
    }
    for (const t of [-10, 0, 10]) {
      const [x, z] = side === 0 ? [MARKET_C.x + t, MARKET_C.z - 17.5] : side === 1 ? [MARKET_C.x + 17.5, MARKET_C.z + t] : side === 2 ? [MARKET_C.x + t, MARKET_C.z + 17.5] : [MARKET_C.x - 17.5, MARKET_C.z + t];
      place('MARKET_STALL', x, z, face(x, z, MARKET_C.x, MARKET_C.z));
    }
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    place('VICTORIAN_LAMP', MARKET_C.x + sx * 14, MARKET_C.z + sz * 14, 0);
    place('DECORATED_FIR', MARKET_C.x + sx * 19, MARKET_C.z + sz * 19, rand() * 6);
  }
  for (const [sx, sz] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) place('VICTORIAN_LAMP', MARKET_C.x + sx * 14.2, MARKET_C.z + sz * 14.2, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5;
    const x = MARKET_C.x + Math.cos(a) * 6.2;
    const z = MARKET_C.z + Math.sin(a) * 6.2;
    place(i % 2 ? 'NUTCRACKER_GUARD' : 'PRESENT_STACK', x, z, face(x, z, MARKET_C.x, MARKET_C.z) + Math.PI);
  }
  clusters.push(
    { type: 'GINGERBREAD_MAN', x: MARKET_C.x, z: MARKET_C.z, radius: 16, count: 22 },
    { type: 'STAR_COOKIE', x: MARKET_C.x, z: MARKET_C.z, radius: 16, count: 30 },
    { type: 'NUTCRACKER', x: MARKET_C.x, z: MARKET_C.z, radius: 15, count: 8 },
    { type: 'STOCKING', x: MARKET_C.x, z: MARKET_C.z, radius: 15, count: 6 },
  );
  place('GINGERBREAD_MANOR', -80, -18, face(-80, -18, -80, 0));

  // ── NE: Santa's workshop, the sleigh and its reindeer team ──
  place('WORKSHOP', WORKSHOP_AT.x, WORKSHOP_AT.z, face(WORKSHOP_AT.x, WORKSHOP_AT.z, 30, -30));
  for (const s of [-1, 1]) {
    const x = WORKSHOP_AT.x - 15 + s * 6.5;
    const z = WORKSHOP_AT.z + 13 - s * 6.5;
    place('GIANT_NUTCRACKER', x, z, face(x, z, 30, -30));
  }
  const sleigh = { x: 52, z: -42 };
  place('SANTA_SLEIGH', sleigh.x, sleigh.z, Q); // facing west, toward the plaza
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) place('WICKER_REINDEER', sleigh.x - 5.2 - i * 2.4, sleigh.z + s * 0.75, Q);
  for (const [x, z] of [[48, -64], [78, -52]] as const) if (free(x, z, 1.6, 0.5)) place('GIANT_GIFT', x, z, rand() * 6);
  clusters.push({ type: 'GIFT_BOX', x: 52, z: -58, radius: 10, count: 14 }, { type: 'ORNAMENT', x: 52, z: -58, radius: 12, count: 20 });

  // ── SE: the frozen pond ──
  place('RINK_KIOSK', POND.x - POND.r - 3.2, POND.z - 7, face(POND.x - POND.r - 3.2, POND.z - 7, POND.x, POND.z));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.9;
    const x = POND.x + Math.cos(a) * (POND.r + 4.5);
    const z = POND.z + Math.sin(a) * (POND.r + 4.5);
    tryPlace(i % 2 ? 'ICE_SCULPTURE' : 'VICTORIAN_LAMP', x, z, face(x, z, POND.x, POND.z), 0.5);
  }
  clusters.push({ type: 'MITTEN', x: POND.x, z: POND.z, radius: POND.r - 2, count: 14 }, { type: 'SNOW_GLOBE', x: POND.x, z: POND.z, radius: POND.r - 3, count: 8 });
  place('GINGERBREAD_MANOR', 22, 80, face(22, 80, 22, 0));
  place('GINGERBREAD_MANOR', 82, -20, face(82, -20, 0, -20));
  // Candy-cane forest along the east wall.
  for (let i = 0, tries = 0; i < 24 && tries < 600; tries++) {
    const big = i < 6;
    const type: ObjectTypeId = big ? 'GIANT_CANDY_CANE' : 'CANDY_CANE_POLE';
    const x = HALF - 4 - rand() * (big ? 12 : 16);
    const z = 8 + rand() * (HALF - 12);
    if (tryPlace(type, x, z, rand() * Math.PI * 2, big ? 1.2 : 0.4)) i++;
  }
  clusters.push({ type: 'CANDY_CANE', x: 84, z: 50, radius: 10, count: 26 }, { type: 'PEPPERMINT', x: 84, z: 50, radius: 10, count: 40 });

  // ── SW: the village round the clock tower ──
  place('CLOCK_TOWER', VILLAGE_C.x, VILLAGE_C.z, face(VILLAGE_C.x, VILLAGE_C.z, 0, 0));
  const houses: [ObjectTypeId, number, number][] = [
    ['COTTAGE', -40, 42], ['BAKERY', -56, 38], ['COTTAGE', -72, 42], ['COTTAGE', -76, 58], ['BAKERY', -74, 76],
    ['COTTAGE', -56, 78], ['COTTAGE', -38, 76], ['BAKERY', -36, 60],
  ];
  for (const [type, x, z] of houses) {
    // Houses face the square; nudge outward if the plan collides.
    const yaw = face(x, z, VILLAGE_C.x, VILLAGE_C.z);
    if (!tryPlace(type, x, z, yaw, 0.8)) tryPlace(type, x + Math.sign(x - VILLAGE_C.x) * 3, z + Math.sign(z - VILLAGE_C.z) * 3, yaw, 0.8);
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    tryPlace('VICTORIAN_LAMP', VILLAGE_C.x + sx * 7.5, VILLAGE_C.z + sz * 7.5, 0, 0.2);
    tryPlace('DECORATED_FIR', VILLAGE_C.x + sx * 10.5, VILLAGE_C.z + sz * 3, rand() * 6, 0.3);
  }
  clusters.push({ type: 'HAND_LANTERN', x: VILLAGE_C.x, z: VILLAGE_C.z, radius: 12, count: 8 }, { type: 'SNOW_GLOBE', x: VILLAGE_C.x, z: VILLAGE_C.z, radius: 14, count: 10 });

  // ── Zone kits: biggest first, then pines and the zone's food ──
  for (const zone of ZONES) {
    const kit = [...zone.kit].sort((a, b) => OBJECT_TYPES[b[0]].objectClass - OBJECT_TYPES[a[0]].objectClass);
    for (const [type, count, r0, r1] of kit) {
      const big = OBJECT_TYPES[type].objectClass >= 6;
      for (let i = 0, tries = 0; i < count && tries < count * 80; tries++) {
        const x = zone.sx * (4 + rand() * (HALF - 6));
        const z = zone.sz * (4 + rand() * (HALF - 6));
        const d = Math.hypot(x, z);
        if (d < r0 || d > r1) continue;
        if (!fits(type, x, z, big ? 2.5 : 0.8)) continue;
        place(type, x, z, OBJECT_TYPES[type].objectClass >= 7 ? face(x, z, 0, 0) : rand() * Math.PI * 2);
        i++;
      }
    }
    // Snowy firs among the props (edible class 5 trees, not dressing).
    for (let i = 0, tries = 0; i < 14 && tries < 400; tries++) {
      const x = zone.sx * (10 + rand() * (HALF - 14));
      const z = zone.sz * (10 + rand() * (HALF - 14));
      if (Math.hypot(x, z) < 38) continue;
      if (tryPlace('FIR_TREE', x, z, rand() * Math.PI * 2, 1.0)) i++;
    }
    for (let i = 0; i < 12; i++) {
      const tier = i < 5 ? 0 : i < 9 ? 1 : 2;
      const x = zone.sx * (40 + rand() * 48) * (rand() < 0.5 ? 1 : 0.6);
      const z = zone.sz * (40 + rand() * 48) * (rand() < 0.5 ? 1 : 0.6);
      if (Math.hypot(x, z) < PLAZA_R + 6) continue;
      clusters.push({ type: pick(zone.food[tier]), x, z, radius: 4 + rand() * 2, count: tier === 0 ? 18 : tier === 1 ? 9 : 5 });
    }
  }

  // ── Snowy fir forest beyond the wall (dressing). The key light comes from the north-west, so
  // trees on those sides would throw long shadows over the play area: thinner there.
  const frand = createSeededRandom(1225 ^ 0x5a1);
  for (let i = 0; i < 520 && trees.length < 150; i++) {
    const side = Math.floor(frand() * 4);
    const along = (frand() * 2 - 1) * (HALF + 30);
    const out = HALF + 5 + frand() * 30;
    const x = side === 0 ? along : side === 1 ? along : side === 2 ? -out : out;
    const z = side === 0 ? -out : side === 1 ? out : along;
    if ((side === 0 || side === 2) && frand() < 0.45) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.2)) continue;
    trees.push({ x, z, y: 0 });
  }

  // ── Static: the village wall ──
  const staticBlocks: StaticBlock[] = [
    { name: 'Wall_Village_N', x: 0, z: -HALF - 0.8, w: HALF * 2 + 4, d: 0.9, h: 1.4, material: 'concrete' },
    { name: 'Wall_Village_S', x: 0, z: HALF + 0.8, w: HALF * 2 + 4, d: 0.9, h: 1.4, material: 'concrete' },
    { name: 'Wall_Village_W', x: -HALF - 0.8, z: 0, w: 0.9, d: HALF * 2 + 4, h: 1.4, material: 'concrete' },
    { name: 'Wall_Village_E', x: HALF + 0.8, z: 0, w: 0.9, d: HALF * 2 + 4, h: 1.4, material: 'concrete' },
  ];

  // ── FX hints: lamp pools + fairy strings between lamps, low cold haze over the pond and lanes ──
  const mistZones: { x: number; z: number; r: number }[] = [{ x: POND.x, z: POND.z, r: POND.r + 4 }];
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (let d = 44; d < HALF - 6; d += 16) mistZones.push({ x: ax * d, z: az * d, r: 8 });

  return {
    id: CHRISTMAS_CITY,
    name: 'Christmas Village',
    nameZh: '圣诞小镇',
    tagline: "Eat the village — then topple the Giant Tree",
    taglineZh: '吃遍小镇，推倒圣诞巨树',
    level: 0,
    palette: BLUE_HOUR,
    bounds: { minX: -HALF, maxX: HALF, minZ: -HALF, maxZ: HALF },
    staticBlocks,
    placements,
    clusters,
    groundHeight: () => 0,
    spawn: SPAWNS[0],
    spawns: SPAWNS,
    // Same total reward as the arena's generic starter ring (52.76 kg), as sweets and trinkets.
    starterRing: [
      ['PEPPERMINT', 5, 30],
      ['STAR_COOKIE', 6, 20],
      ['CANDY_CANE', 6, 10],
      ['ORNAMENT', 6, 4],
      ['GINGERBREAD_MAN', 7, 8],
      ['SNOW_GLOBE', 8, 8],
      ['GIFT_BOX', 9, 5],
      ['NUTCRACKER', 10, 4],
      ['SNOWBALL', 10, 4],
    ],
    fxHints: { lanterns, graveyard: null, mistZones, roosts: [] },
    build: (lib) => buildGround(lib),
    dressing: { trees, crown: 1, seed: 1225, pine: true },
    climaxName: 'the Giant Christmas Tree',
    climaxNameZh: '圣诞巨树',
  };
}

/** Snow, cobbled lanes and plaza, the frozen pond, snow banks, the snow-capped village wall. */
function buildGround(lib: MaterialLibrary): CityBuild {
  const batch = new Batch();
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const flat = (g: THREE.BufferGeometry) => g.rotateX(-Q);
  const rand = createSeededRandom(1225 ^ 0xb0b);
  batch.add('snowGround', box(900, 0.02, 900), 0, -0.012, 0);
  // Cobbles: plaza disc + ring, axis lanes, market square, village square, workshop yard, spawn clearings.
  batch.add('cobble', flat(new THREE.CircleGeometry(RING[1], 96)), 0, 0.006, 0);
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const len = HALF + 4 - RING[0];
    const mid = RING[0] + len / 2;
    batch.add('cobble', ax ? box(len, 0.01, LANE_W) : box(LANE_W, 0.01, len), ax * mid, 0.004, az * mid);
  }
  batch.add('cobble', box(MARKET.x1 - MARKET.x0, 0.01, MARKET.z1 - MARKET.z0), (MARKET.x0 + MARKET.x1) / 2, 0.005, (MARKET.z0 + MARKET.z1) / 2);
  batch.add('cobble', flat(new THREE.CircleGeometry(12, 40)), VILLAGE_C.x, 0.0055, VILLAGE_C.z);
  batch.add('cobble', box(5, 0.01, 50), -50, 0.0045, VILLAGE_C.z, 0); // village high street
  batch.add('cobble', box(50, 0.01, 5), VILLAGE_C.x, 0.0045, 50);
  batch.add('cobble', box(28, 0.01, 22), 46, 0.005, -48, Math.PI / 4);
  for (const s of SPAWNS) batch.add('cobble', flat(new THREE.CircleGeometry(7, 28)), s.x, 0.0058, s.z);
  // Plaza kerb.
  batch.add('stone', new THREE.TorusGeometry(RING[1], 0.22, 4, 96).rotateX(Q).scale(1, 0.4, 1), 0, 0.04, 0);
  // Frozen pond: ice disc in a low snow bank with reeds of frost.
  batch.add('rinkIce', flat(new THREE.CircleGeometry(POND.r, 64)), POND.x, 0.012, POND.z);
  batch.add('snowGround', new THREE.TorusGeometry(POND.r + 0.5, 0.9, 6, 64).rotateX(Q).scale(1, 0.3, 1), POND.x, 0.0, POND.z);
  // Snow banks: soft low ridges along both edges of every lane (ploughed snow), broken at junctions.
  const bank = (len: number) => {
    const g = new THREE.CylinderGeometry(0.55, 0.55, len, 10, 6, false, 0, Math.PI).rotateZ(Q).rotateY(Q);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      const k = 0.75 + 0.25 * Math.sin(z * 0.7 + len) * Math.sin(z * 0.23);
      p.setY(i, p.getY(i) * 0.32 * k);
      p.setX(i, p.getX(i) * (1.2 + 0.3 * k));
    }
    g.computeVertexNormals();
    return g;
  };
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    for (let d = RING[1] + 4; d < HALF - 4; d += 14) {
      const len = 9 + rand() * 3;
      for (const side of [-1, 1]) {
        const off = LANE_W / 2 + 0.9;
        const x = ax * (d + len / 2) + (az ? side * off : 0);
        const z = az * (d + len / 2) + (ax ? side * off : 0);
        batch.add('snowGround', bank(len), x, 0, z, ax ? Q : 0);
      }
    }
  }
  // Village wall: fieldstone with a rounded snow cap, piers with lanterns every 16 m.
  const L = HALF * 2 + 4;
  for (const [nx, nz] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
    const off = HALF + 0.8;
    const cx = nx * off;
    const cz = nz * off;
    const alongX = nz !== 0;
    batch.add('stone', alongX ? box(L, 1.2, 0.9) : box(0.9, 1.2, L), cx, 0.6, cz);
    const cap = new THREE.CylinderGeometry(0.55, 0.55, L, 10, 1, false, 0, Math.PI).rotateZ(Q).scale(1, 0.45, 1);
    batch.add('snowGround', alongX ? cap : cap.rotateY(Q), cx, 1.2, cz);
    for (let a = -L / 2 + 2; a < L / 2; a += 16) {
      const x = alongX ? a : cx;
      const z = alongX ? cz : a;
      batch.add('stone', box(1.2, 2.2, 1.2), x, 1.1, z);
      batch.add('snowGround', new THREE.SphereGeometry(0.72, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), x, 2.2, z);
      batch.add('lampGlow', new THREE.SphereGeometry(0.16, 10, 6), x, 2.6, z);
    }
  }
  const cast = new Set<'stone'>(['stone']);
  return { meshes: batch.build(lib, cast), occluders: [] };
}

export const CHRISTMAS = build();
