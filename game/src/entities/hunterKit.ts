import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Shared construction kit of the Halloween hunters (HunterModel.ts): material classes, vertex-coloured
 * primitives merged per rig segment, the face kit and the common body. The characters themselves live
 * in hunterCastSite.ts and hunterCastApp.ts; each build bundles only one of the two casts.
 */
export type HunterKind = 'shock' | 'cannibal' | 'motel';
export type HunterPose = 'rise' | 'idle' | 'chase' | 'lunge' | 'grab';

export const NOMINAL_H = 2.6;

// ───────────────────────────────────────────────────────────── materials ──
/** Material class: the base classes below plus the ones a cast brings along. */
export type Cls = string;

/** Moonlit rim + a little self-light: the villains must read in the night scene. */
export function stylise<T extends THREE.MeshStandardMaterial>(m: T, rim: number, self: number): T {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        float rf = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += vec3(0.45, 0.55, 0.95) * (rf * rf * rf * ${rim.toFixed(3)}) + diffuseColor.rgb * ${self.toFixed(3)};
      }`,
    );
  };
  m.customProgramCacheKey = () => `hunter-rim-${rim}-${self}`;
  return m;
}

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

/** Material classes every cast uses. */
export const baseMats = (): Record<Cls, THREE.Material> => ({
  skin: stylise(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, sheen: 0.5, sheenColor: new THREE.Color(0xffc8a8), sheenRoughness: 0.45 }), 0.5, 0.1),
  cloth: stylise(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.82, sheen: 0.35, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.7, side: THREE.DoubleSide }), 0.38, 0.07),
  gloss: stylise(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2 }), 0.32, 0.04),
  metal: stylise(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.85 }), 0.3, 0.12),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
});

export interface Paint {
  cls: Cls;
  c: THREE.Color;
}
export const P = (cls: Cls, hex: number): Paint => ({ cls, c: new THREE.Color(hex) });
export const C = {
  white: P('glow', 0xffffff),
  sclera: P('gloss', 0xfbfaf5),
  pupil: P('gloss', 0x101014),
  lips: P('skin', 0x8f3b35),
  mouth: P('gloss', 0x3a0f12),
  teeth: P('gloss', 0xfffaf0),
  tongue: P('skin', 0xd0565a),
};

// ───────────────────────────────────────────────────────── geometry kit ──
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Primitives in one rig segment's frame → one mesh, one geometry group per material class. */
export class Kit {
  private readonly parts = new Map<Cls, THREE.BufferGeometry[]>();
  add(g: THREE.BufferGeometry, p: Paint, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): this {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'XYZ')), _s.set(sx, sy, sz));
    geo.applyMatrix4(_m);
    if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2));
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    const n = geo.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([p.c.r, p.c.g, p.c.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const list = this.parts.get(p.cls) ?? [];
    list.push(geo);
    this.parts.set(p.cls, list);
    return this;
  }
  build(name: string, mats: Record<Cls, THREE.Material>): THREE.Mesh {
    const geos: THREE.BufferGeometry[] = [];
    const ms: THREE.Material[] = [];
    for (const cls of Object.keys(mats)) {
      const list = this.parts.get(cls);
      if (!list?.length) continue;
      geos.push(list.length === 1 ? list[0] : mergeGeometries(list, false)!);
      ms.push(mats[cls]);
    }
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, true)!;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, ms.length === 1 ? ms[0] : ms);
    mesh.name = name;
    mesh.castShadow = true;
    return mesh;
  }
}

export const ell = (rx: number, ry: number, rz: number, w = 28, h = 20) => new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz);
export const lathe = (pts: [number, number][], seg = 28, phiStart = 0, phiLen = Math.PI * 2) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg, phiStart, phiLen);
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt: number, rb: number, h: number, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
export const tube = (pts: [number, number, number][], r: number, seg = 24, rs = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, rs);
/** Tapered limb hanging from the origin along −Y: rounded top r0, rounded bottom r1, length len. */
export function limb(r0: number, r1: number, len: number, seg = 18): THREE.BufferGeometry {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push([Math.sin(a) * r1, -len + r1 - Math.cos(a) * r1]);
  }
  for (let i = 6; i >= 0; i--) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push([Math.sin(a) * r0, -r0 + Math.cos(a) * r0 + 0]);
  }
  return lathe(pts, seg);
}
/** Deform a geometry's vertices in place. */
export function deform(g: THREE.BufferGeometry, fn: (v: THREE.Vector3) => void): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    fn(v.fromBufferAttribute(p, i));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Four-finger cartoon hand around the wrist origin, fingers down (−Y), palm facing −X (inward on the right hand). */
export function hand(k: Kit, p: Paint, x: number, y: number, z: number, mirror: number, curl = 0.5, grip = false): void {
  k.add(ell(0.055, 0.065, 0.075, 18, 14), p, x, y - 0.06, z);
  for (let i = 0; i < 3; i++) {
    const fz = z - 0.045 + i * 0.045;
    k.add(limb(0.022, 0.019, grip ? 0.06 : 0.085, 10), p, x - mirror * 0.01, y - 0.1, fz, 0, 0, mirror * curl);
  }
  k.add(limb(0.024, 0.02, 0.07, 10), p, x - mirror * 0.04, y - 0.05, z - 0.06, -0.6, 0, mirror * (grip ? 1.1 : 0.7)); // thumb
}

/** Point on the head ellipsoid (centre at the origin): yaw 0 = front (−Z), +yaw → +X; pitch up. */
export function onHead(r: [number, number, number], yaw: number, pitch: number, inset = 0): [number, number, number] {
  const cp = Math.cos(pitch);
  return [(r[0] - inset) * Math.sin(yaw) * cp, (r[1] - inset) * Math.sin(pitch), -(r[2] - inset) * Math.cos(yaw) * cp];
}

// ──────────────────────────────────────────────────────────────── specs ──
export interface Spec {
  hipY: number;
  hipX: number;
  thigh: number;
  shin: number;
  legR: number;
  torso: [number, number][];
  flat: number;
  torsoW: number;
  shoulderY: number;
  shoulderX: number;
  upper: number;
  fore: number;
  armR: number;
  neckY: number;
  head: [number, number, number];
  headY: number;
  skin: Paint;
}

/** Front (−Z) surface of the lathed torso at (x, y). */
export function torsoZ(s: Spec, x: number, y: number): number {
  let r = s.torso[0][0];
  for (let i = 1; i < s.torso.length; i++) {
    const [r1, y1] = s.torso[i];
    const [r0, y0] = s.torso[i - 1];
    if (y <= y1) {
      r = r0 + ((r1 - r0) * (y - y0)) / (y1 - y0 || 1);
      break;
    }
  }
  const R = r * s.torsoW;
  return -s.flat * Math.sqrt(Math.max(0, R * R - x * x)) * (s.torsoW > 0 ? 1 / s.torsoW : 1) * s.torsoW;
}

// ───────────────────────────────────────────────────────── face kit ──
export interface FaceOpts {
  iris: Paint;
  eyeY: number;
  eyeX: number;
  eyeSize: number;
  lid: number; // 0 wide open … 1 half closed
  brow: Paint;
  browAngle: number; // + = angry (inner ends down)
  browY: number;
  grin: 'smug' | 'wide' | 'none';
  lipstick?: boolean;
  glowIris?: boolean;
  /** Yellowed / bloodshot whites. */
  sclera?: Paint;
}

/** Eye centres in head space (for the glow sprites). */
export type EyeSpots = [number, number, number][];

export function buildFace(k: Kit, s: Spec, o: FaceOpts): EyeSpots {
  const spots: EyeSpots = [];
  const r = s.head;
  // Ears and nose.
  for (const sx of [-1, 1]) k.add(ell(0.05, 0.085, 0.035, 14, 10), s.skin, sx * r[0] * 0.97, -0.02, 0.02, 0, sx * 0.3, 0);
  const nose = onHead(r, 0, -0.08, -0.02);
  k.add(ell(0.05, 0.045, 0.05, 16, 12), s.skin, nose[0], nose[1], nose[2]);
  // Eyes: sclera, iris, pupil, two highlights, upper lid.
  for (const sx of [-1, 1]) {
    const yaw = sx * o.eyeX;
    const [x, y, z] = onHead(r, yaw, o.eyeY, 0.035);
    const e = o.eyeSize;
    // Sunken, bruised sockets around every eye.
    const so = onHead(r, yaw, o.eyeY - 0.01, 0.006);
    k.add(ell(e * 1.3, e * 1.35, e * 0.45, 18, 12), P('skin', 0x4a2c3a), so[0], so[1], so[2], 0, yaw, 0);
    k.add(ell(e * 0.85, e, e * 0.6, 20, 16), o.sclera ?? C.sclera, x, y, z, 0, yaw, 0);
    const front = (d: number): [number, number, number] => [x + Math.sin(yaw) * d, y, z - Math.cos(yaw) * d];
    const [ix, iy, iz] = front(e * 0.5);
    k.add(ell(e * 0.5, e * 0.55, e * 0.18, 16, 12), o.glowIris ? P('glow', o.iris.c.getHex()) : o.iris, ix - sx * e * 0.08, iy - e * 0.08, iz, 0, yaw, 0);
    const [px, py, pz] = front(e * 0.6);
    k.add(ell(e * 0.12, e * 0.2, e * 0.1, 10, 8), C.pupil, px - sx * e * 0.08, py - e * 0.08, pz, 0, yaw, 0); // pin-prick slit
    spots.push(front(e * 0.7));
    // Upper lid: a skin shell over the top of the eye, rotated down by `lid`.
    const lidG = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(e * 0.93, e * 1.08, e * 0.7);
    k.add(lidG, s.skin, x, y, z, 0.75 - o.lid * 0.95, yaw, sx * o.browAngle * 0.35);
    // Brow: a thick curved stroke over the eye.
    const by = o.eyeY + o.browY;
    const b0 = onHead(r, yaw - sx * 0.2, by - sx * 0 + o.browAngle * 0.08, -0.012);
    const b1 = onHead(r, yaw, by + 0.03, -0.018);
    const b2 = onHead(r, yaw + sx * 0.2, by - o.browAngle * 0.1, -0.012);
    k.add(tube([b0, b1, b2], 0.022, 12, 6), o.brow);
  }
  // Mouth.
  if (o.grin !== 'none') {
    const wide = o.grin === 'wide';
    const w = wide ? 0.46 : 0.38;
    const pts: [number, number, number][] = [];
    const ptsLow: [number, number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8 - 0.5;
      const yaw = t * w * 1.6;
      const up = (wide ? 0.07 : 0.05) * (4 * t * t) - 0.02;
      pts.push(onHead(r, yaw, -0.38 + up, -0.004));
      ptsLow.push(onHead(r, yaw * 0.92, -0.38 + up - (wide ? 0.11 : 0.06) * (1 - 4 * t * t), -0.004));
    }
    // Mouth opening (dark), teeth band, lip line.
    const mo = onHead(r, 0, -0.42, 0.02);
    k.add(ell(w * 0.36, wide ? 0.07 : 0.05, 0.03, 18, 10), C.mouth, mo[0], mo[1], mo[2] - 0.005);
    // Pointed teeth along both lips.
    const n = wide ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      const yaw = t * w * 1.4;
      const up = (wide ? 0.07 : 0.05) * (4 * t * t) - 0.02;
      const a = onHead(r, yaw, -0.38 + up - 0.025, 0.006);
      k.add(new THREE.ConeGeometry(0.017, 0.055, 5).rotateX(Math.PI), C.teeth, a[0], a[1], a[2] - 0.008);
      if (i % 2 === 0) {
        const b = onHead(r, yaw * 0.9, -0.38 + up - (wide ? 0.11 : 0.06) * (1 - 4 * t * t) + 0.02, 0.006);
        k.add(new THREE.ConeGeometry(0.014, 0.04, 5), C.teeth, b[0], b[1], b[2] - 0.008);
      }
    }
    k.add(tube(pts, o.lipstick ? 0.016 : 0.011, 16, 6), o.lipstick ? P('skin', 0xc8202e) : C.lips);
    k.add(tube(ptsLow, o.lipstick ? 0.016 : 0.009, 16, 6), o.lipstick ? P('skin', 0xc8202e) : C.lips);
  }
  return spots;
}

// ──────────────────────────────────────────────────────── per character ──
export interface Parts {
  pelvis: Kit;
  torso: Kit;
  head: Kit;
  upperL: Kit;
  upperR: Kit;
  foreL: Kit;
  foreR: Kit;
  thighL: Kit;
  thighR: Kit;
  shinL: Kit;
  shinR: Kit;
  eyes?: EyeSpots;
  eyeGlow?: number;
  dangles?: Dangle[];
}

export function common(s: Spec, cloth: { top: Paint; sleeve: Paint; leg: Paint; shoe: Paint; cuff?: Paint }): Parts {
  const p: Parts = { pelvis: new Kit(), torso: new Kit(), head: new Kit(), upperL: new Kit(), upperR: new Kit(), foreL: new Kit(), foreR: new Kit(), thighL: new Kit(), thighR: new Kit(), shinL: new Kit(), shinR: new Kit() };
  p.torso.add(lathe(s.torso, 32), cloth.top, 0, 0, 0, 0, 0, 0, s.torsoW, 1, s.flat);
  p.torso.add(cyl(0.085, 0.1, 0.12, 14), s.skin, 0, s.neckY + 0.02, 0); // neck
  for (const [kit, fk, sx] of [[p.upperL, p.foreL, -1], [p.upperR, p.foreR, 1]] as const) {
    kit.add(ell(s.armR * 1.18, s.armR * 1.12, s.armR * 1.15, 18, 14), cloth.sleeve, 0, -0.03, 0); // shoulder cap
    fk.add(ell(s.armR * 1.0, s.armR * 1.0, s.armR * 1.0, 14, 10), cloth.sleeve, 0, 0, 0); // elbow
    kit.add(limb(s.armR * 1.05, s.armR * 0.95, s.upper + 0.04), cloth.sleeve, 0, 0, 0);
    fk.add(limb(s.armR * 0.95, s.armR * 0.85, s.fore), cloth.sleeve, 0, 0, 0);
    fk.add(cyl(s.armR * 0.98, s.armR * 1.0, 0.05, 16), cloth.cuff ?? cloth.sleeve, 0, -s.fore + 0.06, 0);
    hand(fk, s.skin, 0, -s.fore + 0.02, 0, sx);
  }
  for (const [tk, sk] of [[p.thighL, p.shinL], [p.thighR, p.shinR]] as const) {
    tk.add(limb(s.legR, s.legR * 0.88, s.thigh + 0.04), cloth.leg, 0, 0.02, 0);
    sk.add(limb(s.legR * 0.88, s.legR * 0.8, s.shin), cloth.leg, 0, 0, 0);
    // Shoe: rounded toe box, sole, heel.
    const ankle = -s.shin + 0.02;
    sk.add(ell(s.legR * 1.05, 0.075, 0.17, 18, 12), cloth.shoe, 0, ankle - 0.045, -0.06);
    sk.add(box(s.legR * 2.0, 0.035, 0.31), P('gloss', 0x141416), 0, ankle - 0.1, -0.05);
  }
  p.pelvis.add(ell(0.3 * s.torsoW, 0.16, 0.3 * s.flat, 24, 14), cloth.leg, 0, -0.08, 0);
  return p;
}

// ──────────────────────────────────────────────────────────────── cast ──
export interface PoseT {
  spine: number;
  neck: number;
  tilt: number;
  shL: [number, number];
  shR: [number, number];
  elL: number;
  elR: number;
}

/** Something that hangs or flops on a rig segment with its own small secondary motion. */
export interface Dangle {
  on: 'head' | 'foreL' | 'foreR';
  kit: Kit;
  at: [number, number, number];
  /** plumb: hangs straight down whatever the arm does (a lantern). flop: lags behind the head (a tall hat). */
  mode: 'plumb' | 'flop';
  /** Additive glow sprite in the dangle's own frame. */
  glow?: { at: [number, number, number]; color: number; size: number };
}

/** One villain: body measures, resting pose, how it carries its arms, and the builder of its parts. */
export interface Look {
  spec: Spec;
  idle: PoseT;
  /** cuffed: both hands held together; swing: the right prop arm swings low; raised: the prop is held high. */
  arms: 'cuffed' | 'swing' | 'raised';
  /** Electric arcs at this height (−Y) on the right forearm. */
  sparksY?: number;
  build(s: Spec): Parts;
}
export interface Cast {
  materials(): Record<Cls, THREE.Material>;
  looks: Record<HunterKind, Look>;
}
