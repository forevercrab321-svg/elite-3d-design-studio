import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { skipAO } from '../art/layers';
import { SIZE_CLASSES } from '../config/classes';
import { GIFT_KINDS, GOLDEN, SLEIGH as S } from '../config/christmas';
import { roundSecondsFor } from '../config/arena';
import { circleVsObb, type Contact } from '../core/collision';
import { createSeededRandom } from '../core/rng';
import { SleighModel } from '../entities/SleighModel';
import { L } from '../i18n';
import type { WorldObject } from '../world/World';
import type { Actor, ArenaGame } from './ArenaGame';

/**
 * SANTA'S GIFT AIRDROP — the Christmas map's event (config/christmas.ts).
 *
 * Timeline: pass n starts at t0(n) (firstPassAt, then + a seeded 35–45 s). The sleigh flies a
 * straight line across the map (seeded from the round seed and n, so every page computes the
 * same schedule); along it it releases 4–6 gifts, and on every third pass a Golden Gift too.
 *
 * Authority (like the Halloween hunt): the HOST stamps each pass (`xp`) and decides, at each
 * release, where the gift lands — open ground only, inside the bounds, never on a building or a
 * big prop and never next to a machine that could eat it at once — and later who ate it. Every
 * row goes out in the match message (`xg`, ArenaSession), re-sent with the 1 s beacon, so a page
 * that joins late builds the gifts already on the ground and a lost message heals. Each page only
 * renders what the host said; the owner of the machine that ate a gift adds the mass.
 *
 * Wire rows: xp = [n, t0, ax, az, bx, bz]; xg = [[id, kind, x, z, tRelease, eaterSlot (−1 none,
 * −2 faded out), tEaten, gain kg]].
 */
export type PassWire = [number, number, number, number, number, number];
export type GiftWire = [number, number, number, number, number, number, number, number];

interface Plan {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  drops: { f: number; kind: number }[];
}

interface Pass {
  n: number;
  t0: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

export interface Gift {
  id: number;
  kind: number;
  x: number;
  z: number;
  /** Release (match s) and where the sleigh was then (null: landed before this page knew it). */
  tr: number;
  from: THREE.Vector3 | null;
  fall: number;
  /** Eater id once eaten, or '' when it faded out unclaimed. */
  eatBy: string | null;
  eatAt: number;
  gain: number;
  /** Presentation. */
  yaw: number;
  spin: number;
  landed: boolean;
  fly: number;
  gone: boolean;
  slot: number;
  marker: Marker | null;
  beacon: Beacon | null;
}

interface Marker {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface Beacon {
  root: THREE.Group;
  beam: THREE.Mesh;
  glow: THREE.Sprite;
  paper: THREE.Mesh;
  ribbon: THREE.Mesh;
}

interface Confetto {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ax: number;
  ay: number;
  az: number;
  rot: number;
  w: number;
  size: number;
  life: number;
  max: number;
}

/** Wrapping-paper / ribbon pairs (instance colours). */
const WRAPS: [number, number][] = [
  [0xb3121c, 0xe7c25a],
  [0x1f6b3a, 0xf3efe6],
  [0x1f4fa8, 0xe7c25a],
  [0xf0e6d2, 0xb3121c],
  [0x6b2a6b, 0xe7c25a],
  [0xc9ccd2, 0x1f6b3a],
  [0x0f4d48, 0xd8282f],
];
const CONFETTI_COLORS = [0xd8282f, 0x2fa44f, 0xffd23b, 0xf4f2ec, 0x2f6fd8, 0xff7eb6];
const CAP_PER_KIND = 16;
const CONFETTI = 220;
const GREY = new THREE.Color(0x8a8f96);

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Wrapping paper: a light grey base with white stars and dots, tinted by the instance colour. */
const paperTexture = () =>
  canvasTexture(128, (g) => {
    g.fillStyle = '#d6d6d6';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const x = i * 32 + (j % 2) * 16 + 8;
        const y = j * 32 + 8;
        if ((i + j) % 2) {
          g.beginPath();
          g.arc(x, y, 3.2, 0, Math.PI * 2);
          g.fill();
        } else {
          g.beginPath();
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
            const r = k % 2 ? 2.6 : 6.4;
            g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
          }
          g.fill();
        }
      }
  });

/** Landing marker: a soft dark disc (the box's shadow) inside a crisp ring. */
const markerTexture = () =>
  canvasTexture(128, (g) => {
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 50);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)');
    grd.addColorStop(0.7, 'rgba(0,0,0,0.25)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    // A dark outline under a white core: the material colour tints the core (red / gold) and the
    // outline keeps it readable on snow and on asphalt alike.
    for (const [w, style] of [
      [11, 'rgba(0,0,0,0.55)'],
      [6, 'rgba(255,255,255,1)'],
    ] as const) {
      g.strokeStyle = style;
      g.lineWidth = w;
      g.beginPath();
      g.arc(64, 64, 56, 0, Math.PI * 2);
      g.stroke();
    }
    g.setLineDash([9, 8]);
    for (const [w, style] of [
      [7, 'rgba(0,0,0,0.45)'],
      [3.5, 'rgba(255,255,255,1)'],
    ] as const) {
      g.strokeStyle = style;
      g.lineWidth = w;
      g.beginPath();
      g.arc(64, 64, 41, 0, Math.PI * 2);
      g.stroke();
    }
  });

const glowTexture = () =>
  canvasTexture(64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,240,190,1)');
    grd.addColorStop(0.35, 'rgba(255,200,80,0.55)');
    grd.addColorStop(1, 'rgba(255,170,40,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  });

/** Ribbon bands over the box (both ways) and a bow of two loops, a knot and two tails, at real size. */
function ribbonGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const band = Math.min(w, d) * 0.16;
  const t = 0.008;
  const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(w + t * 2, h + t * 2, band), new THREE.BoxGeometry(band, h + t * 2, d + t * 2)];
  const s = Math.min(w, d);
  for (const side of [-1, 1]) {
    const loop = new THREE.TorusGeometry(s * 0.14, s * 0.045, 8, 16);
    loop.scale(1, 0.75, 0.55);
    loop.rotateZ(side * 0.5);
    loop.translate(side * s * 0.13, h / 2 + s * 0.09, 0);
    parts.push(loop);
    const tail = new THREE.BoxGeometry(s * 0.07, t * 1.5, s * 0.26);
    tail.rotateY(side * 0.5);
    tail.translate(side * s * 0.07, h / 2 + t * 2, side * s * 0.1);
    parts.push(tail);
  }
  parts.push(new THREE.SphereGeometry(s * 0.06, 10, 8).translate(0, h / 2 + s * 0.04, 0));
  const clean = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    g.deleteAttribute('uv');
    return g;
  });
  return mergeGeometries(clean)!;
}

/** Numeric key of an 8 m height cell (no string allocations in the per-pass line scans). */
const cell = (i: number, j: number) => (i + 2048) * 4096 + (j + 2048);

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export class Sleigh {
  /** Passes this page knows (the current one is the last). */
  pass: Pass | null = null;
  readonly gifts = new Map<number, Gift>();
  /** Host: set when the wire changed (ArenaSession sends the match message at once). */
  dirty = false;
  readonly root = new THREE.Group();
  readonly model = new SleighModel();
  private readonly paper: THREE.InstancedMesh[] = [];
  private readonly ribbon: THREE.InstancedMesh[] = [];
  private readonly markers: Marker[] = [];
  private readonly beacons: Beacon[] = [];
  private readonly confetti: Confetto[] = [];
  private readonly confettiMesh: THREE.InstancedMesh;
  private nConfetto = 0;
  private readonly contact: Contact = { nx: 0, nz: 0, depth: 0 };
  private readonly nearBuf: WorldObject[] = [];
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s3 = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private announced = -1;
  private nearRung = -1;
  private trailAt = 0;
  private readonly roundEnd: number;
  /** Tallest thing per 8 m cell of the map as built (same on every page): the sleigh flies over it. */
  private readonly heights = new Map<number, number>();
  private readonly profileOf = new Map<number, Float32Array>();

  constructor(private readonly g: ArenaGame) {
    this.root.name = 'FX_SleighAirdrop';
    this.roundEnd = roundSecondsFor(g.city.id);
    const put = (x: number, z: number, hx: number, hz: number, top: number) => {
      for (let i = Math.floor((x - hx) / 8); i <= Math.floor((x + hx) / 8); i++)
        for (let j = Math.floor((z - hz) / 8); j <= Math.floor((z + hz) / 8); j++) {
          const k = cell(i, j);
          if (top > (this.heights.get(k) ?? 0)) this.heights.set(k, top);
        }
    };
    for (const o of g.world.objects) put(o.x, o.z, o.radius, o.radius, o.y + o.def.size[1]);
    for (const b of g.city.staticBlocks) put(b.x, b.z, b.w / 2, b.d / 2, (b.y ?? 0) + b.h);
    this.model.setVisible(false);
    this.root.add(this.model.root);
    const tex = paperTexture();
    const paperMat = new THREE.MeshStandardMaterial({ name: 'MAT_Gift_Paper', color: 0xffffff, roughness: 0.62, metalness: 0.02, map: tex });
    const ribbonMat = new THREE.MeshStandardMaterial({ name: 'MAT_Gift_Ribbon', color: 0xffffff, roughness: 0.28, metalness: 0.25 });
    for (let k = 0; k < GOLDEN; k++) {
      const [w, h, d] = GIFT_KINDS[k].size;
      const p = new THREE.InstancedMesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.06), paperMat, CAP_PER_KIND);
      const r = new THREE.InstancedMesh(ribbonGeometry(w, h, d), ribbonMat, CAP_PER_KIND);
      p.name = `Gift_Paper_${k}`;
      r.name = `Gift_Ribbon_${k}`;
      for (const im of [p, r]) {
        im.count = 0;
        im.castShadow = true;
        im.frustumCulled = false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.setColorAt(0, this.c.set(0xffffff));
        this.root.add(im);
      }
      this.paper.push(p);
      this.ribbon.push(r);
    }
    // Landing markers (one mesh each while shown) and golden-gift beacons.
    const mtex = markerTexture();
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: mtex, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat);
      mesh.name = `Gift_LandingMarker_${i}`;
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.root.add(mesh);
      this.markers.push({ mesh, mat });
    }
    const gold = GIFT_KINDS[GOLDEN].size;
    const goldPaper = new THREE.MeshStandardMaterial({ name: 'MAT_Gift_GoldFoil', color: 0xffbf2e, roughness: 0.3, metalness: 0.65, emissive: 0x9a6200, emissiveIntensity: 0.7 });
    const goldRibbon = new THREE.MeshStandardMaterial({ name: 'MAT_Gift_GoldRibbon', color: 0xc4161c, roughness: 0.3, metalness: 0.15, emissive: 0x300004, emissiveIntensity: 0.4 });
    const beamGeo = new THREE.CylinderGeometry(0.32, 0.5, S.goldenBeaconHeight, 16, 8, true).translate(0, S.goldenBeaconHeight / 2, 0);
    {
      // Beam fades upward (additive: darker = more transparent).
      const pos = beamGeo.getAttribute('position');
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const k = Math.pow(1 - pos.getY(i) / S.goldenBeaconHeight, 0.8);
        // Soft at the foot (does not wash the box out), strongest a few metres up, fading to the top.
        const foot = THREE.MathUtils.smoothstep(pos.getY(i), 0.5, 4);
        col[i * 3] = 1 * k * foot;
        col[i * 3 + 1] = 0.66 * k * foot;
        col[i * 3 + 2] = 0.16 * k * foot;
      }
      beamGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    const beamMat = new THREE.MeshBasicMaterial({ name: 'MAT_Gift_Beacon', vertexColors: true, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffb347, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    const paperGeo = new RoundedBoxGeometry(gold[0], gold[1], gold[2], 2, 0.04);
    const ribbonGeo = ribbonGeometry(gold[0], gold[1], gold[2]);
    for (let i = 0; i < 3; i++) {
      const root = new THREE.Group();
      root.name = `Gift_Golden_${i}`;
      const paper = new THREE.Mesh(paperGeo, goldPaper);
      paper.name = 'GoldenGift_Paper';
      paper.castShadow = true;
      const ribbon = new THREE.Mesh(ribbonGeo, goldRibbon);
      ribbon.name = 'GoldenGift_Ribbon';
      ribbon.castShadow = true;
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.name = 'GoldenGift_Beacon';
      beam.renderOrder = 7;
      const glow = new THREE.Sprite(glowMat);
      glow.name = 'GoldenGift_Glow';
      glow.renderOrder = 7;
      root.add(paper, ribbon);
      root.visible = false;
      beam.visible = glow.visible = false;
      this.root.add(root, beam, glow);
      this.beacons.push({ root, beam, glow, paper, ribbon });
    }
    // Confetti: small flat paper squares that flutter down (one draw call).
    this.confettiMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.6), new THREE.MeshStandardMaterial({ name: 'MAT_Confetti', color: 0xffffff, roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide }), CONFETTI);
    this.confettiMesh.name = 'FX_Confetti';
    this.confettiMesh.frustumCulled = false;
    this.confettiMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < CONFETTI; i++) {
      this.confetti.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 1, az: 0, rot: 0, w: 0, size: 0, life: 0, max: 1 });
      this.confettiMesh.setMatrixAt(i, this.m4.makeScale(0, 0, 0));
      this.confettiMesh.setColorAt(i, this.c.set(0xffffff));
    }
    this.root.add(this.confettiMesh);
    skipAO(this.root);
    g.scene.add(this.root);
  }

  // ── Schedule (identical on every page) ───────────────────────────────────────
  private rng(n: number): () => number {
    return createSeededRandom((this.g.seed ^ 0x5a17e1) + n * 7919);
  }

  /** Start time of pass n+1 after pass n started at t0. */
  private nextStart(n: number, t0: number): number {
    const r = this.rng(n);
    r();
    return t0 + S.intervalMin + r() * (S.intervalMax - S.intervalMin);
  }

  /** The line, gift count and drop fractions of pass n (seeded). */
  private plan(n: number): Plan {
    let pl = this.plans.get(n);
    if (!pl) {
      pl = this.makePlan(n);
      this.plans.set(n, pl);
    }
    return pl;
  }

  private readonly plans = new Map<number, Plan>();

  private makePlan(n: number): Plan {
    const r = this.rng(n);
    r(); // interval
    const b = this.g.city.bounds;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const hx = (b.maxX - b.minX) / 2;
    const hz = (b.maxZ - b.minZ) / 2;
    const reach = Math.hypot(hx, hz) + S.overfly;
    // A line that stays low (clear of the landmark): low passes are the ones players see coming.
    let ang = 0;
    let ox = cx;
    let oz = cz;
    let bestTop = Infinity;
    for (let tries = 0; tries < 24; tries++) {
      const a = r() * Math.PI * 2;
      const x = cx + (r() * 2 - 1) * hx * S.centreSpread;
      const z = cz + (r() * 2 - 1) * hz * S.centreSpread;
      const top = this.lineTop(x - Math.cos(a) * reach, z - Math.sin(a) * reach, x + Math.cos(a) * reach, z + Math.sin(a) * reach);
      if (top < bestTop) {
        bestTop = top;
        ang = a;
        ox = x;
        oz = z;
      }
      if (top <= S.altitude) break;
    }
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const count = S.giftsMin + Math.floor(r() * (S.giftsMax - S.giftsMin + 1));
    const drops: { f: number; kind: number }[] = [];
    for (let i = 0; i < count; i++) {
      // Evenly spread with a little jitter, so gifts never pile up in one spot.
      const f = S.dropFrom + ((i + 0.2 + r() * 0.6) / count) * (S.dropTo - S.dropFrom);
      let w = r();
      let kind = 0;
      for (const [weight, k] of S.mix) {
        kind = k;
        if ((w -= weight) <= 0) break;
      }
      drops.push({ f, kind });
    }
    if ((n + 1) % S.goldenEvery === 0) drops.push({ f: 0.45 + r() * 0.1, kind: GOLDEN });
    drops.sort((p, q) => p.f - q.f);
    return { ax: ox - dx * reach, az: oz - dz * reach, bx: ox + dx * reach, bz: oz + dz * reach, drops };
  }

  /** Length of the line, and the in-bounds stretch as fractions [u0, u1] of it. */
  private span(p: Pass): { len: number; u0: number; u1: number } {
    const b = this.g.city.bounds;
    const dx = p.bx - p.ax;
    const dz = p.bz - p.az;
    let u0 = 0;
    let u1 = 1;
    for (const [d, a, lo, hi] of [
      [dx, p.ax, b.minX, b.maxX],
      [dz, p.az, b.minZ, b.maxZ],
    ] as const) {
      if (Math.abs(d) < 1e-6) continue;
      let t0 = (lo - a) / d;
      let t1 = (hi - a) / d;
      if (t0 > t1) [t0, t1] = [t1, t0];
      u0 = Math.max(u0, t0);
      u1 = Math.min(u1, t1);
    }
    return { len: Math.hypot(dx, dz), u0, u1: Math.max(u0, u1) };
  }

  /** Where the sleigh is at match time t (null when it is not in the sky). */
  sleighAt(t: number, out = new THREE.Vector3()): THREE.Vector3 | null {
    const p = this.pass;
    if (!p) return null;
    const { len } = this.span(p);
    const u = ((t - p.t0) * S.speed) / len;
    if (u < 0 || u > 1) return null;
    // Swoop: in high, down to cruise height over the map, up and out.
    const prof = this.profile(p);
    const fi = u * (prof.length - 1);
    const i0 = Math.floor(fi);
    const cruise = prof[i0] + (prof[Math.min(prof.length - 1, i0 + 1)] - prof[i0]) * (fi - i0);
    const k = THREE.MathUtils.smoothstep(Math.min(u, 1 - u), 0, 0.2);
    return out.set(p.ax + (p.bx - p.ax) * u, cruise + (S.entryAltitude - S.altitude) * (1 - k), p.az + (p.bz - p.az) * u);
  }

  /** Tallest thing within ~12 m of a line (from the map as built). */
  private lineTop(ax: number, az: number, bx: number, bz: number): number {
    const len = Math.hypot(bx - ax, bz - az);
    let top = 0;
    for (let d = 0; d <= len; d += 4) {
      const ci = Math.floor((ax + ((bx - ax) * d) / len) / 8);
      const cj = Math.floor((az + ((bz - az) * d) / len) / 8);
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) top = Math.max(top, this.heights.get(cell(i, j)) ?? 0);
    }
    return top;
  }

  /**
   * Cruise height along a pass, every 4 m of the line: low (the chase camera sees the sky only
   * near the horizon), climbing smoothly ahead of anything tall near the line (the landmark,
   * towers) to clear it by clearAbove, then down again. Built from the map as it was built, so
   * every page flies the same path.
   */
  private profile(p: Pass): Float32Array {
    let prof = this.profileOf.get(p.n);
    if (prof) return prof;
    const len = Math.hypot(p.bx - p.ax, p.bz - p.az);
    const n = Math.max(2, Math.ceil(len / 4) + 1);
    const req = new Float32Array(n);
    for (let s = 0; s < n; s++) {
      const x = p.ax + ((p.bx - p.ax) * s) / (n - 1);
      const z = p.az + ((p.bz - p.az) * s) / (n - 1);
      const ci = Math.floor(x / 8);
      const cj = Math.floor(z / 8);
      let top = 0;
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) top = Math.max(top, this.heights.get(cell(i, j)) ?? 0);
      req[s] = Math.min(S.maxAltitude, Math.max(S.altitude, top + S.clearAbove));
    }
    // Climb early (look 28 m ahead and behind), then ease the steps out.
    const held = new Float32Array(n);
    for (let s = 0; s < n; s++) for (let d = -7; d <= 7; d++) held[s] = Math.max(held[s], req[Math.min(n - 1, Math.max(0, s + d))]);
    prof = new Float32Array(n);
    for (let s = 0; s < n; s++) {
      let sum = 0;
      for (let d = -5; d <= 5; d++) sum += held[Math.min(n - 1, Math.max(0, s + d))];
      prof[s] = Math.max(req[s], sum / 11);
    }
    this.profileOf.set(p.n, prof);
    return prof;
  }

  private passEnd(p: Pass): number {
    return p.t0 + this.span(p).len / S.speed;
  }

  /** Match time a drop at fraction f of the in-bounds stretch is released. */
  private releaseTime(p: Pass, f: number): number {
    const { len, u0, u1 } = this.span(p);
    return p.t0 + ((u0 + (u1 - u0) * f) * len) / S.speed;
  }

  // ── Host ────────────────────────────────────────────────────────────────────
  /** Host, every frame while playing: start passes, release gifts where they may land, decide who eats them. */
  host(): void {
    const g = this.g;
    const t = g.matchTime;
    const p = this.pass;
    const next = p ? this.nextStart(p.n, p.t0) : S.firstPassAt;
    if (t >= next && t < this.roundEnd - S.lastCallSeconds && (!p || t > this.passEnd(p))) {
      const n = p ? p.n + 1 : 0;
      const pl = this.plan(n);
      const r = (x: number) => Math.round(x * 100) / 100;
      // A host that took over late starts the overdue pass now, not in the past.
      this.setPass({ n, t0: r(t - next > 2 ? t : next), ax: r(pl.ax), az: r(pl.az), bx: r(pl.bx), bz: r(pl.bz) });
      this.dirty = true;
    }
    const cur = this.pass;
    if (cur && t <= this.passEnd(cur) + 0.5) {
      const pl = this.plan(cur.n);
      pl.drops.forEach((d, i) => {
        const id = cur.n * 8 + i;
        if (this.gifts.has(id) || this.skipped.has(id) || t < this.releaseTime(cur, d.f)) return;
        const tr = this.releaseTime(cur, d.f);
        const from = this.sleighAt(tr) ?? new THREE.Vector3();
        const spot = this.landingSpot(from.x, from.z, d.kind);
        if (!spot) {
          this.skipped.add(id);
          return;
        }
        this.addGift(id, d.kind, Math.round(spot.x * 100) / 100, Math.round(spot.z * 100) / 100, Math.round(tr * 100) / 100, true);
        this.dirty = true;
      });
    }
    // Who eats what (the host sees every machine: its own, the AI and the mirrored players).
    let live = 0;
    for (const gift of this.gifts.values()) {
      if (gift.eatBy !== null) continue;
      if (t < gift.tr + gift.fall) continue;
      live++;
      const k = GIFT_KINDS[gift.kind];
      const half = Math.max(k.size[0], k.size[2]) / 2;
      const req = SIZE_CLASSES[k.cls].requiredPower;
      let best: Actor | null = null;
      let bestD = Infinity;
      for (const a of g.actors) {
        if (!a.alive || a.left || a.power < req) continue;
        const d = Math.hypot(a.x - gift.x, a.z - gift.z);
        if (d <= a.diameter * 0.5 * (1 + S.reachFactor) + half && d < bestD) {
          bestD = d;
          best = a;
        }
      }
      if (best) {
        const gain = Math.round(Math.max(k.base, best.mass * k.share) * g.catchUp(best) * 10) / 10;
        this.applyEat(gift, best, Math.round(t * 100) / 100, gain, true);
        this.dirty = true;
      } else if (t > gift.tr + gift.fall + S.maxGroundSeconds) {
        // Unclaimed for too long (out of everyone's way): it fades out.
        gift.eatBy = '';
        gift.eatAt = Math.round(t * 100) / 100;
        this.dirty = true;
      }
    }
    // Too many unclaimed gifts lying around: the oldest one fades out.
    if (live > S.maxLive) {
      const oldest = [...this.gifts.values()].filter((x) => x.eatBy === null && t >= x.tr + x.fall).sort((a, b) => a.tr - b.tr)[0];
      if (oldest) {
        oldest.eatBy = '';
        oldest.eatAt = t;
        this.dirty = true;
      }
    }
    // Forget gifts gone for a while (the beacon repeats them for late pages until then).
    for (const [id, gift] of this.gifts) if (gift.eatBy !== null && t - gift.eatAt > 8 && gift.gone) this.dropGift(id);
  }

  private readonly skipped = new Set<number>();
  /** My machine on this page and since when (a drop-in never inherits an older eat). */
  private localId: string | null = null;
  private localSince: number | null = null;

  /** A landing spot near (x, z) on open ground, or null when there is none nearby. */
  landingSpot(x: number, z: number, kind: number): { x: number; z: number } | null {
    if (this.validSpot(x, z, kind)) return { x, z };
    const rings = Math.floor(S.searchRadius / S.searchStep);
    for (let ri = 1; ri <= rings; ri++) {
      const r = ri * S.searchStep;
      const n = 6 + ri * 3;
      const off = hash(x * 13.1 + z * 7.7 + ri) * Math.PI * 2;
      for (let j = 0; j < n; j++) {
        const a = off + (j / n) * Math.PI * 2;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        if (this.validSpot(px, pz, kind)) return { x: px, z: pz };
      }
    }
    return null;
  }

  /** Landing rules (Review Focus 1): in bounds, open ground, nothing about to swallow it unseen. */
  validSpot(x: number, z: number, kind: number, machines = true): boolean {
    const g = this.g;
    const b = g.city.bounds;
    if (x < b.minX + S.edgeMargin || x > b.maxX - S.edgeMargin || z < b.minZ + S.edgeMargin || z > b.maxZ - S.edgeMargin) return false;
    const k = GIFT_KINDS[kind];
    const r = Math.hypot(k.size[0], k.size[2]) / 2 + S.clearance;
    for (const o of g.world.staticColliders) if (circleVsObb(x, z, r, o, this.contact)) return false;
    for (const o of g.world.near(x, z, r + 2, this.nearBuf)) {
      if (o.state === 'absorbed' || o.def.objectClass < 2) continue;
      if (Math.abs(o.x - x) > o.radius + r || Math.abs(o.z - z) > o.radius + r) continue;
      if (circleVsObb(x, z, r, o.obb, this.contact)) return false;
    }
    if (!machines) return true;
    const req = SIZE_CLASSES[k.cls].requiredPower;
    for (const a of g.actors) {
      if (!a.alive || a.left || a.power < req) continue;
      if (Math.hypot(a.x - x, a.z - z) < a.diameter * 0.5 + S.eaterClearance) return false;
    }
    for (const o of this.gifts.values()) if (o.eatBy === null && Math.hypot(o.x - x, o.z - z) < r + 0.6) return false;
    return true;
  }

  // ── State changes (host decides, every page applies) ─────────────────────────
  private setPass(p: Pass): void {
    if (this.pass && this.pass.n >= p.n) return;
    this.pass = p;
  }

  private addGift(id: number, kind: number, x: number, z: number, tr: number, known: boolean): Gift {
    const fall = kind === GOLDEN ? S.goldenFallSeconds : S.fallSeconds;
    const p = this.pass;
    // The release point comes from the pass it belongs to (late pages may not know an old pass).
    let from: THREE.Vector3 | null = null;
    if (known && p && Math.floor(id / 8) === p.n) from = this.sleighAt(tr) ?? null;
    const gift: Gift = { id, kind, x, z, tr, from, fall, eatBy: null, eatAt: 0, gain: 0, yaw: hash(id) * Math.PI * 2, spin: (hash(id + 0.5) - 0.5) * 6, landed: !from, fly: 0, gone: false, slot: -1, marker: null, beacon: null };
    this.gifts.set(id, gift);
    return gift;
  }

  private dropGift(id: number): void {
    const gift = this.gifts.get(id);
    if (!gift) return;
    this.release(gift);
    this.gifts.delete(id);
  }

  /** The host's word: `a` ate this gift for `gain` kg at match time `at` (idempotent). */
  private applyEat(gift: Gift, a: Actor, at: number, gain: number, news: boolean): void {
    if (gift.eatBy !== null) return;
    const g = this.g;
    gift.eatBy = a.id;
    gift.eatAt = at;
    gift.gain = gain;
    if (!news) {
      gift.gone = true;
      gift.fly = 1;
      return;
    }
    const golden = gift.kind === GOLDEN;
    const cap = g.ledger.capOf(a.id);
    if (cap !== undefined) g.ledger.set(a.id, cap + gain);
    if (a.owned) {
      g.setMass(a, a.mass + gain);
      a.objects++;
      a.model.pulseIntake(golden ? 6 : 3);
    }
    const kg = Math.round(gain).toLocaleString('en-US');
    if (a === g.local) {
      g.hud.punch(gain);
      g.onEvent?.({ kind: 'gift', golden });
      if (golden) {
        g.hud.showBanner(L('金色礼物！', 'GOLDEN GIFT!'), `+${kg} KG`, 2.4);
        g.effects.addTrauma(0.3);
      }
    }
    if (golden) g.onFeed?.(L(`🎁 ${a.name} 抢到了金色礼物 +${kg} kg`, `🎁 ${a.name} grabbed the Golden Gift +${kg} kg`), 'bonus');
  }

  // ── Wire ────────────────────────────────────────────────────────────────────
  wire(slotOf: (id: string) => number): { xp: PassWire | undefined; xg: GiftWire[] } {
    const p = this.pass;
    const xg: GiftWire[] = [];
    for (const gift of this.gifts.values()) {
      const slot = gift.eatBy === null ? -1 : gift.eatBy === '' ? -2 : slotOf(gift.eatBy);
      xg.push([gift.id, gift.kind, gift.x, gift.z, gift.tr, slot, gift.eatAt, gift.gain]);
    }
    return { xp: p ? [p.n, p.t0, p.ax, p.az, p.bx, p.bz] : undefined, xg };
  }

  /** A page that is not the host: follow the host's pass and gifts. */
  applyWire(xp: unknown, xg: unknown, idOf: (slot: unknown) => string | null): void {
    const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
    if (Array.isArray(xp) && xp.length >= 6 && xp.every(num)) {
      const [n, t0, ax, az, bx, bz] = xp as number[];
      if (n >= 0 && n < 1000) this.setPass({ n, t0, ax, az, bx, bz });
    }
    if (!Array.isArray(xg)) return;
    const seen = new Set<number>();
    for (const row of xg.slice(0, 64)) {
      if (!Array.isArray(row) || row.length < 8 || !row.every(num)) continue;
      const [id, kind, x, z, tr, slot, at, gain] = row as number[];
      if (!Number.isInteger(kind) || kind < 0 || kind > GOLDEN || !(Math.abs(x) <= 5000) || !(Math.abs(z) <= 5000)) continue;
      seen.add(id);
      let gift = this.gifts.get(id);
      const fresh = !gift;
      if (!gift) gift = this.addGift(id, kind, x, z, tr, slot === -1);
      if (slot === -1 || gift.eatBy !== null) continue;
      if (slot === -2) {
        gift.eatBy = '';
        gift.eatAt = at;
        if (fresh) gift.gone = true;
        continue;
      }
      const eater = idOf(slot);
      const a = eater ? this.g.byId.get(eater) : undefined;
      // A gift this page never saw fall but that my own machine ate (both messages lost): still my gain.
      const mine = !!a && a === this.g.local && this.localSince !== null && at >= this.localSince && this.g.matchTime - at < 10;
      // My seat's earlier occupant (the AI I took over on drop-in) ate it before I arrived: that mass came with the seat.
      const before = !!a && a === this.g.local && (this.localSince === null || at < this.localSince);
      if (a) this.applyEat(gift, a, at, Math.max(0, Math.min(gain, 1e6)), before ? false : !fresh || mine);
      else {
        gift.eatBy = '';
        gift.eatAt = at;
      }
    }
    // Gone from the host's list: it was eaten or faded long ago.
    for (const [id, gift] of this.gifts) if (!seen.has(id)) {
      if (gift.eatBy === null) {
        gift.eatBy = '';
        gift.eatAt = this.g.matchTime;
      }
      if (gift.gone) this.dropGift(id);
    }
  }

  // ── Bots ────────────────────────────────────────────────────────────────────
  /** AI rivals: the most tempting gift this machine could eat (landed or landing within ~1.5 s). */
  botGift(me: Actor, skip?: (id: number) => boolean): { x: number; z: number; id: number } | null {
    const t = this.g.matchTime;
    let best: Gift | null = null;
    let bestScore = Infinity;
    for (const gift of this.gifts.values()) {
      if (gift.eatBy !== null || t < gift.tr + gift.fall - 1.5 || skip?.(gift.id)) continue;
      const k = GIFT_KINDS[gift.kind];
      if (me.power < SIZE_CLASSES[k.cls].requiredPower) continue;
      const d = Math.hypot(gift.x - me.x, gift.z - me.z);
      const range = (gift.kind === GOLDEN ? 90 : 38) + me.diameter * 3;
      if (d > range) continue;
      const score = d / (gift.kind === GOLDEN ? 3 : 1);
      if (score < bestScore) {
        bestScore = score;
        best = gift;
      }
    }
    return best ? { x: best.x, z: best.z, id: best.id } : null;
  }

  /** Is this gift still there to eat? */
  open(id: number): boolean {
    const gift = this.gifts.get(id);
    return !!gift && gift.eatBy === null;
  }

  /** The Golden Gift on its way down or on the ground (the HUD chip points at it). */
  golden(): Gift | null {
    for (const gift of this.gifts.values()) if (gift.kind === GOLDEN && gift.eatBy === null) return gift;
    return null;
  }

  // ── Every page: events and presentation ─────────────────────────────────────
  /** Every frame while playing (all pages): the pass announcement and the sleigh bells. */
  update(host: boolean): void {
    const me = this.g.local;
    if (me?.id !== this.localId) {
      this.localId = me?.id ?? null;
      this.localSince = me ? this.g.matchTime : null;
    }
    if (host) this.host();
    const g = this.g;
    const p = this.pass;
    if (!p) return;
    const t = g.matchTime;
    if (this.announced !== p.n && t >= p.t0 && t < this.passEnd(p)) {
      this.announced = p.n;
      const golden = this.plan(p.n).drops.some((d) => d.kind === GOLDEN);
      g.onFeed?.(golden ? L('🎅 圣诞老人来送礼物了！这次还有金色礼物！', "🎅 Santa's dropping gifts — and a Golden Gift!") : L('🎅 圣诞老人来送礼物了！', "🎅 Santa's dropping gifts!"), 'bonus');
      g.onEvent?.({ kind: 'sleighBells', level: 0.7 });
    }
    // Bells again as the sleigh passes nearest to the viewer.
    const f = g.cameraTarget();
    const pos = this.sleighAt(t, this.v);
    if (f && pos && this.nearRung !== p.n) {
      const d = Math.hypot(pos.x - f.x, pos.z - f.z);
      if (d < 45 + f.diameter * 3) {
        this.nearRung = p.n;
        g.onEvent?.({ kind: 'sleighBells', level: 1 });
      }
    }
  }

  /** Presentation (every frame, after the simulation). */
  present(dt: number): void {
    const g = this.g;
    const t = g.matchTime;
    // Sleigh.
    const pos = this.sleighAt(t, this.v);
    const p = this.pass;
    this.model.setVisible(!!pos);
    if (pos && p) {
      const heading = Math.atan2(-(p.bx - p.ax), -(p.bz - p.az));
      const ahead = this.sleighAt(t + 0.25, this.s3);
      const pitch = ahead ? Math.atan2(ahead.y - pos.y, S.speed * 0.25) : 0;
      this.model.update(dt, pos.x, pos.y, pos.z, heading, pitch);
      // Gold dust trail off the runners.
      this.trailAt -= dt;
      if (this.trailAt <= 0) {
        this.trailAt = 0.05;
        g.effects.sparks(pos.x + Math.sin(heading) * 1.6, pos.y + 0.3, pos.z + Math.cos(heading) * 1.6, 2, 1.2);
      }
    }
    // Gifts.
    const counts = [0, 0, 0];
    const me = g.local;
    const focus = g.cameraTarget();
    for (const m of this.markers) m.mesh.visible = false;
    for (const b of this.beacons) b.root.visible = b.beam.visible = b.glow.visible = false;
    for (const gift of this.gifts.values()) {
      if (gift.gone) continue;
      const k = GIFT_KINDS[gift.kind];
      const ground = g.city.groundHeight(gift.x, gift.z);
      const s = gift.from ? THREE.MathUtils.clamp((t - gift.tr) / gift.fall, 0, 1) : 1;
      if (t < gift.tr) continue; // not released yet on this page's clock
      let x = gift.x;
      let y = ground + k.size[1] / 2;
      let z = gift.z;
      let scale = 1;
      let tilt = 0;
      let yaw = gift.yaw;
      if (s < 1 && gift.from) {
        // Out of the sleigh: drifts to its spot while it falls, tumbling a little.
        const e = 1 - (1 - s) * (1 - s);
        x = gift.from.x + (gift.x - gift.from.x) * e;
        z = gift.from.z + (gift.z - gift.from.z) * e;
        y = gift.from.y + (ground + k.size[1] / 2 - gift.from.y) * Math.pow(s, 1.7);
        tilt = Math.sin(s * 9 + gift.id) * 0.35 * (1 - s);
        yaw += gift.spin * s;
      } else {
        yaw += gift.spin;
        if (!gift.landed) {
          gift.landed = true;
          if (focus && Math.hypot(focus.x - gift.x, focus.z - gift.z) < 40 + focus.diameter * 4) {
            g.onEvent?.({ kind: 'giftLand', golden: gift.kind === GOLDEN });
            g.effects.dust(gift.x, gift.z, Math.max(0.5, k.size[0]), 6);
          }
        }
        // Touchdown squash for a moment.
        const since = t - gift.tr - gift.fall;
        if (since < 0.4 && gift.from) tilt = Math.sin(since * 30) * 0.06 * (1 - since / 0.4);
      }
      // Eaten: fly into the eater's intake, shrinking, then confetti.
      if (gift.eatBy !== null) {
        const a = gift.eatBy ? g.byId.get(gift.eatBy) : undefined;
        gift.fly += dt / (gift.eatBy ? 0.32 : 0.6);
        const f = Math.min(1, gift.fly);
        if (a) {
          const ix = a.x - Math.sin(a.heading) * a.diameter * 0.3;
          const iz = a.z - Math.cos(a.heading) * a.diameter * 0.3;
          x += (ix - x) * f * f;
          z += (iz - z) * f * f;
          y += (ground + a.diameter * 0.35 - y) * f + Math.sin(f * Math.PI) * 0.4;
          yaw += f * 8;
        }
        scale = 1 - f * 0.85;
        if (f >= 1) {
          gift.gone = true;
          this.release(gift);
          const golden = gift.kind === GOLDEN;
          if (a) this.burstConfetti(x, y + 0.2, z, golden ? 90 : 36, Math.max(a.diameter, 0.5), golden);
          else g.effects.dust(gift.x, gift.z, k.size[0], 4);
          continue;
        }
      }
      // Eligibility: grey for the viewer when it is still too big to eat (like the world's props).
      const edible = !me || me.power >= SIZE_CLASSES[k.cls].requiredPower;
      if (gift.kind === GOLDEN) {
        if (!gift.beacon) {
          gift.beacon = this.beacons.find((b) => !this.beaconTaken.has(b)) ?? null;
          if (gift.beacon) this.beaconTaken.add(gift.beacon);
        }
        const b = gift.beacon;
        if (b) {
          b.root.visible = true;
          b.root.position.set(x, y, z);
          b.root.rotation.set(tilt, yaw, 0);
          b.root.scale.setScalar(scale);
          const pulse = 0.85 + 0.15 * Math.sin(g.time * 4);
          b.beam.visible = gift.eatBy === null;
          b.beam.position.set(gift.x, ground, gift.z);
          b.beam.scale.set(pulse, 1, pulse);
          b.glow.visible = gift.eatBy === null;
          b.glow.position.set(x, y + 0.2, z);
          b.glow.scale.setScalar((1.3 + 0.25 * Math.sin(g.time * 5)) * (focus ? Math.max(1, focus.diameter * 0.5) : 1));
          (b.paper.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.45 + 0.35 * pulse;
        }
      } else {
        const i = counts[gift.kind]++;
        if (i < CAP_PER_KIND) {
          this.q.setFromEuler(this.e.set(tilt, yaw, tilt * 0.6));
          this.m4.compose(this.s3.set(x, y, z), this.q, this.v.set(scale, scale, scale));
          this.paper[gift.kind].setMatrixAt(i, this.m4);
          this.ribbon[gift.kind].setMatrixAt(i, this.m4);
          const [pc, rc] = WRAPS[gift.id % WRAPS.length];
          this.c.set(pc);
          if (!edible) this.c.lerp(GREY, 0.45);
          this.paper[gift.kind].setColorAt(i, this.c);
          this.c.set(rc);
          if (!edible) this.c.lerp(GREY, 0.45);
          this.ribbon[gift.kind].setColorAt(i, this.c);
        }
      }
      // Landing marker: from release to a moment after touchdown (Review Focus 1).
      const left = gift.tr + gift.fall - t;
      if (gift.eatBy === null) {
        const m = gift.marker ?? this.markers.find((mk) => !this.markerTaken.has(mk)) ?? null;
        if (m) {
          gift.marker = m;
          this.markerTaken.add(m);
          const golden = gift.kind === GOLDEN;
          const size = Math.max(1.5, Math.max(k.size[0], k.size[2]) * 2.6) * (left > 0 ? 1 + left * 0.3 : 0.85);
          m.mesh.visible = true;
          m.mesh.position.set(gift.x, ground + 0.04, gift.z);
          m.mesh.scale.setScalar(size);
          m.mesh.rotation.y = t * 1.5;
          m.mat.color.set(golden ? 0xffc83a : 0xff4a3d);
          // Falling: bright and fast pulse. On the ground: a slow, dimmer ring marks it as Santa's
          // (the map also has present-stack props that are not drops).
          m.mat.opacity = left > 0 ? 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(t * 10)) : 0.32 + 0.14 * Math.sin(t * 3 + gift.id);
        }
      } else if (gift.marker) {
        this.markerTaken.delete(gift.marker);
        gift.marker = null;
      }
    }
    for (let k = 0; k < GOLDEN; k++) {
      const n = Math.min(CAP_PER_KIND, counts[k]);
      for (const im of [this.paper[k], this.ribbon[k]]) {
        im.count = n;
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    }
    this.updateConfetti(dt);
  }

  private readonly markerTaken = new Set<Marker>();
  private readonly beaconTaken = new Set<Beacon>();

  private release(gift: Gift): void {
    if (gift.marker) this.markerTaken.delete(gift.marker);
    if (gift.beacon) this.beaconTaken.delete(gift.beacon);
    gift.marker = null;
    gift.beacon = null;
  }

  /** Paper confetti out of the opened box, sized to the machine that opened it. */
  private burstConfetti(x: number, y: number, z: number, count: number, scale: number, golden: boolean): void {
    for (let i = 0; i < count; i++) {
      const c = this.confetti[this.nConfetto];
      const idx = this.nConfetto;
      this.nConfetto = (this.nConfetto + 1) % CONFETTI;
      const a = Math.random() * Math.PI * 2;
      const sp = (1.5 + Math.random() * 2.5) * Math.sqrt(scale);
      c.x = x;
      c.y = y;
      c.z = z;
      c.vx = Math.cos(a) * sp * 0.7;
      c.vz = Math.sin(a) * sp * 0.7;
      c.vy = (2.5 + Math.random() * 3) * Math.sqrt(scale);
      c.ax = Math.random() - 0.5;
      c.ay = Math.random() - 0.5;
      c.az = Math.random() - 0.5;
      c.rot = Math.random() * 6;
      c.w = 6 + Math.random() * 10;
      c.size = (0.05 + Math.random() * 0.05) * Math.max(1, scale * 0.6);
      c.max = c.life = 1.6 + Math.random() * 1.2;
      const col = golden && i % 2 === 0 ? 0xffd23b : CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
      this.confettiMesh.setColorAt(idx, this.c.set(col));
    }
    if (this.confettiMesh.instanceColor) this.confettiMesh.instanceColor.needsUpdate = true;
  }

  private updateConfetti(dt: number): void {
    let any = false;
    for (let i = 0; i < CONFETTI; i++) {
      const c = this.confetti[i];
      if (c.life <= 0) continue;
      any = true;
      c.life -= dt;
      // Paper flutters: strong drag, gentle fall, side-to-side sway.
      const drag = Math.exp(-2.6 * dt);
      c.vx = c.vx * drag + Math.sin(c.rot * 1.3) * 0.6 * dt;
      c.vz = c.vz * drag + Math.cos(c.rot * 1.1) * 0.6 * dt;
      c.vy = c.vy * drag - 5.5 * dt;
      c.x += c.vx * dt;
      c.y = Math.max(this.g.city.groundHeight(c.x, c.z) + 0.02, c.y + c.vy * dt);
      c.z += c.vz * dt;
      c.rot += c.w * dt;
      const fade = Math.min(1, c.life / 0.4);
      this.q.setFromAxisAngle(this.v.set(c.ax, c.ay, c.az).normalize(), c.rot);
      this.m4.compose(this.s3.set(c.x, c.y, c.z), this.q, this.v.setScalar(c.life > 0 ? c.size * fade : 0));
      this.confettiMesh.setMatrixAt(i, this.m4);
    }
    this.confettiMesh.visible = any;
    if (any) this.confettiMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.g.scene.remove(this.root);
    this.model.dispose();
    this.root.remove(this.model.root);
    // Geometries, materials and their canvas textures (paper, marker, glow) of this round.
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      // Sprites share three's one internal quad: never dispose that.
      if (m.isMesh && m.geometry) geos.add(m.geometry);
      for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) mats.add(mat);
    });
    const texs = new Set<THREE.Texture>();
    for (const mat of mats) {
      const map = (mat as THREE.MeshBasicMaterial).map;
      if (map) texs.add(map);
      mat.dispose();
    }
    for (const t of texs) t.dispose();
    for (const g of geos) g.dispose();
  }
}
