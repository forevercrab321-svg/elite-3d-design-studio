import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Role } from '../art/materials';
import type { ObjectType, Shape } from '../config/objects';
import { boxProjectUV } from '../art/uv';
import { Builder, PROJECTED, box, cyl, lathe, poly, rbox, strut, v3, type PropParts } from './propKit';
import { firWhorl, whorlSnow } from './firGeometry';

/**
 * CHRISTMAS VILLAGE prop kit (world/cities/christmas.ts): sweets and trinkets, the market and
 * street props, snowmen and sculptures, the sleigh and carousel, cottages, Santa's workshop, the
 * clock tower and the Giant Christmas Tree. Same contract as props.ts / halloweenProps.ts:
 * real-world metres, pivot on the ground at the footprint centre, forward = −Z, one geometry per
 * material role.
 *
 * Colour discipline: every model carries ONE tinted role (its per-instance variant colour);
 * everything else uses untinted roles (snow, fir, gold, gingerbread, ice, festiveRed, wood,
 * stone, bone…). Bulbs, lit windows and the star fold into the shared 'lamps' draw call.
 * Snow is modelled, not painted: caps on roofs and ledges are their own slabs with rounded
 * edges and icicles, so silhouettes read as "snowed on" from the gameplay camera.
 */
type Factory = (t: ObjectType, seed: number) => PropParts;
type Vec = THREE.Vector3;
type Adder = Pick<Builder, 'add'>;
const Q = Math.PI / 2;
const TAU = Math.PI * 2;

// ── Geometry helpers ─────────────────────────────────────────────────────────
const ell = (rx: number, ry: number, rz: number, ws = 12, hs = 8) => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz);

/** Tapered cylinder from a (radius ra) to b (radius rb). */
function taper(a: Vec, b: Vec, ra: number, rb: number, seg = 8): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(rb, ra, dir.length(), seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/** Limb: tapered cylinder with ball joints at both ends. */
function limb(b: Adder, role: Role, a: Vec, c: Vec, ra: number, rc: number, seg = 8): void {
  b.add(role, taper(a, c, ra, rc, seg));
  const rings = Math.max(4, Math.round(seg * 0.6));
  b.add(role, new THREE.SphereGeometry(ra, seg, rings), a.x, a.y, a.z);
  b.add(role, new THREE.SphereGeometry(rc, seg, rings), c.x, c.y, c.z);
}

/** Shape (x right, y up) extruded through Z, centred on its depth. */
function slab(shape: THREE.Shape, depth: number, bevel = 0, curveSegments = 6): THREE.BufferGeometry {
  const core = Math.max(0.001, depth - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, { depth: core, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 2, curveSegments });
  return g.translate(0, 0, -core / 2);
}

/** Flat shape (x, z plan) extruded upward from y0 by h, lying on the ground. */
function flatSlab(shape: THREE.Shape, y0: number, h: number, bevel = 0, curveSegments = 6): THREE.BufferGeometry {
  return slab(shape, h, bevel, curveSegments).rotateX(-Q).translate(0, y0 + h / 2, 0);
}

/** Weld and smooth-shade (organic forms). */
function smooth(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-5);
  m.computeVertexNormals();
  return m;
}

/** Gable triangle of base `span` and height `rise`, as a slab facing ±Z. */
function gable(span: number, rise: number, depth: number): THREE.BufferGeometry {
  return slab(poly([[-span / 2, 0], [span / 2, 0], [0, rise]]), depth);
}

/** Regular n-point star outline (x, y), outer radius R, inner r. */
function starShape(R: number, r: number, n = 5, rot = Q): THREE.Shape {
  const pts: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n;
    const k = i % 2 ? r : R;
    pts.push([Math.cos(a) * k, Math.sin(a) * k]);
  }
  return poly(pts);
}

/** Deterministic hash in [0, 1). */
const hash = (i: number, s = 0) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Soft lumpy snowball: an icosphere nudged by a deterministic ripple, base flattened. */
function lump(rx: number, ry: number, rz: number, detail: number, seed: number, flatBase = true): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-5);
  const p = m.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 + 0.045 * Math.sin(x * 5.1 + seed) * Math.sin(y * 4.3 + seed * 2) + 0.03 * Math.sin(z * 7.7 + y * 3.1 + seed);
    let yy = y * ry * k;
    if (flatBase && yy < -ry * 0.82) yy = -ry * 0.82 - (yy + ry * 0.82) * 0.15;
    p.setXYZ(i, x * rx * k, yy, z * rz * k);
  }
  m.computeVertexNormals();
  return m;
}

/**
 * Snow cap on a pitched roof plane: a soft slab that overhangs the eave a little and droops at
 * its lower edge, with icicles hanging off it. `run` = eave-to-ridge length on the slope.
 * Authored with the eave along X at z = 0 running up-slope toward −z, then tilted by `pitch`.
 */
function roofSnow(b: Adder, len: number, run: number, thick: number, pitch: number, x: number, y: number, z: number, ry: number, icicles: number, seed: number): void {
  const g = rbox(len, thick, run, Math.min(thick * 0.45, 0.12), 2).translate(0, thick / 2, -run / 2);
  // Lower edge rolls over the eave (a lip), upper surface gets gentle drifts.
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i);
    const vz = p.getZ(i);
    const vy = p.getY(i);
    const edge = Math.max(0, 1 + vz / (thick * 2.5)); // 1 at the eave → 0 a little up-slope
    const drift = vy > thick * 0.5 ? thick * 0.35 * Math.sin(vx * 1.3 + seed) * Math.sin(vz * 0.9 + seed * 0.7) : 0;
    p.setY(i, vy - edge * thick * 0.35 + drift);
  }
  g.computeVertexNormals();
  g.rotateX(-pitch).rotateY(ry).translate(x, y, z); // callers pass −pitch: the slab climbs from the eave
  b.add('snow', g);
  // Icicles under the eave.
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  for (let i = 0; i < icicles; i++) {
    const t = (i + 0.5) / icicles - 0.5 + (hash(i, seed) - 0.5) * (0.6 / icicles);
    const lx = t * len * 0.96;
    const hh = 0.12 + hash(i, seed + 3) * 0.32;
    const r = 0.02 + hash(i, seed + 5) * 0.025;
    b.add('ice', new THREE.ConeGeometry(r, hh, 5).rotateX(Math.PI), x + lx * c, y - hh / 2 + 0.02, z - lx * s);
  }
}

/** A string of bulbs between two points with a catenary sag (beads; the wire is too thin to draw). */
function bulbString(b: Adder, a: Vec, c: Vec, sag: number, n: number, r: number, roles: Role[] = ['fairyGlow']): void {
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = a.clone().lerp(c, t);
    p.y -= sag * 4 * t * (1 - t);
    b.add(roles[i % roles.length], new THREE.SphereGeometry(r, 5, 3), p.x, p.y - r * 0.6, p.z);
  }
}

/**
 * Tube along `curve` with helical stripes (candy canes, barber-pole garlands): the core in
 * `base`, `stripes` thin bands spiralling around it in `stripe`.
 */
function stripedTube(b: Adder, curve: THREE.Curve<Vec>, r: number, base: Role, stripe: Role, stripes: number, turns: number, seg: number, radial = 10, stripeRadial = 6, stripeSeg = seg * 2): void {
  b.add(base, new THREE.TubeGeometry(curve, seg, r, radial, false));
  const frames = curve.computeFrenetFrames(stripeSeg, false);
  for (let k = 0; k < stripes; k++) {
    const pts: Vec[] = [];
    for (let i = 0; i <= stripeSeg; i++) {
      const t = i / stripeSeg;
      const a = (k / stripes) * TAU + t * turns * TAU;
      const p = curve.getPointAt(t);
      const n = frames.normals[i];
      const bn = frames.binormals[i];
      pts.push(p.add(n.clone().multiplyScalar(Math.cos(a) * r * 0.86)).add(bn.clone().multiplyScalar(Math.sin(a) * r * 0.86)));
    }
    b.add(stripe, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), stripeSeg, r * 0.27, stripeRadial, false)); // sunk in: a painted band, not a coil
  }
}

/** Candy-cane centre line: a straight shaft from `base` up `len` (along `up`), then a hook of radius R toward `hook`. */
function canePath(base: Vec, up: Vec, hook: Vec, len: number, R: number): THREE.Curve<Vec> {
  const path = new THREE.CurvePath<Vec>();
  const top = base.clone().addScaledVector(up, len);
  path.add(new THREE.LineCurve3(base.clone(), top));
  const c = top.clone().addScaledVector(hook, R);
  const pts: Vec[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 1.05;
    pts.push(c.clone().addScaledVector(hook, -Math.cos(a) * R).addScaledVector(up, Math.sin(a) * R));
  }
  path.add(new THREE.CatmullRomCurve3(pts));
  return path;
}

/**
 * A fir: stacked whorls from `y0` to `y0 + H`, bottom radius R. Baubles, bulbs and tinsel are
 * added by the caller. Returns the whorl list (bottom radius, top radius, base y) for decoration.
 */
function firStack(b: Adder, R: number, H: number, y0: number, whorls: number, seg: number, seed: number, snow = true, topRatio = 0, skirt = 0): { rb: number; rt: number; y: number; h: number }[] {
  const out: { rb: number; rt: number; y: number; h: number }[] = [];
  // Overall silhouette: radius falls from R at the base to R·topRatio at the top (0 = a point).
  const at = (f: number) => R * (1 - f * (1 - topRatio) * (topRatio > 0 ? 1 : 0.86));
  for (let k = 0; k < whorls; k++) {
    const t0 = k / whorls;
    const t1 = (k + 1) / whorls;
    const y = y0 + H * t0 * 0.92;
    const h = H * (t1 - t0) * 1.35;
    const rb = at(t0);
    const rt = Math.max(R * 0.04, at(t1)) * 0.55;
    // A skirted whorl hangs in a few big bough lobes the lathe can resolve (≥ 3 segments each);
    // more tips than seg / 2 alias into a smooth, plate-like rim.
    const tips = skirt > 0 ? Math.min(Math.round(5 + rb * 0.6), Math.floor(seg / 3)) : Math.round(9 + rb * 2.2);
    const droop = h * (0.12 + 0.2 * skirt);
    b.add('fir', firWhorl(rb, rt, h, y, seg, tips, droop, seed + k * 1.7, skirt));
    if (snow) b.add('snow', whorlSnow(rb, rt, h, y, seg, tips, droop, seed + k * 1.7));
    out.push({ rb, rt, y, h });
  }
  return out;
}

/** A point on a whorl's outer slope at angle a and height fraction f (0 = edge, 1 = top). */
function onWhorl(w: { rb: number; rt: number; y: number; h: number }, a: number, f: number, out = 1.0): Vec {
  const r = (w.rb + (w.rt - w.rb) * f) * out;
  return v3(Math.cos(a) * r, w.y + w.h * (0.06 + f * 0.9), Math.sin(a) * r);
}

/** Re-texture box-projected roles after a model was resized. */
function reproject(parts: PropParts): PropParts {
  for (const [role, g] of Object.entries(parts) as [Role, THREE.BufferGeometry][]) {
    const out = PROJECTED.has(role) ? boxProjectUV(g) : g;
    out.computeBoundingSphere();
    parts[role] = out;
  }
  return parts;
}

/** A version of an authored prop at another size: built at the base size, scaled to the type's size. */
function scaledFrom(base: Factory, baseSize: [number, number, number]): Factory {
  return (t, seed) => {
    if (t.size[0] === baseSize[0] && t.size[1] === baseSize[1] && t.size[2] === baseSize[2]) return base(t, seed);
    const parts = base({ ...t, size: baseSize }, seed);
    const [sx, sy, sz] = [t.size[0] / baseSize[0], t.size[1] / baseSize[1], t.size[2] / baseSize[2]];
    for (const g of Object.values(parts)) g?.scale(sx, sy, sz);
    return reproject(parts);
  };
}

// ── Class 0–2: sweets and small finds ────────────────────────────────────────
function peppermint(t: ObjectType): PropParts {
  const [W, H] = t.size; // pinwheel mint in a twist wrapper, lying flat
  const b = new Builder();
  const r = W * 0.36;
  b.add('snow', cyl(r, r, H * 0.8, 14), 0, H * 0.45, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const wedge = poly([[0, 0], [Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98], [Math.cos(a + 0.42) * r * 0.98, Math.sin(a + 0.42) * r * 0.98]]);
    b.add('glossyPlastic', flatSlab(wedge, H * 0.05, H * 0.82));
  }
  for (const s of [-1, 1]) b.add('clearGlass', new THREE.ConeGeometry(H * 0.45, W * 0.16, 6), s * (r + W * 0.06), H * 0.45, 0, 0, 0, s * Q);
  return b.build();
}

function jingleBell(t: ObjectType): PropParts {
  const [W, H] = t.size;
  const b = new Builder();
  const r = W / 2;
  b.add('aluminium', new THREE.SphereGeometry(r, 9, 6), 0, r, 0);
  b.add('darkTrim', box(r * 1.5, r * 0.12, r * 0.25), 0, r * 0.55, -r * 0.78, 0.6);
  b.add('aluminium', new THREE.TorusGeometry(r * 0.32, r * 0.09, 3, 8), 0, H - r * 0.35, 0);
  return b.build();
}

function starCookie(t: ObjectType): PropParts {
  const [W, H] = t.size; // shortbread star with a coloured icing star on top
  const b = new Builder();
  const R = W / 2;
  b.add('gingerbread', flatSlab(starShape(R, R * 0.5), 0, H * 0.7, H * 0.18, 1));
  b.add('glossyPlastic', flatSlab(starShape(R * 0.78, R * 0.4), H * 0.68, H * 0.3));
  for (let i = 0; i < 5; i++) {
    const a = Q + (i / 5) * TAU + 0.6;
    b.add('snow', new THREE.SphereGeometry(H * 0.18, 4, 3), Math.cos(a) * R * 0.22, H * 1.0, -Math.sin(a) * R * 0.22);
  }
  return b.build();
}

function candyCane(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // lying on its side, hook toward +X at the −Z end
  const b = new Builder();
  const r = H / 2;
  const R = (W - 2 * r) / 2;
  const path = canePath(v3(-W / 2 + r, r, D / 2 - r), v3(0, 0, -1), v3(1, 0, 0), D - 2 * r - R, R);
  stripedTube(b, path, r, 'snow', 'glossyPlastic', 2, 5, 10, 5, 3, 16); // many on the map: ~300 tris
  return b.build();
}

function ornament(t: ObjectType): PropParts {
  const [W, H] = t.size;
  const b = new Builder();
  const r = W / 2;
  b.add('carPaint', new THREE.SphereGeometry(r, 12, 8), 0, r, 0);
  b.add('gold', cyl(r * 0.28, r * 0.3, r * 0.3, 8), 0, r * 2.05, 0);
  b.add('gold', new THREE.TorusGeometry(r * 0.16, r * 0.035, 3, 8), 0, H - r * 0.16, 0);
  return b.build();
}

/** Gingerbread-man outline (x across, y head-up), unit height 1. */
const GINGER: [number, number][] = [
  [0, 0.5], [0.09, 0.49], [0.14, 0.43], [0.13, 0.36], [0.08, 0.31], [0.32, 0.26], [0.36, 0.2], [0.32, 0.14],
  [0.14, 0.14], [0.16, -0.06], [0.3, -0.38], [0.27, -0.47], [0.18, -0.47], [0.0, -0.18],
];
const gingerShape = (k: number) => poly([...GINGER, ...GINGER.slice(1, -1).reverse().map(([x, y]) => [-x, y] as [number, number])].map(([x, y]) => [x * k, y * k]));

function gingerbreadMan(t: ObjectType): PropParts {
  const [, H, D] = t.size; // lying on its back, head toward −Z
  const b = new Builder();
  b.add('gingerbread', flatSlab(gingerShape(D), 0, H * 0.75, H * 0.2, 3));
  // Icing: eyes, smile, cuffs; coloured buttons.
  const top = H * 0.78;
  for (const s of [-1, 1]) b.add('snow', new THREE.SphereGeometry(D * 0.022, 5, 3), s * D * 0.04, top, -D * 0.41);
  b.add('snow', new THREE.TorusGeometry(D * 0.05, D * 0.012, 3, 8, Math.PI).rotateX(-Q), 0, top, -D * 0.37);
  for (const [x, y] of [[0.3, 0.2], [-0.3, 0.2], [0.24, -0.4], [-0.24, -0.4]] as const) b.add('snow', box(D * 0.12, H * 0.25, D * 0.02), x * D, top, -y * D, 0, x > 0 === y > 0 ? 0.5 : -0.5, 0);
  for (const y of [0.2, 0.08, -0.04]) b.add('glossyPlastic', new THREE.SphereGeometry(D * 0.03, 6, 4).scale(1, 0.6, 1), 0, top, -y * D);
  return b.build();
}

function mitten(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // knitted mitten lying flat, cuff toward +Z
  const b = new Builder();
  const s = new THREE.Shape();
  s.moveTo(-W * 0.32, D * 0.22);
  s.lineTo(-W * 0.34, -D * 0.12);
  s.quadraticCurveTo(-W * 0.36, -D * 0.48, 0, -D * 0.48);
  s.quadraticCurveTo(W * 0.3, -D * 0.48, W * 0.3, -D * 0.16);
  s.lineTo(W * 0.32, -D * 0.06);
  s.quadraticCurveTo(W * 0.52, -D * 0.12, W * 0.48, D * 0.0);
  s.lineTo(W * 0.3, D * 0.1);
  s.lineTo(W * 0.3, D * 0.22);
  s.closePath();
  b.add('fabric', smooth(flatSlab(s, 0, H * 0.8, H * 0.35, 8)));
  b.add('snow', rbox(W * 0.72, H * 0.95, D * 0.14, H * 0.4), -W * 0.02, H * 0.48, D * 0.28);
  for (const x of [-0.12, 0.08]) b.add('snow', box(W * 0.06, H * 0.1, W * 0.06), x * W, H * 0.82, -D * 0.12, 0, 0.785, 0); // knit motif
  return b.build();
}

function snowGlobe(t: ObjectType): PropParts {
  const [W, H] = t.size;
  const b = new Builder();
  const r = W * 0.42;
  const base = H - 2 * r + 0.006;
  b.add('paint', lathe([[0.001, 0], [W / 2, 0], [W / 2, base * 0.3], [W * 0.42, base * 0.7], [W * 0.4, base], [0.001, base]], 12));
  b.add('snow', cyl(r * 0.85, r * 0.9, r * 0.25, 10), 0, base + r * 0.12, 0);
  b.add('fir', new THREE.ConeGeometry(r * 0.32, r * 0.9, 6), 0, base + r * 0.7, 0);
  b.add('starGlow', new THREE.SphereGeometry(r * 0.06, 5, 3), 0, base + r * 1.17, 0);
  b.add('clearGlass', new THREE.SphereGeometry(r, 12, 7, 0, TAU, 0, Math.PI * 0.86), 0, base + r * 0.94, 0);
  return b.build();
}

function stocking(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // Christmas stocking lying flat, cuff at −Z, toe to +X
  const b = new Builder();
  const s = new THREE.Shape();
  s.moveTo(-W * 0.32, -D * 0.34);
  s.lineTo(-W * 0.3, D * 0.18);
  s.quadraticCurveTo(-W * 0.28, D * 0.48, W * 0.08, D * 0.47);
  s.lineTo(W * 0.4, D * 0.44);
  s.quadraticCurveTo(W * 0.52, D * 0.3, W * 0.36, D * 0.2);
  s.lineTo(W * 0.12, D * 0.12);
  s.lineTo(W * 0.14, -D * 0.34);
  s.closePath();
  const flip = (g: THREE.BufferGeometry) => g.scale(1, 1, -1);
  b.add('fabric', flip(smooth(flatSlab(s, 0, H * 0.75, H * 0.3, 8))));
  b.add('snow', rbox(W * 0.6, H * 0.95, D * 0.2, H * 0.4), -W * 0.09, H * 0.47, -D * 0.4);
  b.add('snow', ell(W * 0.13, H * 0.34, D * 0.09, 8, 4), W * 0.36, H * 0.55, -D * 0.38); // toe patch
  b.add('snow', ell(W * 0.13, H * 0.34, D * 0.08, 8, 4), -W * 0.2, H * 0.55, -D * 0.32 + D * 0.62); // heel
  b.add('gold', new THREE.SphereGeometry(H * 0.32, 8, 5), W * 0.22, H * 0.7, -D * 0.4);
  return b.build();
}

/** Gift wrap with crossed ribbons and a bow. Scales from a 30 cm present to a 3 m giant gift. */
function giftParts(b: Adder, w: number, h: number, d: number, wrap: Role, ribbon: Role, x = 0, y = 0, z = 0, yaw = 0): void {
  const put = (role: Role, g: THREE.BufferGeometry) => b.add(role, g.rotateY(yaw), x, y, z);
  const e = Math.min(w, d) * 0.02;
  const small = Math.max(w, d) < 1; // hundreds of these on the map: plain boxes, light bows
  put(wrap, (small ? box(w, h, d) : rbox(w, h, d, Math.min(w, h, d) * 0.04)).translate(0, h / 2, 0));
  const rw = Math.min(w, d) * 0.14;
  put(ribbon, box(rw, h + e * 2, d + e * 2).translate(0, h / 2, 0));
  put(ribbon, box(w + e * 2, h + e * 2, rw).translate(0, h / 2, 0));
  // Bow: two looped tori and a knot; trailing tails.
  const bs = Math.min(w, d) * 0.22;
  for (const s of [-1, 1]) put(ribbon, new THREE.TorusGeometry(bs * 0.55, bs * 0.16, small ? 3 : 6, small ? 8 : 14).scale(1, 0.62, 1).rotateZ(s * 0.5).translate(s * bs * 0.5, h + bs * 0.32, 0));
  put(ribbon, ell(bs * 0.28, bs * 0.22, bs * 0.28, small ? 5 : 8, small ? 3 : 5).translate(0, h + bs * 0.12, 0));
  if (!small) for (const s of [-1, 1]) put(ribbon, box(rw * 0.8, e, bs * 0.9).translate(s * bs * 0.25, h + e, s * bs * 0.4).rotateY(s * 0.3));
}

function giftBox(t: ObjectType): PropParts {
  const [W, H, D] = t.size;
  const b = new Builder();
  const big = W > 1.5;
  giftParts(b, W * 0.94, H * 0.8, D * 0.94, 'glossyPlastic', 'gold');
  if (big) {
    // A drift banked against one side and a cap of snow on the lid edge.
    b.add('snow', lump(W * 0.32, H * 0.18, D * 0.18, 2, 3), -W * 0.32, H * 0.05, D * 0.45);
    b.add('snow', lump(W * 0.2, H * 0.06, D * 0.22, 2, 5), W * 0.2, H * 0.8, D * 0.2);
  }
  return b.build();
}

function snowball(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // a rolled snowball with its track and a few crumbs
  const b = new Builder();
  b.add('snow', lump(W * 0.46, H * 0.5, D * 0.46, 2, 1.3), 0, H * 0.48, 0);
  b.add('snow', lump(0.05, 0.035, 0.05, 1, 4), W * 0.45, 0.02, W * 0.2);
  b.add('snow', lump(0.04, 0.03, 0.035, 1, 7), -W * 0.38, 0.015, W * 0.35);
  return b.build();
}

/**
 * Nutcracker soldier, built at a nominal 1 m: busby with gold band and plume, ivory face with a
 * big white beard and hinged jaw, lacquered tinted tunic with gold epaulettes and belt, white
 * trousers, black boots, round plinth. Scaled to the type's size (small toy → 10 m giant).
 */
function nutcrackerNominal(lo: boolean): PropParts {
  const b = new Builder();
  /** Segment count: the 42 cm toys are numerous, so they get ~half the segments of the guards. */
  const sg = (n: number) => (lo ? Math.max(3, Math.round(n * 0.5)) : n);
  const coat = 'glossyPlastic' as const;
  b.add('wood', lathe([[0.001, 0], [0.2, 0], [0.21, 0.03], [0.19, 0.06], [0.001, 0.065]], sg(20)));
  b.add('gold', new THREE.TorusGeometry(0.2, 0.008, sg(4), sg(24)).rotateX(Q), 0, 0.03, 0);
  // Boots and legs.
  for (const s of [-1, 1]) {
    b.add('darkTrim', rbox(0.09, 0.14, 0.15, 0.03), s * 0.055, 0.135, -0.015);
    b.add('bone', cyl(0.04, 0.042, 0.18, sg(10)), s * 0.055, 0.29, 0);
  }
  // Tunic: flared skirt, chest, belt, buttons, epaulettes, arms.
  b.add(coat, lathe([[0.001, 0.37], [0.13, 0.37], [0.115, 0.46], [0.11, 0.62], [0.12, 0.67], [0.001, 0.68]], sg(18)));
  b.add('darkTrim', cyl(0.117, 0.117, 0.035, sg(18)), 0, 0.45, 0);
  b.add('gold', box(0.045, 0.04, 0.02), 0, 0.45, -0.115);
  for (let i = 0; i < 3; i++) b.add('gold', new THREE.SphereGeometry(0.01, sg(5), sg(3)), 0, 0.5 + i * 0.05, -0.113);
  b.add('gold', box(0.016, 0.2, 0.012), -0.035, 0.57, -0.108);
  b.add('gold', box(0.016, 0.2, 0.012), 0.035, 0.57, -0.108);
  for (const s of [-1, 1]) {
    b.add('gold', ell(0.055, 0.02, 0.05, sg(10), sg(4)), s * 0.125, 0.665, 0);
    for (let k = 0; k < 5; k++) b.add('gold', cyl(0.004, 0.004, 0.035, sg(3)), s * (0.1 + k * 0.012), 0.64, -0.03 + k * 0.012);
    limb(b, coat, v3(s * 0.13, 0.65, 0), v3(s * 0.155, 0.5, -0.03), 0.034, 0.03, sg(8));
    b.add('bone', new THREE.SphereGeometry(0.03, sg(8), sg(5)), s * 0.158, 0.47, -0.035);
  }
  b.add('darkTrim', cyl(0.006, 0.006, 0.42, sg(5)), 0.16, 0.58, -0.06, 0.12, 0, -0.06); // sabre
  b.add('gold', box(0.05, 0.012, 0.012), 0.16, 0.45, -0.075);
  // Head: face, jaw, beard, nose, eyes, hair.
  b.add('bone', cyl(0.085, 0.088, 0.14, sg(16)), 0, 0.76, 0);
  b.add('bone', rbox(0.15, 0.05, 0.15, 0.02), 0, 0.685, -0.01);
  b.add('snow', ell(0.095, 0.075, 0.06, sg(12), sg(6)), 0, 0.71, -0.06);
  b.add('snow', ell(0.07, 0.022, 0.03, sg(8), sg(4)), 0, 0.765, -0.085); // moustache
  b.add('festiveRed', ell(0.016, 0.02, 0.02, sg(6), sg(4)), 0, 0.785, -0.09);
  for (const s of [-1, 1]) {
    b.add('darkTrim', ell(0.011, 0.014, 0.006, sg(6), sg(4)), s * 0.032, 0.81, -0.083);
    b.add('snow', ell(0.03, 0.06, 0.05, sg(8), sg(5)), s * 0.085, 0.77, 0.01);
    b.add('festiveRed', new THREE.SphereGeometry(0.014, sg(6), sg(4)), s * 0.05, 0.775, -0.078);
  }
  // Busby: tall black hat, gold band and badge, red plume.
  b.add('darkTrim', lathe([[0.001, 0.82], [0.095, 0.82], [0.1, 0.9], [0.098, 1.0], [0.085, 1.03], [0.001, 1.035]], sg(16)));
  b.add('gold', cyl(0.098, 0.098, 0.03, sg(16)), 0, 0.84, 0);
  b.add('gold', flatSlab(starShape(0.032, 0.015), 0, 0.006).rotateX(Q).translate(0, 0.93, -0.098));
  b.add('festiveRed', ell(0.022, 0.06, 0.022, sg(8), sg(5)), 0.05, 1.0, -0.06, 0, 0, -0.25);
  return b.build();
}

function nutcracker(t: ObjectType): PropParts {
  const parts = nutcrackerNominal(t.size[1] < 1);
  const [W, H, D] = t.size;
  const k = H / 1.035;
  const sx = W / (0.42 * k);
  const sz = D / (0.42 * k);
  for (const g of Object.values(parts)) g?.scale(k * Math.min(1.25, sx), k, k * Math.min(1.25, sz));
  return reproject(parts);
}

function handLantern(t: ObjectType): PropParts {
  const [W, H] = t.size; // iron candle lantern
  const b = new Builder();
  const w = W * 0.72;
  b.add('paint', rbox(w + 0.02, 0.03, w + 0.02, 0.008), 0, 0.015, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('paint', box(0.014, H * 0.55, 0.014), (sx * w) / 2, 0.03 + H * 0.275, (sz * w) / 2);
  b.add('clearGlass', box(w - 0.01, H * 0.54, w - 0.01), 0, 0.03 + H * 0.27, 0);
  b.add('bone', cyl(0.018, 0.018, 0.08, 8), 0, 0.07, 0);
  b.add('fairyGlow', ell(0.012, 0.03, 0.012, 6, 4), 0, 0.14, 0);
  b.add('paint', new THREE.ConeGeometry(w * 0.78, H * 0.18, 4).rotateY(Math.PI / 4), 0, 0.03 + H * 0.55 + H * 0.09, 0);
  b.add('paint', new THREE.TorusGeometry(0.035, 0.007, 4, 10), 0, H - 0.04, 0);
  b.add('snow', ell(w * 0.42, 0.012, w * 0.42, 8, 3), 0, 0.03 + H * 0.6, 0);
  return b.build();
}

// ── Class 3–4: street and market props ───────────────────────────────────────
/**
 * Snowman at nominal 1.5 m: three packed snowballs, coal eyes and buttons, carrot nose, stick
 * arms, a tinted knitted scarf and a top hat with a holly sprig. Scaled to 3.4 m and 10 m.
 */
function snowmanNominal(seed: number): PropParts {
  const b = new Builder();
  b.add('snow', lump(0.33, 0.3, 0.31, 3, seed), 0, 0.27, 0);
  b.add('snow', lump(0.24, 0.23, 0.23, 3, seed + 2), 0, 0.73, 0);
  b.add('snow', lump(0.165, 0.16, 0.16, 3, seed + 4), 0, 1.1, 0);
  // A ring of trodden snow at the base.
  b.add('snow', lump(0.42, 0.06, 0.4, 2, seed + 6), 0, 0.02, 0);
  for (const s of [-1, 1]) b.add('darkTrim', new THREE.SphereGeometry(0.017, 6, 4), s * 0.055, 1.15, -0.148);
  for (let i = 0; i < 5; i++) {
    const a = -0.65 + i * 0.32;
    b.add('darkTrim', new THREE.SphereGeometry(0.011, 5, 3), Math.sin(a) * 0.1, 1.05 - Math.cos(a) * 0.035 + 0.01, -0.152 + Math.abs(Math.sin(a)) * 0.03);
  }
  for (const y of [0.64, 0.76, 0.88]) b.add('darkTrim', new THREE.SphereGeometry(0.022, 6, 4), 0, y, -Math.sqrt(Math.max(0, 0.24 * 0.24 - (y - 0.73) ** 2)) - 0.005);
  b.add('pumpkin', new THREE.ConeGeometry(0.024, 0.16, 7).rotateX(-Q), 0.0, 1.11, -0.23, 0, 0, 0);
  // Stick arms with forked twigs.
  for (const s of [-1, 1]) {
    const a = v3(s * 0.2, 0.82, 0);
    const c = v3(s * 0.55, 1.02, -0.06);
    b.add('wood', taper(a, c, 0.014, 0.008, 5));
    b.add('wood', taper(c.clone().lerp(a, 0.25), v3(s * 0.52, 1.12, -0.04), 0.007, 0.004, 4));
    b.add('wood', taper(c, v3(s * 0.62, 1.04, -0.02), 0.006, 0.003, 4));
  }
  // Scarf: wrap and a hanging tail with fringe.
  b.add('fabric', new THREE.TorusGeometry(0.15, 0.04, 6, 16).rotateX(Q).scale(1, 1.2, 1), 0, 0.95, 0);
  b.add('fabric', rbox(0.09, 0.3, 0.035, 0.015), 0.09, 0.8, -0.18, 0.15, 0, 0.12);
  b.add('fabric', rbox(0.08, 0.22, 0.035, 0.015), -0.07, 0.84, -0.17, 0.1, 0, -0.25);
  // Top hat.
  b.add('darkTrim', cyl(0.17, 0.17, 0.015, 16), 0, 1.25, 0, 0, 0, 0.08);
  b.add('darkTrim', cyl(0.105, 0.115, 0.22, 16), 0.01, 1.365, 0, 0, 0, 0.08);
  b.add('festiveRed', cyl(0.117, 0.117, 0.035, 16), 0.005, 1.28, 0, 0, 0, 0.08);
  for (let i = 0; i < 3; i++) b.add('festiveRed', new THREE.SphereGeometry(0.014, 5, 3), 0.11 + i * 0.012, 1.29 + (i % 2) * 0.02, -0.06 + i * 0.015);
  for (const s of [-1, 1]) b.add('fir', ell(0.04, 0.008, 0.018, 6, 3), 0.11, 1.3, -0.04 + s * 0.03, 0, s * 0.6, 0);
  return b.build();
}

function snowman(t: ObjectType, seed: number): PropParts {
  const parts = snowmanNominal(seed % 7);
  const [W, H, D] = t.size;
  const k = H / 1.5;
  const sx = W / (0.72 * k);
  const sz = D / (0.62 * k);
  for (const g of Object.values(parts)) g?.scale(k * sx, k, k * sz);
  return reproject(parts);
}

function sled(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // wooden sled on curled steel runners, painted deck, rope pull
  const b = new Builder();
  const hl = D / 2;
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.035);
    const pts = [v3(x, 0.03, hl - 0.06), v3(x, 0.02, 0), v3(x, 0.03, -hl + 0.22), v3(x, 0.12, -hl + 0.04), v3(x, 0.26, -hl + 0.06), v3(x, 0.27, -hl + 0.2), v3(x, 0.2, -hl + 0.22)];
    b.add('steel', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.014, 4));
    for (const z of [-0.25, 0.1, 0.42]) b.add('steel', box(0.02, H * 0.55, 0.03), x, H * 0.33, z * D * 0.75);
  }
  for (let i = 0; i < 5; i++) b.add('paint', box(W, 0.025, D * 0.13), 0, H * 0.62, -hl * 0.55 + i * D * 0.16);
  for (const s of [-1, 1]) b.add('paint', box(0.05, 0.04, D * 0.8), s * (W / 2 - 0.03), H * 0.58, 0.02);
  b.add('straw', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(-W / 2 + 0.04, 0.27, -hl + 0.12), v3(-0.05, 0.12, -hl - 0.05), v3(0.15, 0.01, -hl - 0.02), v3(0.2, 0.01, -hl + 0.3)]), 8, 0.008, 3));
  return b.build();
}

/** A fir wreath ring (torus of needle tufts) with a bow and berries; `r` = ring radius. */
function wreath(b: Adder, r: number, x: number, y: number, z: number, ry = 0, bulbs = 0): void {
  const tube = r * 0.32;
  const put = (role: Role, g: THREE.BufferGeometry, gx: number, gy: number, gz: number) => b.add(role, g.translate(gx, gy, gz).rotateY(ry).translate(x, y, z));
  put('fir', new THREE.TorusGeometry(r, tube, 6, 18), 0, 0, 0);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    put('fir', new THREE.ConeGeometry(tube * 0.7, tube * 1.6, 4).rotateZ(a + 1.3), Math.cos(a) * (r + tube * 0.4), Math.sin(a) * (r + tube * 0.4), -tube * 0.4);
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.3;
    put('festiveRed', new THREE.SphereGeometry(tube * 0.22, 5, 3), Math.cos(a) * r, Math.sin(a) * r, -tube * 0.85);
  }
  for (let i = 0; i < bulbs; i++) {
    const a = (i / bulbs) * TAU + 0.1;
    put('fairyGlow', new THREE.SphereGeometry(tube * 0.16, 4, 3), Math.cos(a) * (r + tube * 0.6), Math.sin(a) * (r + tube * 0.6), -tube * 0.6);
  }
  // Bow at the bottom with tails.
  for (const s of [-1, 1]) put('festiveRed', new THREE.TorusGeometry(tube * 0.6, tube * 0.18, 5, 10).scale(1, 0.6, 0.5).rotateZ(s * 0.4), s * tube * 0.6, -r, -tube * 0.9);
  put('festiveRed', ell(tube * 0.3, tube * 0.25, tube * 0.2, 6, 4), 0, -r, -tube * 1.0);
  for (const s of [-1, 1]) put('festiveRed', box(tube * 0.35, tube * 1.6, tube * 0.08).rotateZ(s * 0.3), s * tube * 0.4, -r - tube * 0.9, -tube * 0.95);
}

function wreathStand(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // wooden easel with a big wreath
  const b = new Builder();
  const top = H - 0.05;
  for (const s of [-1, 1]) b.add('timber', taper(v3(s * W * 0.38, 0, -D * 0.2), v3(s * 0.05, top, -D * 0.05), 0.025, 0.02, 5));
  b.add('timber', taper(v3(0, 0, D * 0.45), v3(0, top - 0.08, -D * 0.02), 0.022, 0.018, 5));
  b.add('timber', box(W * 0.6, 0.035, 0.04), 0, 0.42, -D * 0.17);
  const r = W * 0.34;
  wreath(b, r, 0, 0.45 + r + 0.08, -D * 0.27, 0, 10);
  b.add('snow', ell(W * 0.2, 0.025, 0.06, 8, 3), 0, 0.45 + 2 * r + 0.13 + r * 0.25, -D * 0.27);
  return b.build();
}

function presentStack(t: ObjectType): PropParts {
  const [W, H, D] = t.size;
  const b = new Builder();
  giftParts(b, W * 0.82, H * 0.42, D * 0.8, 'glossyPlastic', 'gold', 0, 0, 0, 0.12);
  giftParts(b, W * 0.58, H * 0.3, D * 0.58, 'festiveRed', 'snow', 0.04, H * 0.42, -0.02, -0.35);
  giftParts(b, W * 0.32, H * 0.16, D * 0.36, 'fir', 'gold', -0.03, H * 0.72, 0.03, 0.5);
  b.add('snow', ell(W * 0.25, 0.03, D * 0.2, 8, 3), W * 0.05, H * 0.42 + 0.01, D * 0.22);
  return b.build();
}

function northPoleMailbox(t: ObjectType): PropParts {
  const [W, H] = t.size; // a pillar post box for letters to Santa, capped with snow
  const b = new Builder();
  const r = W * 0.36;
  b.add('stone', cyl(W * 0.42, W * 0.46, 0.08, 18), 0, 0.04, 0);
  b.add('paint', lathe([[0.001, 0.08], [r * 1.12, 0.08], [r * 1.12, 0.18], [r, 0.22], [r, H * 0.72], [r * 1.14, H * 0.76], [r * 1.12, H * 0.8], [r * 0.95, H * 0.88], [r * 0.5, H * 0.95], [0.001, H * 0.97]], 20));
  b.add('darkTrim', box(r * 1.0, 0.035, 0.04), 0, H * 0.62, -r - 0.005);
  b.add('gold', box(r * 0.9, 0.012, 0.012), 0, H * 0.655, -r - 0.012);
  b.add('gold', rbox(r * 0.9, 0.18, 0.02, 0.01), 0, H * 0.42, -r - 0.005);
  b.add('gold', flatSlab(starShape(0.06, 0.028), 0, 0.01).rotateX(Q).translate(0, H * 0.82, -r * 0.98));
  b.add('snow', lump(r * 1.05, 0.06, r * 1.05, 2, 2), 0, H * 0.96, 0);
  wreath(b, r * 0.4, 0, H * 0.25, -r - 0.03, 0, 0);
  return b.build();
}

function wickerReindeer(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // woven willow reindeer wrapped in warm-white lights, head at −Z
  const b = new Builder();
  void W;
  const S = 'straw' as const;
  const bodyY = 1.0;
  b.add(S, ell(0.24, 0.26, 0.55, 14, 10), 0, bodyY, 0.12);
  b.add(S, taper(v3(0, bodyY + 0.1, -0.32), v3(0, bodyY + 0.55, -0.55), 0.15, 0.1, 10));
  b.add(S, ell(0.1, 0.11, 0.2, 10, 7), 0, bodyY + 0.62, -0.68, -0.35, 0, 0);
  b.add(S, ell(0.06, 0.06, 0.08, 8, 5), 0, bodyY + 0.56, -0.84);
  for (const s of [-1, 1]) {
    b.add(S, new THREE.ConeGeometry(0.035, 0.14, 5).rotateZ(s * 1.1), s * 0.1, bodyY + 0.72, -0.62);
    for (const z of [-0.25, 0.45]) {
      const lift = z < 0 ? 0.05 : 0;
      limb(b, S, v3(s * 0.12, bodyY - 0.08, z), v3(s * 0.13, bodyY - 0.52 + lift, z - 0.04), 0.06, 0.04, 7);
      limb(b, S, v3(s * 0.13, bodyY - 0.52 + lift, z - 0.04), v3(s * 0.12, 0.04, z + 0.02), 0.04, 0.03, 6);
    }
    // Antlers: a main beam and three tines.
    const a0 = v3(s * 0.06, bodyY + 0.72, -0.6);
    const a1 = v3(s * 0.22, bodyY + 1.0, -0.52);
    const a2 = v3(s * 0.3, H - 0.04, -0.62);
    b.add('wood', taper(a0, a1, 0.018, 0.014, 5));
    b.add('wood', taper(a1, a2, 0.014, 0.008, 5));
    b.add('wood', taper(a1, v3(s * 0.16, bodyY + 1.18, -0.68), 0.01, 0.006, 4));
    b.add('wood', taper(a1.clone().lerp(a2, 0.5), v3(s * 0.34, H - 0.18, -0.44), 0.009, 0.005, 4));
    b.add('wood', taper(a0.clone().lerp(a1, 0.5), v3(s * 0.12, bodyY + 0.86, -0.8), 0.009, 0.005, 4));
  }
  b.add(S, new THREE.ConeGeometry(0.06, 0.14, 6).rotateX(-0.6), 0, bodyY + 0.12, 0.66);
  // Light bulbs spiralling around the body and neck (wire-wrapped willow).
  for (let i = 0; i < 36; i++) {
    const tt = i / 36;
    const a = tt * TAU * 5;
    const z = -0.38 + tt * 0.98;
    const ry = 0.25 * Math.sqrt(Math.max(0, 1 - ((z - 0.12) / 0.56) ** 2));
    b.add('fairyGlow', new THREE.SphereGeometry(0.022, 5, 3), Math.cos(a) * (ry * 0.97 + 0.012), bodyY + Math.sin(a) * (ry * 1.05 + 0.012), z);
  }
  b.add('redGlow', new THREE.SphereGeometry(0.035, 6, 4), 0, bodyY + 0.55, -0.9);
  b.add('festiveRed', new THREE.TorusGeometry(0.13, 0.022, 5, 14).rotateX(Q + 0.5), 0, bodyY + 0.36, -0.44);
  b.add('gold', new THREE.SphereGeometry(0.035, 6, 4), 0, bodyY + 0.24, -0.53);
  void D;
  return b.build();
}

function toyTrain(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // giant toy locomotive on a short track, forward −Z
  const b = new Builder();
  const hl = D / 2;
  // Track.
  for (let i = 0; i < 7; i++) b.add('wood', box(W * 1.05, 0.05, 0.14), 0, 0.025, -hl + 0.15 + i * (D - 0.3) / 6);
  for (const s of [-1, 1]) b.add('steel', box(0.05, 0.05, D), s * W * 0.32, 0.07, 0);
  // Chassis, boiler, cab, chimney, dome, cowcatcher.
  b.add('darkTrim', rbox(W * 0.74, 0.14, D * 0.9, 0.03), 0, 0.27, 0.02);
  b.add('paint', cyl(W * 0.3, W * 0.3, D * 0.5, 18).rotateX(Q), 0, 0.58, -hl * 0.32);
  b.add('gold', cyl(W * 0.31, W * 0.31, 0.04, 18).rotateX(Q), 0, 0.58, -hl * 0.06);
  b.add('gold', cyl(W * 0.31, W * 0.31, 0.04, 18).rotateX(Q), 0, 0.58, -hl * 0.6);
  b.add('festiveRed', cyl(W * 0.26, W * 0.3, 0.06, 18).rotateX(Q), 0, 0.58, -hl * 0.82);
  b.add('fairyGlow', cyl(W * 0.08, W * 0.08, 0.03, 10).rotateX(Q), 0, 0.68, -hl * 0.85);
  b.add('darkTrim', lathe([[0.06, 0], [0.07, 0.12], [0.11, 0.26], [0.12, 0.3], [0.001, 0.3]], 12), 0, 0.84, -hl * 0.6);
  b.add('gold', lathe([[0.08, 0], [0.08, 0.06], [0.05, 0.12], [0.001, 0.13]], 12), 0, 0.86, -hl * 0.25);
  b.add('paint', rbox(W * 0.7, H * 0.5, D * 0.3, 0.04), 0, 0.34 + H * 0.25, hl * 0.42);
  b.add('festiveRed', rbox(W * 0.8, 0.07, D * 0.36, 0.03), 0, 0.36 + H * 0.5 + 0.02, hl * 0.42);
  b.add('snow', ell(W * 0.36, 0.05, D * 0.16, 10, 4), 0, 0.36 + H * 0.5 + 0.07, hl * 0.42);
  for (const s of [-1, 1]) b.add('windowGlow', box(0.01, 0.22, 0.28), s * (W * 0.35 + 0.005), 0.36 + H * 0.32, hl * 0.42);
  b.add('festiveRed', slab(poly([[-W * 0.36, 0.32], [W * 0.36, 0.32], [W * 0.1, 0.08], [-W * 0.1, 0.08]]), 0.2).rotateX(-0.6), 0, 0, -hl + 0.12); // cowcatcher
  // Wheels.
  for (const s of [-1, 1])
    for (const [z, r] of [[-hl * 0.55, 0.15], [-hl * 0.1, 0.15], [hl * 0.42, 0.2]] as const) {
      b.add('festiveRed', cyl(r, r, 0.05, 16).rotateZ(Q), s * W * 0.37, 0.07 + r, z);
      b.add('gold', cyl(r * 0.3, r * 0.3, 0.07, 8).rotateZ(Q), s * W * 0.37, 0.07 + r, z);
    }
  for (const s of [-1, 1]) b.add('steel', box(0.03, 0.03, hl * 0.5), s * (W * 0.37 + 0.04), 0.22, -hl * 0.32);
  return b.build();
}

/**
 * Timber market hut (also the skate hut): plank walls, a counter or door front, pitched roof
 * with a heavy snow cap and icicles, a fir garland with warm bulbs under the eave.
 */
function hut(b: Builder, W: number, H: number, D: number, seed: number, front: 'counter' | 'door'): void {
  const wallH = H * 0.58;
  const roofRise = H - wallH - 0.15;
  const fw = W - 0.2;
  const fd = D - 0.3;
  b.add('timber', box(fw + 0.1, 0.12, fd + 0.1), 0, 0.06, 0.05);
  // Back and side walls: vertical planks with battens.
  b.add('timber', box(fw, wallH, 0.08), 0, wallH / 2 + 0.12, fd / 2);
  for (const s of [-1, 1]) b.add('timber', box(0.08, wallH, fd), (s * fw) / 2, wallH / 2 + 0.12, 0);
  for (let i = 0; i <= Math.round(fw / 0.3); i++) b.add('wood', box(0.035, wallH, 0.02), -fw / 2 + i * (fw / Math.round(fw / 0.3)), wallH / 2 + 0.12, fd / 2 + 0.05);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.add('wood', box(0.02, wallH, 0.035), s * (fw / 2 + 0.05), wallH / 2 + 0.12, -fd / 2 + 0.2 + i * ((fd - 0.4) / 3));
  // Corner posts.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('wood', box(0.12, wallH + 0.1, 0.12), (sx * fw) / 2, wallH / 2 + 0.12, (sz * fd) / 2);
  if (front === 'counter') {
    // Counter with goods; a warm lit interior behind; propped shutter overhead.
    b.add('timber', box(fw, wallH * 0.42, 0.1), 0, 0.12 + wallH * 0.21, -fd / 2);
    b.add('wood', box(fw + 0.15, 0.06, 0.42), 0, 0.12 + wallH * 0.44, -fd / 2 - 0.08);
    b.add('windowGlow', box(fw - 0.2, wallH * 0.5, 0.02), 0, 0.12 + wallH * 0.68, fd / 2 - 0.06);
    for (let i = 0; i < 7; i++) {
      const x = -fw / 2 + 0.25 + i * ((fw - 0.5) / 6);
      const kind = i % 3;
      if (kind === 0) b.add('gingerbread', flatSlab(starShape(0.08, 0.04), 0, 0.03).rotateX(Q).translate(x, 0.12 + wallH * 0.47 + 0.09, -fd / 2 - 0.05));
      else if (kind === 1) b.add('festiveRed', new THREE.SphereGeometry(0.06, 8, 5), x, 0.12 + wallH * 0.47 + 0.06, -fd / 2 - 0.08);
      else b.add('gold', new THREE.SphereGeometry(0.05, 8, 5), x, 0.12 + wallH * 0.47 + 0.05, -fd / 2 - 0.12);
    }
    b.add('timber', box(fw + 0.1, 0.05, 0.6), 0, 0.12 + wallH + 0.02, -fd / 2 - 0.27, -0.35, 0, 0);
  } else {
    // Front wall with a door and a serving window.
    const dw = 0.9;
    b.add('timber', box((fw - dw) / 2, wallH, 0.08), -(fw + dw) / 4, wallH / 2 + 0.12, -fd / 2);
    b.add('timber', box((fw - dw) / 2, wallH * 0.35, 0.08), (fw + dw) / 4, wallH * 0.175 + 0.12, -fd / 2);
    b.add('timber', box((fw - dw) / 2, wallH * 0.2, 0.08), (fw + dw) / 4, wallH * 0.9 + 0.12, -fd / 2);
    b.add('windowGlow', box((fw - dw) / 2 - 0.1, wallH * 0.42, 0.03), (fw + dw) / 4, wallH * 0.58 + 0.12, -fd / 2 + 0.02);
    b.add('wood', box((fw - dw) / 2 + 0.1, 0.06, 0.4), (fw + dw) / 4, wallH * 0.36 + 0.12, -fd / 2 - 0.15);
    b.add('festiveRed', box(dw - 0.1, wallH * 0.92, 0.06), 0, wallH * 0.46 + 0.12, -fd / 2 + 0.02);
    b.add('windowGlow', box(dw - 0.5, 0.25, 0.02), 0, wallH * 0.75 + 0.12, -fd / 2 - 0.02);
    b.add('timber', box(dw + 0.1, 0.12, 0.1), 0, wallH + 0.06, -fd / 2);
  }
  // Gables and roof.
  const span = fw + 0.4;
  for (const z of [-fd / 2, fd / 2]) b.add('timber', gable(fw, roofRise, 0.08), 0, wallH + 0.12, z);
  const half = span / 2;
  const slope = Math.hypot(half, roofRise);
  const pitch = Math.atan2(roofRise, half);
  const rd = D + 0.25;
  for (const s of [-1, 1]) {
    b.add('wood', box(slope + 0.1, 0.07, rd), (s * half) / 2, wallH + 0.12 + roofRise / 2, 0.0, 0, 0, -s * pitch);
    // Snow slab along each roof side; the eave runs along Z here.
    const ex = s * (half + 0.04);
    const ey = wallH + 0.12 + 0.03;
    roofSnow(b, rd + 0.1, slope * 0.98, 0.16, -pitch, ex, ey, 0, s * Q, Math.round(rd * 2.5), seed + s * 11);
  }
  b.add('snow', lump(0.2, 0.12, rd * 0.5 + 0.05, 2, seed).scale(1, 1, 1), 0, wallH + 0.12 + roofRise + 0.06, 0);
  // Fir garland with warm bulbs along the front eave, a blank red sign board on the gable.
  const ey = wallH + 0.1;
  const garland = new THREE.CatmullRomCurve3([v3(-half, ey, -rd / 2), v3(-half / 2, ey - 0.18, -rd / 2 - 0.02), v3(0, ey - 0.05, -rd / 2 - 0.02), v3(half / 2, ey - 0.18, -rd / 2 - 0.02), v3(half, ey, -rd / 2)]);
  b.add('fir', new THREE.TubeGeometry(garland, 20, 0.07, 5));
  for (let i = 0; i <= 14; i++) {
    const p = garland.getPointAt(i / 14);
    b.add(i % 4 === 0 ? 'redGlow' : 'fairyGlow', new THREE.SphereGeometry(0.035, 5, 3), p.x, p.y - 0.05, p.z - 0.06);
  }
  b.add('festiveRed', rbox(fw * 0.55, 0.32, 0.05, 0.02), 0, wallH + 0.12 + roofRise * 0.35, -fd / 2 - 0.06);
  b.add('gold', rbox(fw * 0.58, 0.36, 0.03, 0.02), 0, wallH + 0.12 + roofRise * 0.35, -fd / 2 - 0.04);
  b.add('gold', flatSlab(starShape(0.11, 0.05), 0, 0.02).rotateX(Q).translate(0, wallH + 0.12 + roofRise * 0.35, -fd / 2 - 0.09));
}

function marketStall(t: ObjectType, seed: number): PropParts {
  const [W, H, D] = t.size;
  const b = new Builder();
  hut(b, W, H, D, seed, 'counter');
  return b.build();
}

function rinkKiosk(t: ObjectType, seed: number): PropParts {
  const [W, H, D] = t.size;
  const b = new Builder();
  hut(b, W, H, D, seed, 'door');
  // Skates hanging on the side wall.
  for (let i = 0; i < 3; i++) {
    const z = -0.6 + i * 0.6;
    b.add('bone', rbox(0.1, 0.16, 0.26, 0.03), W / 2 - 0.02, 1.45, z);
    b.add('steel', box(0.015, 0.02, 0.32), W / 2 - 0.02, 1.35, z);
  }
  return b.build();
}

function victorianLamp(t: ObjectType): PropParts {
  const [, H] = t.size; // cast-iron gas lamp with a wreath and bow; the lantern burns warm
  const b = new Builder();
  b.add('paint', lathe([[0.001, 0], [0.24, 0], [0.24, 0.1], [0.17, 0.16], [0.15, 0.5], [0.11, 0.56], [0.08, 0.62], [0.001, 0.62]], 12));
  b.add('paint', cyl(0.055, 0.07, H - 1.25, 10), 0, 0.62 + (H - 1.25) / 2, 0);
  for (let i = 0; i < 8; i++) b.add('paint', box(0.012, H - 1.4, 0.012), Math.cos((i / 8) * TAU) * 0.066, 0.7 + (H - 1.4) / 2, Math.sin((i / 8) * TAU) * 0.066);
  const ly = H - 0.63;
  b.add('paint', lathe([[0.04, 0], [0.12, 0.05], [0.13, 0.1], [0.001, 0.1]], 10), 0, ly - 0.1, 0);
  b.add('paint', box(0.46, 0.035, 0.035), 0, ly - 0.32, 0); // ladder bar
  for (const s of [-1, 1]) b.add('paint', new THREE.SphereGeometry(0.03, 6, 4), s * 0.23, ly - 0.32, 0);
  // Lantern: tapered glass box, warm mantle, crown.
  b.add('fairyGlow', new THREE.CylinderGeometry(0.15, 0.1, 0.34, 4, 1).rotateY(Math.PI / 4), 0, ly + 0.17, 0);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i / 4) * TAU;
    b.add('paint', taper(v3(Math.cos(a) * 0.1, ly, Math.sin(a) * 0.1), v3(Math.cos(a) * 0.15, ly + 0.34, Math.sin(a) * 0.15), 0.012, 0.012, 4));
  }
  b.add('paint', new THREE.ConeGeometry(0.24, 0.18, 4).rotateY(Math.PI / 4), 0, ly + 0.43, 0);
  b.add('snow', new THREE.ConeGeometry(0.2, 0.08, 8), 0, ly + 0.5, 0);
  b.add('paint', lathe([[0.03, 0], [0.04, 0.06], [0.001, 0.14]], 8), 0, ly + 0.52, 0);
  wreath(b, 0.17, 0, 2.05, -0.1, 0, 0);
  return b.build();
}

function candyCanePole(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // standing candy cane, hook toward −Z
  const b = new Builder();
  const r = W * 0.36;
  const R = Math.max(r * 1.6, (D - 2 * r) / 2);
  const len = H - R - r - 0.05;
  const giant = H > 4;
  const path = canePath(v3(0, 0, D / 2 - r - 0.02), v3(0, 1, 0), v3(0, 0, -1), len, R);
  stripedTube(b, path, r, 'snow', 'glossyPlastic', giant ? 3 : 2, giant ? 7 : 5, giant ? 40 : 24, giant ? 16 : 10);
  b.add('snow', lump(r * 2.4, r * 0.7, r * 2.4, 2, 3), 0, 0.02, D / 2 - r - 0.02);
  if (giant) b.add('snow', lump(r * 1.3, r * 0.45, R * 0.8, 2, 8), 0, len + R + r * 0.9, D / 2 - r - R);
  return b.build();
}

// ── Class 5 ──────────────────────────────────────────────────────────────────
function iceSculpture(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // a carved snowflake standing on an ice block, lit from below
  const b = new Builder();
  b.add('ice', rbox(W * 0.5, 0.55, D * 0.7, 0.06), 0, 0.275, 0);
  b.add('snow', lump(W * 0.4, 0.12, D * 0.55, 2, 4), 0, 0.03, 0);
  const R = Math.min(W / 2, (H - 0.55) / 2) * 0.98;
  const cy = 0.55 + R;
  const arm = (a: number) => {
    const g = new THREE.Shape();
    const w = R * 0.07;
    g.moveTo(-w, 0);
    g.lineTo(-w, R * 0.92);
    g.lineTo(0, R);
    g.lineTo(w, R * 0.92);
    g.lineTo(w, 0);
    g.closePath();
    b.add('ice', slab(g, D * 0.22, 0.02).rotateZ(a), 0, cy, 0);
    for (const [f, l] of [[0.45, 0.32], [0.72, 0.22]] as const)
      for (const s of [-1, 1]) {
        const br = new THREE.Shape();
        br.moveTo(-w * 0.8, 0);
        br.lineTo(-w * 0.8, R * l);
        br.lineTo(0, R * l + w);
        br.lineTo(w * 0.8, R * l);
        br.lineTo(w * 0.8, 0);
        br.closePath();
        b.add('ice', slab(br, D * 0.18, 0.015).rotateZ(s * 0.9).translate(0, R * f, 0).rotateZ(a), 0, cy, 0);
      }
  };
  for (let i = 0; i < 6; i++) arm((i / 6) * TAU);
  b.add('ice', slab(starShape(R * 0.26, R * 0.16, 6), D * 0.28, 0.02), 0, cy, 0);
  for (const s of [-1, 1]) b.add('blueGlow', ell(0.12, 0.04, 0.08, 8, 4), s * W * 0.15, 0.56, -D * 0.25);
  return b.build();
}

function carouselHorse(t: ObjectType): PropParts {
  const [, H] = t.size; // prancing carousel horse on a gilded pole and a red plinth, head at −Z
  const b = new Builder();
  const P = 'glossyPlastic' as const;
  b.add('festiveRed', lathe([[0.001, 0], [0.62, 0], [0.62, 0.12], [0.54, 0.2], [0.001, 0.2]], 20));
  b.add('gold', new THREE.TorusGeometry(0.6, 0.025, 4, 24).rotateX(Q), 0, 0.12, 0);
  b.add('gold', cyl(0.035, 0.035, H - 0.2, 10), 0, 0.2 + (H - 0.2) / 2, 0);
  for (let i = 0; i < 12; i++) b.add('gold', box(0.012, H - 0.3, 0.012), Math.cos(i) * 0.038, 0.2 + (H - 0.3) / 2, Math.sin(i) * 0.038);
  b.add('gold', new THREE.SphereGeometry(0.07, 10, 6), 0, H - 0.05, 0);
  const y = 1.45;
  b.add(P, smooth(ell(0.2, 0.22, 0.52, 16, 10)), 0, y, 0.05);
  b.add(P, taper(v3(0, y + 0.1, -0.32), v3(0, y + 0.55, -0.58), 0.15, 0.1, 10));
  b.add(P, ell(0.09, 0.11, 0.22, 10, 7), 0, y + 0.6, -0.72, -0.5, 0, 0);
  for (const s of [-1, 1]) {
    b.add(P, new THREE.ConeGeometry(0.03, 0.1, 5), s * 0.05, y + 0.76, -0.6);
    b.add('darkTrim', new THREE.SphereGeometry(0.018, 5, 3), s * 0.075, y + 0.66, -0.72);
    // Front legs raised (prancing), hind legs down.
    limb(b, P, v3(s * 0.1, y - 0.1, -0.3), v3(s * 0.1, y - 0.25, -0.55), 0.06, 0.045, 7);
    limb(b, P, v3(s * 0.1, y - 0.25, -0.55), v3(s * 0.1, y - 0.5, -0.45), 0.045, 0.035, 7);
    b.add('gold', cyl(0.04, 0.045, 0.06, 7), s * 0.1, y - 0.54, -0.44);
    limb(b, P, v3(s * 0.1, y - 0.12, 0.4), v3(s * 0.1, y - 0.45, 0.48), 0.07, 0.05, 7);
    limb(b, P, v3(s * 0.1, y - 0.45, 0.48), v3(s * 0.1, y - 0.85, 0.42), 0.05, 0.035, 7);
    b.add('gold', cyl(0.04, 0.045, 0.06, 7), s * 0.1, y - 0.88, 0.42);
  }
  // Mane, tail, saddle, bridle, garland.
  for (let i = 0; i < 6; i++) b.add('gold', ell(0.03, 0.08, 0.05, 6, 4), 0, y + 0.3 + i * 0.07, -0.36 - i * 0.05, 0.5, 0, 0);
  b.add('gold', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(0, y + 0.1, 0.55), v3(0, y + 0.0, 0.75), v3(0, y - 0.35, 0.78), v3(0, y - 0.55, 0.7)]), 12, 0.05, 6));
  b.add('festiveRed', rbox(0.46, 0.08, 0.42, 0.03), 0, y + 0.2, 0.08);
  b.add('gold', rbox(0.48, 0.03, 0.44, 0.01), 0, y + 0.16, 0.08);
  for (const s of [-1, 1]) b.add('festiveRed', box(0.02, 0.35, 0.3), s * 0.21, y + 0.02, 0.08);
  b.add('festiveRed', new THREE.TorusGeometry(0.1, 0.012, 4, 12).rotateY(Q), 0, y + 0.6, -0.72);
  b.add('fir', new THREE.TorusGeometry(0.16, 0.035, 5, 14).rotateX(Q + 0.6), 0, y + 0.38, -0.42);
  for (let i = 0; i < 5; i++) b.add('festiveRed', new THREE.SphereGeometry(0.018, 5, 3), Math.cos(i * 1.25) * 0.16, y + 0.38 + Math.sin(i * 1.25) * 0.08, -0.42 + Math.sin(i * 1.25) * 0.1);
  return b.build();
}

function gingerbreadHouse(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // built at 2.6 m (the manor is the same model scaled up)
  const b = new Builder();
  const G = 'gingerbread' as const;
  const wallH = H * 0.46;
  const w = W * 0.82;
  const d = D * 0.78;
  b.add('snow', lump(W * 0.5, 0.08, D * 0.5, 2, 2), 0, 0.02, 0);
  b.add(G, rbox(w, wallH, d, 0.04), 0, wallH / 2, 0);
  // Icing at the base and corners.
  b.add('snow', rbox(w + 0.08, 0.08, d + 0.08, 0.04), 0, 0.04, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('snow', cyl(0.045, 0.045, wallH, 6), (sx * w) / 2, wallH / 2, (sz * d) / 2);
  // Roof: two slabs, thick icing on top with drips, gumdrops along the ridge.
  const rise = H - wallH - 0.25;
  const half = w / 2 + 0.18;
  const slope = Math.hypot(half, rise);
  const pitch = Math.atan2(rise, half);
  for (const z of [-d / 2, d / 2]) b.add(G, gable(w, rise, 0.08), 0, wallH, z);
  for (const s of [-1, 1]) {
    b.add(G, rbox(slope, 0.1, d + 0.35, 0.03), (s * half) / 2, wallH + rise / 2, 0, 0, 0, -s * pitch);
    roofSnow(b, d + 0.4, slope * 0.95, 0.09, -pitch, s * (half + 0.02), wallH + 0.06, 0, s * Q, 9, 7 + s);
    // Shingle buttons (tinted candies) in rows on each slope.
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < 5; i++) {
        const u = 0.22 + r * 0.25;
        const z = -d / 2 + 0.15 + i * ((d - 0.3) / 4);
        b.add('glossyPlastic', ell(0.06, 0.03, 0.06, 6, 3).rotateZ(-s * pitch), s * half * (1 - u), wallH + rise * u + 0.1, z);
      }
  }
  for (let i = 0; i < 6; i++) b.add('glossyPlastic', lathe([[0.001, 0], [0.08, 0], [0.075, 0.08], [0.04, 0.13], [0.001, 0.14]], 8), 0, wallH + rise + 0.03, -d / 2 + 0.1 + i * ((d - 0.2) / 5));
  // Door, windows with icing frames and warm light; candy-cane posts by the door; chimney.
  b.add('festiveRed', rbox(0.42, 0.7, 0.05, 0.03), 0, 0.37, -d / 2 - 0.01);
  b.add('snow', new THREE.TorusGeometry(0.22, 0.025, 4, 14, Math.PI), 0, 0.7, -d / 2 - 0.03);
  for (const s of [-1, 1]) {
    b.add('windowGlow', box(0.34, 0.34, 0.02), s * w * 0.3, wallH * 0.58, -d / 2 - 0.01);
    b.add('snow', box(0.42, 0.04, 0.05), s * w * 0.3, wallH * 0.58 + 0.19, -d / 2 - 0.02);
    b.add('snow', box(0.42, 0.04, 0.05), s * w * 0.3, wallH * 0.58 - 0.19, -d / 2 - 0.02);
    b.add('snow', box(0.035, 0.34, 0.05), s * w * 0.3, wallH * 0.58, -d / 2 - 0.02);
    b.add('windowGlow', box(0.02, 0.34, 0.34), s * (w / 2 + 0.01), wallH * 0.58, 0);
    const path = canePath(v3(s * 0.34, 0, -d / 2 - 0.15), v3(0, 1, 0), v3(-s, 0, 0), 0.75, 0.08);
    stripedTube(b, path, 0.035, 'snow', 'festiveRed', 2, 4, 14, 6);
  }
  b.add(G, box(0.3, 0.6, 0.3), w * 0.25, wallH + rise * 0.65, d * 0.22);
  b.add('snow', lump(0.2, 0.06, 0.2, 1, 3), w * 0.25, wallH + rise * 0.65 + 0.32, d * 0.22);
  return b.build();
}

// ── Class 6 ──────────────────────────────────────────────────────────────────
function santaSleigh(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // Santa's sleigh, parked: scrolled red body, gold trim, sack of gifts
  const b = new Builder();
  const hl = D / 2;
  const bw = W * 0.82;
  // Body side profile (z forward = −Z → profile x = −z), extruded across X.
  const s = new THREE.Shape();
  s.moveTo(hl * 0.78, 0.55);
  s.lineTo(-hl * 0.5, 0.55);
  s.quadraticCurveTo(-hl * 0.95, 0.6, -hl * 0.92, 1.2);
  s.quadraticCurveTo(-hl * 0.9, 1.55, -hl * 0.72, 1.5);
  s.quadraticCurveTo(-hl * 0.6, 1.4, -hl * 0.68, 1.22);
  s.quadraticCurveTo(-hl * 0.5, 1.05, -hl * 0.1, 1.1);
  s.lineTo(hl * 0.35, 1.2);
  s.quadraticCurveTo(hl * 0.6, 1.25, hl * 0.62, 1.75);
  s.quadraticCurveTo(hl * 0.66, 2.05, hl * 0.86, 2.0);
  s.quadraticCurveTo(hl * 0.98, 1.4, hl * 0.78, 0.55);
  const side = new THREE.ExtrudeGeometry(s, { depth: bw - 0.12, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2, curveSegments: 10 });
  side.translate(0, 0, -(bw - 0.12) / 2).rotateY(-Q);
  b.add('festiveRed', side);
  // Gold scroll trim along the top edge of both sides, curls at the front and back.
  for (const sx of [-1, 1]) {
    const x = sx * (bw / 2 + 0.01);
    const trim = new THREE.CatmullRomCurve3([v3(x, 0.62, -hl * 0.5), v3(x, 0.7, hl * 0.1), v3(x, 1.08, hl * 0.4), v3(x, 1.7, hl * 0.6), v3(x, 1.95, hl * 0.82)]);
    b.add('gold', new THREE.TubeGeometry(trim, 24, 0.035, 5));
    b.add('gold', new THREE.TorusGeometry(0.16, 0.035, 5, 14, Math.PI * 1.6), x, 1.33, -hl * 0.78, 0, Q, 0);
    b.add('gold', new THREE.TorusGeometry(0.2, 0.035, 5, 14, Math.PI * 1.5), x, 1.08, hl * 0.12, 0, Q, 0.8);
  }
  // Seat (velvet), backrest, blanket.
  b.add('velvet', rbox(bw - 0.2, 0.25, 0.8, 0.08), 0, 1.25, hl * 0.32);
  b.add('velvet', rbox(bw - 0.2, 0.7, 0.2, 0.08), 0, 1.6, hl * 0.6, -0.2, 0, 0);
  b.add('fir', rbox(bw - 0.25, 0.08, 0.9, 0.04), 0, 1.15, -hl * 0.2);
  // Runners: curl up at the front, struts to the body.
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.08);
    const run = new THREE.CatmullRomCurve3([v3(x, 0.08, hl * 0.95), v3(x, 0.05, hl * 0.4), v3(x, 0.05, -hl * 0.6), v3(x, 0.25, -hl * 0.95), v3(x, 0.62, -hl * 0.98), v3(x, 0.72, -hl * 0.8), v3(x, 0.55, -hl * 0.74)]);
    b.add('gold', new THREE.TubeGeometry(run, 36, 0.05, 6));
    for (const z of [-hl * 0.45, 0, hl * 0.5]) b.add('gold', strut(v3(x, 0.08, z), v3(sx * (bw / 2 - 0.05), 0.6, z), 0.03, 6));
  }
  // Sack of gifts and a few presents in the back.
  b.add('fabric', smooth(ell(0.6, 0.55, 0.5, 14, 10)), 0, 1.6, hl * 0.82 - 0.2);
  b.add('fabric', taper(v3(0, 2.05, hl * 0.6), v3(0.05, 2.35, hl * 0.62), 0.18, 0.1, 8));
  b.add('gold', new THREE.TorusGeometry(0.15, 0.03, 4, 10).rotateX(Q), 0.02, 2.18, hl * 0.61);
  giftParts(b, 0.45, 0.35, 0.45, 'festiveRed', 'gold', -0.6, 1.35, hl * 0.78, 0.3);
  giftParts(b, 0.35, 0.3, 0.35, 'fir', 'snow', 0.62, 1.35, hl * 0.72, -0.4);
  giftParts(b, 0.3, 0.25, 0.3, 'snow', 'festiveRed', 0.35, 2.0, hl * 0.86, 0.2);
  // Lantern on the dash and bells on the front scroll.
  b.add('darkTrim', cyl(0.02, 0.02, 0.4, 5), bw / 2 - 0.1, 1.35, -hl * 0.45);
  b.add('fairyGlow', new THREE.CylinderGeometry(0.1, 0.08, 0.2, 6), bw / 2 - 0.1, 1.65, -hl * 0.45);
  b.add('darkTrim', new THREE.ConeGeometry(0.13, 0.1, 6), bw / 2 - 0.1, 1.8, -hl * 0.45);
  for (let i = 0; i < 5; i++) b.add('gold', new THREE.SphereGeometry(0.06, 8, 5), -bw / 2 + 0.2 + i * ((bw - 0.4) / 4), 1.28, -hl * 0.86);
  b.add('snow', lump(0.5, 0.08, 0.9, 2, 3), 0.1, 1.2 + 0.12, -hl * 0.25);
  void H;
  return b.build();
}

function carousel(t: ObjectType): PropParts {
  const [W, H] = t.size; // Christmas carousel: platform, six horses, striped canopy, bulbs, star
  const b = new Builder();
  const R = W / 2;
  b.add('paint', lathe([[0.001, 0], [R, 0], [R, 0.35], [R - 0.05, 0.4], [0.001, 0.4]], 32));
  b.add('timber', cyl(R - 0.08, R - 0.08, 0.04, 32), 0, 0.42, 0);
  b.add('gold', new THREE.TorusGeometry(R, 0.04, 4, 40).rotateX(Q), 0, 0.36, 0);
  for (let i = 0; i < 2; i++) b.add('stone', box(1.0, 0.18, 0.5), 0, 0.09 + i * 0.18 - 0.09, -R - 0.25 + i * 0.25);
  // Centre column with mirrored panels.
  b.add('festiveRed', cyl(0.62, 0.7, H - 1.5, 12), 0, 0.42 + (H - 1.5) / 2, 0);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    b.add('gold', box(0.32, 1.2, 0.03).rotateY(-a + Q), Math.cos(a) * 0.68, 1.9, Math.sin(a) * 0.68);
  }
  // Six horses on gilded poles, at two heights.
  const roofY = H - 1.45;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const r = R * 0.72;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    b.add('gold', cyl(0.035, 0.035, roofY - 0.42, 8), x, 0.42 + (roofY - 0.42) / 2, z);
    const lift = i % 2 ? 0.25 : 0;
    const yaw = -a; // horses run counter-clockwise (tangent)
    const put = (role: Role, g: THREE.BufferGeometry, px: number, py: number, pz: number) => b.add(role, g.translate(px, py, pz).rotateY(yaw), x, 0, z);
    put('bone', smooth(ell(0.15, 0.16, 0.4, 12, 8)), 0, 1.35 + lift, 0);
    put('bone', taper(v3(0, 1.43 + lift, -0.25), v3(0, 1.78 + lift, -0.45), 0.11, 0.08, 8), 0, 0, 0);
    put('bone', ell(0.07, 0.08, 0.17, 8, 6).rotateX(-0.5), 0, 1.82 + lift, -0.55);
    for (const s of [-1, 1]) {
      put('bone', taper(v3(s * 0.08, 1.25 + lift, -0.22), v3(s * 0.08, 0.95 + lift, -0.38), 0.045, 0.03, 6), 0, 0, 0);
      put('bone', taper(v3(s * 0.08, 1.25 + lift, 0.28), v3(s * 0.08, 0.85 + lift, 0.32), 0.05, 0.03, 6), 0, 0, 0);
    }
    put('festiveRed', rbox(0.34, 0.06, 0.32, 0.02), 0, 1.5 + lift, 0.04);
    put('gold', ell(0.03, 0.18, 0.04, 6, 4), 0, 1.65 + lift, -0.3);
    put('gold', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(0, 1.4 + lift, 0.4), v3(0, 1.3 + lift, 0.56), v3(0, 1.05 + lift, 0.56)]), 8, 0.035, 5), 0, 0, 0);
  }
  // Canopy: scalloped valance, striped cone roof (red / cream panels), snow on the roof.
  b.add('festiveRed', cyl(R + 0.2, R + 0.2, 0.5, 32, true), 0, roofY + 0.25, 0);
  b.add('gold', new THREE.TorusGeometry(R + 0.2, 0.05, 4, 40).rotateX(Q), 0, roofY + 0.5, 0);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    b.add('festiveRed', new THREE.CircleGeometry(0.42, 8, 0, Math.PI).rotateZ(Math.PI).rotateY(-a + Q), Math.cos(a) * (R + 0.19), roofY, Math.sin(a) * (R + 0.19));
    b.add(i % 3 === 0 ? 'redGlow' : 'fairyGlow', new THREE.SphereGeometry(0.06, 5, 3), Math.cos(a) * (R + 0.26), roofY + 0.25, Math.sin(a) * (R + 0.26));
  }
  const rr = H - roofY - 0.9;
  for (let i = 0; i < 12; i++) {
    const g = new THREE.ConeGeometry(R + 0.35, rr, 12, 1, true, (i / 12) * TAU, TAU / 12);
    b.add(i % 2 ? 'festiveRed' : 'bone', g, 0, roofY + 0.5 + rr / 2, 0);
  }
  b.add('snow', new THREE.ConeGeometry(R * 0.6, rr * 0.55, 12).translate(0, rr * 0.55 / 2, 0), 0, roofY + 0.5 + rr * 0.47, 0);
  b.add('gold', cyl(0.06, 0.06, 0.5, 6), 0, H - 0.65, 0);
  b.add('starGlow', slab(starShape(0.36, 0.16), 0.12, 0.03), 0, H - 0.3, 0);
  b.add('starGlow', slab(starShape(0.36, 0.16), 0.12, 0.03).rotateY(Q), 0, H - 0.3, 0);
  return b.build();
}

/** Decorated fir (class 6), also the plaza's ring trees. */
function decoratedFir(t: ObjectType, seed: number): PropParts {
  const [W, H] = t.size;
  const b = new Builder();
  const R = W / 2;
  b.add('wood', cyl(0.14, 0.2, 0.8, 8), 0, 0.4, 0);
  b.add('snow', lump(R * 0.75, 0.15, R * 0.75, 2, seed), 0, 0.03, 0);
  const ws = firStack(b, R, H - 0.75, 0.45, 5, 18, seed);
  decorate(b, ws, R, seed, 0.11, 34);
  b.add('starGlow', slab(starShape(0.3, 0.13), 0.1, 0.02), 0, H - 0.3, 0);
  b.add('gold', slab(starShape(0.36, 0.16), 0.06, 0.01), 0, H - 0.3, 0.04);
  return b.build();
}

/** A plain snow-laden fir (class 5): the village's own trees, edible like everything else. */
function firTree(t: ObjectType, seed: number): PropParts {
  const [W, H] = t.size;
  const b = new Builder();
  const R = W / 2;
  b.add('wood', cyl(0.13, 0.2, 0.9, 8), 0, 0.45, 0);
  b.add('snow', lump(R * 0.7, 0.14, R * 0.7, 2, seed), 0, 0.02, 0);
  firStack(b, R, H - 0.5, 0.5, 4, 15, seed + 3);
  return b.build();
}

/** Baubles (tinted), gold and red baubles, a spiral of fairy lights and a little tinsel on a fir stack. */
function decorate(b: Adder, ws: { rb: number; rt: number; y: number; h: number }[], R: number, seed: number, br: number, bulbs: number, tinted: Role | null = 'carPaint'): void {
  let n = 0;
  ws.forEach((w, k) => {
    const count = Math.max(4, Math.round(w.rb * 2.2));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + k * 0.9 + seed;
      const p = onWhorl(w, a, 0.12 + 0.1 * (i % 2), 1.02);
      const role: Role = n % 3 === 0 && tinted ? tinted : n % 3 === 1 ? 'gold' : 'festiveRed';
      const r = br * (0.85 + 0.3 * hash(n, seed));
      b.add(role, new THREE.SphereGeometry(r, 8, 5), p.x, p.y - r * 1.3, p.z);
      n++;
    }
  });
  // Fairy-light spiral from bottom to top.
  const glows: Role[] = ['fairyGlow', 'fairyGlow', 'redGlow', 'fairyGlow', 'blueGlow', 'fairyGlow', 'greenGlow'];
  const top = ws[ws.length - 1];
  const y0 = ws[0].y;
  const y1 = top.y + top.h * 0.8;
  for (let i = 0; i < bulbs; i++) {
    const f = i / bulbs;
    const y = y0 + (y1 - y0) * f;
    const k = Math.min(ws.length - 1, Math.floor(f * ws.length));
    const w = ws[k];
    const local = THREE.MathUtils.clamp((y - w.y) / w.h, 0, 1);
    const a = f * TAU * 4.5 + seed;
    const r = (w.rb + (w.rt - w.rb) * local) * 0.97 + R * 0.01;
    b.add(glows[i % glows.length], new THREE.SphereGeometry(br * 0.35, 5, 3), Math.cos(a) * r, y + w.h * 0.06, Math.sin(a) * r);
  }
}

// ── Class 7: houses ──────────────────────────────────────────────────────────
/**
 * Window: warm glowing pane behind a wooden frame with a cross, a sill with snow, optional
 * shutters. Faces −Z in local space, then turned by `ry` about the house centre.
 */
function windowParts(b: Adder, w: number, h: number, frame: Role, shutters: Role | null, x: number, y: number, z: number, ry: number): void {
  const put = (role: Role, g: THREE.BufferGeometry, px: number, py: number, pz: number) => b.add(role, g.translate(px, py, pz).rotateY(ry).translate(x, y, z));
  put('windowGlow', box(w, h, 0.04), 0, 0, 0.0);
  put(frame, box(w + 0.12, 0.08, 0.1), 0, h / 2 + 0.04, -0.04);
  put(frame, box(w + 0.16, 0.07, 0.2), 0, -h / 2 - 0.035, -0.08);
  put('snow', rbox(w + 0.16, 0.08, 0.18, 0.035), 0, -h / 2 + 0.035, -0.09);
  for (const s of [-1, 1]) put(frame, box(0.07, h, 0.1), (s * (w + 0.05)) / 2, 0, -0.04);
  put(frame, box(0.045, h, 0.06), 0, 0, -0.03);
  put(frame, box(w, 0.045, 0.06), 0, h * 0.1, -0.03);
  if (shutters) for (const s of [-1, 1]) put(shutters, box(w * 0.48, h + 0.06, 0.04), s * (w * 0.78), 0, -0.06);
}

/** Pitched-roof house shell shared by the cottage and the bakery. */
function houseRoof(b: Builder, W: number, D: number, eaveY: number, rise: number, overhang: number, seed: number, roof: Role = 'shingle'): void {
  const half = W / 2 + overhang;
  const slope = Math.hypot(half, rise);
  const pitch = Math.atan2(rise, half);
  const rd = D + overhang * 2;
  for (const s of [-1, 1]) {
    b.add(roof, box(slope + 0.15, 0.22, rd), (s * half) / 2, eaveY + rise / 2, 0, 0, 0, -s * pitch);
    b.add('wood', box(0.12, 0.2, rd), s * (half - 0.05), eaveY - 0.07, 0); // fascia
    roofSnow(b, rd + 0.1, slope * 0.97, 0.32, -pitch, s * (half + 0.03), eaveY + 0.06, 0, s * Q, Math.round(rd * 1.6), seed + s * 5);
  }
  b.add('snow', lump(0.35, 0.22, rd / 2 + 0.05, 2, seed), 0, eaveY + rise + 0.12, 0);
  // Warm bulbs along both eaves.
  for (const s of [-1, 1]) bulbString(b, v3(s * (half - 0.05), eaveY - 0.15, -rd / 2), v3(s * (half - 0.05), eaveY - 0.15, rd / 2), 0.12, Math.round(rd * 2.2), 0.05);
}

function cottage(t: ObjectType, seed: number): PropParts {
  const [W, H, D] = t.size; // half-timbered cottage: stone plinth, plaster tinted, steep snowy roof, chimney
  const b = new Builder();
  const w = W - 1.6;
  const d = D - 1.2;
  const plinth = 0.6;
  const eaveY = 4.6;
  b.add('stone', box(w + 0.2, plinth, d + 0.2), 0, plinth / 2, 0);
  b.add('concreteProp', box(w, eaveY - plinth, d), 0, plinth + (eaveY - plinth) / 2, 0);
  const rise = H - eaveY - 0.9;
  for (const z of [-d / 2, d / 2]) b.add('concreteProp', gable(w, rise, 0.25), 0, eaveY, z);
  // Half-timbering: posts, rails, braces on the front gable wall and the sides.
  const T = 'wood' as const;
  for (const z of [-d / 2 - 0.03, d / 2 + 0.03]) {
    for (let i = 0; i <= 4; i++) b.add(T, box(0.16, eaveY - plinth, 0.08), -w / 2 + (i * w) / 4, plinth + (eaveY - plinth) / 2, z);
    for (const y of [plinth + 0.05, 2.55, eaveY - 0.05]) b.add(T, box(w + 0.05, 0.16, 0.08), 0, y, z);
    for (const s of [-1, 1]) b.add(T, box(0.12, Math.hypot(w / 4, 1.9), 0.06).rotateZ(s * Math.atan2(w / 4, 1.9)), s * (w * 0.375), 3.55, z);
    const half = w / 2;
    for (const s of [-1, 1]) b.add(T, box(Math.hypot(half, rise) + 0.1, 0.16, 0.08), (s * half) / 2, eaveY + rise / 2, z, 0, 0, -s * Math.atan2(rise, half));
    b.add(T, box(0.14, rise * 0.85, 0.08), 0, eaveY + rise * 0.42, z);
  }
  for (const s of [-1, 1]) {
    const x = (s * w) / 2 + s * 0.03;
    for (let i = 0; i <= 4; i++) b.add(T, box(0.08, eaveY - plinth, 0.16), x, plinth + (eaveY - plinth) / 2, -d / 2 + (i * d) / 4);
    for (const y of [plinth + 0.05, 2.55, eaveY - 0.05]) b.add(T, box(0.08, 0.16, d + 0.05), x, y, 0);
  }
  houseRoof(b, w, d, eaveY, rise, 0.55, seed);
  // Windows: two per floor on the front, the gable window, two on each side.
  const sh: Role = seed % 2 ? 'festiveRed' : 'fir';
  for (const sx of [-1, 1]) {
    windowParts(b, 0.9, 1.05, 'wood', sh, sx * w * 0.27, 1.65, -d / 2 - 0.06, 0);
    windowParts(b, 0.85, 0.95, 'wood', sh, sx * w * 0.27, 3.55, -d / 2 - 0.06, 0);
  }
  windowParts(b, 0.7, 0.85, 'wood', null, 0, eaveY + rise * 0.38, -d / 2 - 0.06, 0);
  for (const s of [-1, 1]) for (const z of [-d * 0.22, d * 0.22]) windowParts(b, 0.8, 0.95, 'wood', sh, s * (w / 2 + 0.06), 1.7, z, -s * Q);
  // Door with wreath, porch roof, lamp.
  b.add('wood', box(1.05, 2.05, 0.12), 0, plinth + 1.02, -d / 2 - 0.04);
  b.add(sh, rbox(0.95, 1.95, 0.08, 0.03), 0, plinth + 0.98, -d / 2 - 0.08);
  b.add('gold', new THREE.SphereGeometry(0.04, 6, 4), 0.33, plinth + 0.95, -d / 2 - 0.13);
  wreath(b, 0.22, 0, plinth + 1.55, -d / 2 - 0.14, 0, 8);
  b.add('stone', box(1.6, 0.3, 0.9), 0, 0.15, -d / 2 - 0.45);
  b.add('stone', box(1.4, 0.3, 0.5), 0, 0.45, -d / 2 - 0.25);
  b.add('wood', box(1.7, 0.1, 0.8), 0, plinth + 2.35, -d / 2 - 0.4, -0.35, 0, 0);
  b.add('snow', rbox(1.75, 0.16, 0.8, 0.06), 0, plinth + 2.46, -d / 2 - 0.4, -0.35, 0, 0);
  for (const s of [-1, 1]) b.add('wood', box(0.07, 0.07, 0.55), s * 0.75, plinth + 2.2, -d / 2 - 0.3, 0.6, 0, 0);
  // Window boxes with fir sprigs on the ground floor.
  for (const sx of [-1, 1]) {
    b.add('wood', box(1.0, 0.2, 0.22), sx * w * 0.27, 1.0, -d / 2 - 0.2);
    for (let i = 0; i < 4; i++) b.add('fir', new THREE.ConeGeometry(0.1, 0.28, 5), sx * w * 0.27 - 0.36 + i * 0.24, 1.22, -d / 2 - 0.2);
  }
  // Chimney with a snow cap.
  const cx = w * 0.22;
  const cz = d * 0.18;
  b.add('stone', box(0.75, H - eaveY + 0.2, 0.75), cx, eaveY + (H - eaveY) / 2 - 0.2, cz);
  b.add('stone', box(0.9, 0.15, 0.9), cx, H - 0.3, cz);
  b.add('snow', lump(0.46, 0.12, 0.46, 1, seed), cx, H - 0.15, cz);
  b.add('darkTrim', box(0.45, 0.05, 0.45), cx, H - 0.21, cz);
  return b.build();
}

function bakery(t: ObjectType, seed: number): PropParts {
  const [W, H, D] = t.size; // two-storey brick bakery: glowing shop window, striped awning, pretzel sign
  const b = new Builder();
  const w = W - 1.4;
  const d = D - 1.2;
  const eaveY = 5.8;
  b.add('stone', box(w + 0.25, 0.5, d + 0.25), 0, 0.25, 0);
  b.add('propBrick', box(w, eaveY - 0.5, d), 0, 0.5 + (eaveY - 0.5) / 2, 0);
  b.add('stone', box(w + 0.3, 0.22, d + 0.3), 0, 3.15, 0); // string course
  b.add('stone', box(w + 0.35, 0.3, d + 0.35), 0, eaveY - 0.1, 0); // cornice
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('stone', box(0.4, eaveY - 0.5, 0.4), (sx * w) / 2, 0.5 + (eaveY - 0.5) / 2, (sz * d) / 2);
  const rise = H - eaveY - 0.7;
  for (const z of [-d / 2, d / 2]) b.add('propBrick', gable(w, rise, 0.3), 0, eaveY, z);
  houseRoof(b, w, d, eaveY + 0.05, rise, 0.45, seed);
  // Shopfront: big glowing window with a display shelf, door, striped awning.
  const sfW = w * 0.58;
  b.add('windowGlow', box(sfW, 1.7, 0.05), -w * 0.12, 1.55, -d / 2 - 0.03);
  b.add('wood', box(sfW + 0.2, 0.12, 0.15), -w * 0.12, 2.45, -d / 2 - 0.08);
  b.add('wood', box(sfW + 0.2, 0.6, 0.15), -w * 0.12, 0.7, -d / 2 - 0.08);
  for (let i = 1; i < 4; i++) b.add('wood', box(0.07, 1.7, 0.08), -w * 0.12 - sfW / 2 + (i * sfW) / 4, 1.55, -d / 2 - 0.07);
  for (let i = 0; i < 6; i++) b.add(i % 2 ? 'gingerbread' : 'snow', lathe([[0.001, 0], [0.16, 0], [0.16, 0.14], [0.12, 0.2], [0.001, 0.21]], 10), -w * 0.12 - sfW / 2 + 0.3 + i * ((sfW - 0.6) / 5), 1.02, -d / 2 + 0.06);
  b.add('wood', box(1.0, 2.2, 0.1), w * 0.32, 1.1 + 0.5, -d / 2 - 0.04);
  b.add('festiveRed', rbox(0.9, 2.1, 0.08, 0.03), w * 0.32, 1.05 + 0.5, -d / 2 - 0.08);
  b.add('windowGlow', box(0.5, 0.6, 0.02), w * 0.32, 2.15, -d / 2 - 0.13);
  wreath(b, 0.2, w * 0.32, 1.95, -d / 2 - 0.15, 0, 6);
  const aw = sfW + 0.6;
  for (let i = 0; i < 8; i++) b.add(i % 2 ? 'festiveRed' : 'bone', box(aw / 8, 0.06, 1.1), -w * 0.12 - aw / 2 + (i + 0.5) * (aw / 8), 2.72, -d / 2 - 0.55, -0.4, 0, 0);
  for (let i = 0; i < 8; i++) b.add(i % 2 ? 'festiveRed' : 'bone', new THREE.CircleGeometry(aw / 16, 8, Math.PI, Math.PI), -w * 0.12 - aw / 2 + (i + 0.5) * (aw / 8), 2.5, -d / 2 - 1.06);
  b.add('snow', rbox(aw, 0.12, 1.1, 0.05), -w * 0.12, 2.8, -d / 2 - 0.55, -0.4, 0, 0);
  // Pretzel sign on an iron bracket.
  b.add('darkTrim', box(0.05, 0.05, 1.0), -w / 2 - 0.02, 3.8, -d / 2 - 0.5);
  const pretzel = new THREE.CatmullRomCurve3([v3(0, -0.35, 0), v3(-0.35, -0.1, 0), v3(-0.3, 0.25, 0), v3(0, 0.05, 0.02), v3(0.3, 0.25, 0), v3(0.35, -0.1, 0), v3(0, -0.35, 0)], true);
  b.add('gingerbread', new THREE.TubeGeometry(pretzel, 30, 0.07, 6, true).rotateY(Q), -w / 2 - 0.02, 3.3, -d / 2 - 0.85);
  b.add('gold', new THREE.TorusGeometry(0.5, 0.025, 4, 20).rotateY(Q), -w / 2 - 0.02, 3.3, -d / 2 - 0.85);
  // Upper windows and dormer.
  for (const sx of [-0.3, 0, 0.3]) windowParts(b, 0.85, 1.25, 'bone', null, sx * w, 4.4, -d / 2 - 0.05, 0);
  for (const s of [-1, 1]) for (const z of [-0.25, 0.25]) windowParts(b, 0.85, 1.25, 'bone', null, s * (w / 2 + 0.05), 4.4, z * d, -s * Q);
  for (const s of [-1, 1]) for (const z of [-0.25, 0.25]) windowParts(b, 0.85, 1.25, 'bone', null, s * (w / 2 + 0.05), 1.8, z * d, -s * Q);
  windowParts(b, 0.7, 0.9, 'bone', null, 0, eaveY + rise * 0.4, -d / 2 - 0.05, 0);
  // Chimney with a curl of warmth (glow at the pot).
  const cx = -w * 0.25;
  b.add('propBrick', box(0.8, H - eaveY + 0.3, 0.8), cx, eaveY + (H - eaveY) / 2 - 0.3, d * 0.15);
  b.add('stone', box(0.95, 0.15, 0.95), cx, H - 0.35, d * 0.15);
  b.add('snow', lump(0.48, 0.12, 0.48, 1, seed), cx, H - 0.2, d * 0.15);
  return b.build();
}

// ── Class 8 ──────────────────────────────────────────────────────────────────
function workshop(t: ObjectType, seed: number): PropParts {
  const [W, H, D] = t.size; // Santa's workshop: a long timber hall, a tall central gable, two wings
  const b = new Builder();
  const hallW = W * 0.5;
  const wingW = (W - hallW) / 2 - 0.3;
  const d = D - 2;
  b.add('stone', box(W - 0.2, 0.8, d + 0.4), 0, 0.4, 0);
  // Central hall: board-and-batten walls (tinted), cream trim.
  const eave = 8;
  b.add('paint', box(hallW, eave - 0.8, d), 0, 0.8 + (eave - 0.8) / 2, 0);
  for (let i = 0; i <= 16; i++) b.add('bone', box(0.08, eave - 0.8, 0.06), -hallW / 2 + (i * hallW) / 16, 0.8 + (eave - 0.8) / 2, -d / 2 - 0.03);
  const rise = H - eave - 1.2;
  for (const z of [-d / 2, d / 2]) b.add('paint', gable(hallW, rise, 0.3), 0, eave, z);
  houseRoof(b, hallW, d, eave, rise, 0.8, seed);
  // Gable: round star window, gable trim, big double doors with warm light, sign board.
  b.add('starGlow', cyl(1.1, 1.1, 0.1, 24).rotateX(Q), 0, eave + rise * 0.35, -d / 2 - 0.12);
  b.add('bone', new THREE.TorusGeometry(1.15, 0.12, 6, 28), 0, eave + rise * 0.35, -d / 2 - 0.18);
  b.add('gold', slab(starShape(0.9, 0.4), 0.12, 0.02), 0, eave + rise * 0.35, -d / 2 - 0.22);
  for (const s of [-1, 1]) b.add('bone', box(Math.hypot(hallW / 2, rise) + 0.4, 0.25, 0.12), (s * hallW) / 4, eave + rise / 2, -d / 2 - 0.2, 0, 0, -s * Math.atan2(rise, hallW / 2));
  b.add('wood', box(4.4, 4.6, 0.3), 0, 0.8 + 2.3, -d / 2 - 0.1);
  b.add('windowGlow', box(3.8, 4.2, 0.1), 0, 0.8 + 2.1, -d / 2 - 0.2);
  for (const s of [-1, 1]) {
    b.add('wood', box(1.1, 4.1, 0.12), s * 1.42, 0.8 + 2.05, -d / 2 - 1.0, 0, s * 1.1, 0); // doors swung open
    for (const y of [1.2, 2.6, 4.0]) b.add('darkTrim', box(1.0, 0.1, 0.04), s * 1.42, 0.8 + y, -d / 2 - 1.0, 0, s * 1.1, 0);
  }
  b.add('festiveRed', rbox(5.4, 1.0, 0.2, 0.06), 0, 0.8 + 5.3, -d / 2 - 0.25);
  b.add('gold', rbox(5.6, 1.15, 0.14, 0.06), 0, 0.8 + 5.3, -d / 2 - 0.2);
  for (const x of [-1.8, 0, 1.8]) b.add('gold', slab(starShape(0.32, 0.14), 0.08, 0.01), x, 0.8 + 5.3, -d / 2 - 0.38);
  wreath(b, 0.7, 0, 0.8 + 4.9, -d / 2 - 0.45, 0, 0);
  // Hall windows, two rows.
  for (const s of [-1, 1]) for (const x of [0.33, 0.43]) windowParts(b, 1.2, 1.6, 'bone', 'fir', s * hallW * x, 3.0, -d / 2 - 0.06, 0);
  for (const s of [-1, 1]) for (const x of [0.2, 0.38]) windowParts(b, 1.2, 1.4, 'bone', null, s * hallW * x, 6.4, -d / 2 - 0.06, 0);
  // Wings: lower, lean-to roofs with snow, windows, a chimney each.
  for (const s of [-1, 1]) {
    const cx = s * (hallW / 2 + wingW / 2 + 0.1);
    const wEave = 5;
    b.add('paint', box(wingW, wEave - 0.8, d - 1.5), cx, 0.8 + (wEave - 0.8) / 2, 0.4);
    const wr = 2.4;
    for (const z of [-(d - 1.5) / 2 + 0.4, (d - 1.5) / 2 + 0.4]) b.add('paint', gable(wingW, wr, 0.25), cx, wEave, z);
    const half = wingW / 2 + 0.5;
    const slope = Math.hypot(half, wr);
    const pitch = Math.atan2(wr, half);
    for (const k of [-1, 1]) {
      b.add('shingle', box(slope + 0.1, 0.2, d - 0.6), cx + (k * half) / 2, wEave + wr / 2, 0.4, 0, 0, -k * pitch);
      roofSnow(b, d - 0.5, slope * 0.97, 0.28, -pitch, cx + k * (half + 0.03), wEave + 0.06, 0.4, k * Q, Math.round(d * 1.4), seed + k * 3 + s);
    }
    for (const x of [-0.25, 0.25]) windowParts(b, 1.1, 1.3, 'bone', 'fir', cx + x * wingW, 2.6, -(d - 1.5) / 2 + 0.34, 0);
    windowParts(b, 1.1, 1.3, 'bone', 'fir', cx + s * (wingW / 2 + 0.05), 2.6, 0.4, -s * Q);
    const chx = cx + s * wingW * 0.2;
    b.add('stone', box(1.0, 4.0, 1.0), chx, wEave + 2.0, 2.0);
    b.add('snow', lump(0.6, 0.15, 0.6, 1, seed + s), chx, wEave + 4.05, 2.0);
    bulbString(b, v3(cx - wingW / 2, wEave - 0.2, -(d - 1.5) / 2 + 0.2), v3(cx + wingW / 2, wEave - 0.2, -(d - 1.5) / 2 + 0.2), 0.25, 14, 0.07, ['redGlow', 'fairyGlow', 'greenGlow', 'fairyGlow']);
  }
  // Cupola with a bell and a star on the ridge.
  const cy = eave + rise;
  b.add('bone', box(1.6, 1.8, 1.6), 0, cy + 0.6, 0);
  b.add('gold', cyl(0.4, 0.6, 0.7, 10), 0, cy + 0.9, 0);
  b.add('shingle', new THREE.ConeGeometry(1.4, 1.6, 4).rotateY(Math.PI / 4), 0, cy + 2.3, 0);
  b.add('snow', new THREE.ConeGeometry(1.2, 0.9, 4).rotateY(Math.PI / 4), 0, cy + 2.62, 0);
  b.add('starGlow', slab(starShape(0.55, 0.24), 0.18, 0.03), 0, H - 0.5, 0);
  b.add('starGlow', slab(starShape(0.55, 0.24), 0.18, 0.03).rotateY(Q), 0, H - 0.5, 0);
  // Crates of toys and a gift heap by the door.
  for (const [x, z, s] of [[-3.6, -d / 2 - 1.2, 0.9], [-4.4, -d / 2 - 0.9, 0.7], [3.7, -d / 2 - 1.1, 1.0]] as const) giftParts(b, s, s * 0.8, s, x > 0 ? 'festiveRed' : 'fir', 'gold', x, 0, z, x * 0.3);
  return b.build();
}

function clockTower(t: ObjectType, seed: number): PropParts {
  const [W, H] = t.size; // stone clock tower: door, shaft, four lit clock faces, belfry, copper spire
  const b = new Builder();
  const S = 'concreteProp' as const;
  const w = W * 0.78;
  b.add('stone', box(W, 1.2, W), 0, 0.6, 0);
  b.add(S, box(w, 17, w), 0, 1.2 + 8.5, 0);
  for (const y of [6, 12]) b.add('stone', box(w + 0.3, 0.3, w + 0.3), 0, y, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('stone', box(0.6, 17, 0.6), (sx * w) / 2, 1.2 + 8.5, (sz * w) / 2);
  // Door, slit windows.
  b.add('wood', box(1.6, 2.8, 0.2), 0, 1.2 + 1.4, -w / 2 - 0.05);
  b.add('stone', new THREE.TorusGeometry(0.85, 0.15, 6, 12, Math.PI), 0, 1.2 + 2.8, -w / 2 - 0.1);
  wreath(b, 0.45, 0, 1.2 + 3.6, -w / 2 - 0.2, 0, 8);
  for (let i = 0; i < 4; i++) {
    const ry = (i * TAU) / 4;
    for (const y of [8.5, 14.5]) windowParts(b, 0.6, 1.4, 'stone', null, Math.sin(ry) * (-w / 2 - 0.05), y, Math.cos(ry) * (-w / 2 - 0.05), ry);
  }
  // Clock stage.
  const cy = 18.2 + 2.3;
  b.add('stone', box(W, 0.4, W), 0, 18.4, 0);
  b.add(S, box(W - 0.4, 4.6, W - 0.4), 0, 18.6 + 2.3, 0);
  b.add('stone', box(W + 0.2, 0.45, W + 0.2), 0, 23.4, 0);
  for (let i = 0; i < 4; i++) {
    const ry = (i * TAU) / 4;
    const f = (g: THREE.BufferGeometry, z: number, y = cy) => g.translate(0, 0, z).rotateY(ry).translate(0, y, 0);
    const out = -(W - 0.4) / 2;
    b.add('fairyGlow', f(cyl(1.55, 1.55, 0.1, 32).rotateX(Q), out - 0.06), 0, 0, 0);
    b.add('gold', f(new THREE.TorusGeometry(1.62, 0.1, 6, 32), out - 0.12), 0, 0, 0);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      b.add('darkTrim', f(box(0.08, k % 3 ? 0.2 : 0.35, 0.04).rotateZ(-a).translate(Math.sin(a) * 1.3, Math.cos(a) * 1.3, 0), out - 0.13), 0, 0, 0);
    }
    b.add('darkTrim', f(box(0.1, 0.95, 0.04).translate(0, 0.42, 0).rotateZ(-0.52), out - 0.15), 0, 0, 0);
    b.add('darkTrim', f(box(0.12, 1.3, 0.04).translate(0, 0.6, 0).rotateZ(-0.05), out - 0.17), 0, 0, 0);
    b.add('snow', f(rbox(W - 0.2, 0.2, 0.5, 0.08), out - 0.05, 23.75), 0, 0, 0);
    b.add('snow', f(rbox(W, 0.15, 0.4, 0.06), out - 0.02, 18.68), 0, 0, 0);
    b.add('snow', f(rbox(w + 0.2, 0.12, 0.35, 0.05), -(w + 0.3) / 2 + 0.1, 12.2), 0, 0, 0);
    b.add('snow', f(rbox(w + 0.2, 0.12, 0.35, 0.05), -(w + 0.3) / 2 + 0.1, 6.2), 0, 0, 0);
  }
  // Belfry: four corner piers, arches, a bell, a garland.
  const by = 23.6;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(S, box(1.2, 2.8, 1.2), sx * (w / 2 - 0.4), by + 1.4, sz * (w / 2 - 0.4));
  b.add(S, box(w + 0.2, 0.5, w + 0.2), 0, by + 3.05, 0);
  b.add('gold', lathe([[0.001, 0], [0.9, 0], [0.75, 0.25], [0.55, 1.0], [0.35, 1.3], [0.001, 1.35]], 16), 0, by + 1.1, 0);
  // Copper spire with snow streaks, a gold star finial.
  const sy = by + 3.3;
  b.add('copper', new THREE.ConeGeometry(w * 0.62, H - sy - 1.2, 8).rotateY(Math.PI / 8), 0, sy + (H - sy - 1.2) / 2, 0);
  b.add('snow', new THREE.ConeGeometry(w * 0.64, (H - sy - 1.2) * 0.25, 8, 1, true).rotateY(Math.PI / 8), 0, sy + (H - sy - 1.2) * 0.13, 0);
  for (let i = 0; i < 8; i++) b.add('fairyGlow', new THREE.SphereGeometry(0.09, 5, 3), Math.cos((i / 8) * TAU) * (w / 2 + 0.25), by + 3.0, Math.sin((i / 8) * TAU) * (w / 2 + 0.25));
  b.add('starGlow', slab(starShape(0.65, 0.28), 0.18, 0.03), 0, H - 0.65, 0);
  b.add('starGlow', slab(starShape(0.65, 0.28), 0.18, 0.03).rotateY(Q), 0, H - 0.65, 0);
  void seed;
  return b.build();
}

// ── The Giant Christmas Tree (landmark kit) ──────────────────────────────────
function treeLeg(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // a cast-iron stand leg: arches from the bowl (+Z end) down to a scroll foot (−Z)
  const b = new Builder();
  const curve = new THREE.CatmullRomCurve3([v3(0, H - 1.0, D / 2 - 0.6), v3(0, H - 0.7, D * 0.15), v3(0, H * 0.55, -D * 0.2), v3(0, 1.2, -D / 2 + 1.0), v3(0, 0.5, -D / 2 + 0.6)]);
  b.add('paint', new THREE.TubeGeometry(curve, 30, W * 0.2, 10));
  b.add('paint', rbox(W * 0.8, 0.5, 2.0, 0.15), 0, 0.25, -D / 2 + 1.0);
  b.add('paint', new THREE.TorusGeometry(0.6, W * 0.11, 6, 16, Math.PI * 1.5).rotateY(Q), 0, 1.4, -D / 2 + 1.1);
  b.add('gold', new THREE.TorusGeometry(W * 0.21, 0.08, 5, 14).rotateX(Q).rotateX(-0.7), 0, H * 0.75, D * 0.02);
  b.add('gold', new THREE.TorusGeometry(W * 0.21, 0.08, 5, 14).rotateX(Q).rotateX(-1.2), 0, H * 0.4, -D * 0.25);
  b.add('snow', lump(W * 0.45, 0.25, 1.2, 2, 2), 0, 0.5, -D / 2 + 1.0);
  b.add('snow', lump(W * 0.25, 0.18, D * 0.3, 2, 6), 0, H - 0.45, D * 0.05);
  b.add('snow', lump(W * 0.9, 0.35, 1.6, 2, 9), 0, 0.02, -D / 2 + 0.9);
  return b.build();
}

function treeTrunk(t: ObjectType): PropParts {
  const [W, H] = t.size; // stand bowl on the legs, clamp screws, the trunk rising into the canopy
  const b = new Builder();
  const R = W / 2;
  b.add('paint', lathe([[0.001, 3.2], [R * 0.55, 3.2], [R * 0.85, 3.6], [R, 4.8], [R * 1.02, 5.9], [R * 0.95, 6.2], [R * 0.9, 6.0], [0.001, 5.9]], 32));
  b.add('gold', new THREE.TorusGeometry(R * 1.0, 0.14, 6, 40).rotateX(Q), 0, 6.05, 0);
  b.add('gold', new THREE.TorusGeometry(R * 0.9, 0.1, 6, 40).rotateX(Q), 0, 4.0, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    b.add('gold', cyl(0.12, 0.12, 2.2, 8).rotateZ(Q).rotateY(-a), Math.cos(a) * (R + 0.4), 5.4, Math.sin(a) * (R + 0.4));
    b.add('gold', new THREE.SphereGeometry(0.3, 10, 6), Math.cos(a) * (R + 1.5), 5.4, Math.sin(a) * (R + 1.5));
  }
  b.add('wood', lathe([[1.7, 5.9], [1.5, 7], [1.35, H - 0.5], [1.3, H], [0.001, H]], 16));
  for (let i = 0; i < 6; i++) b.add('wood', box(0.12, H - 7, 0.2), Math.cos(i) * 1.42, 7 + (H - 7) / 2, Math.sin(i) * 1.42, 0, -i, 0);
  b.add('snow', lump(R * 0.95, 0.25, R * 0.95, 2, 4), 0, 6.05, 0);
  // A ring of short low boughs on the trunk between the stand and the lowest tier, so the
  // trunk does not stand bare under the canopy; each droops and carries a strip of snow.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.35;
    const y = 7.0 + (i % 3) * 0.9;
    const len = 3.2 + (i % 2) * 0.9;
    const bough = new THREE.ConeGeometry(1.1, len, 7).rotateZ(-Q).scale(1, 0.55, 1).translate(1.2 + len / 2, 0, 0).rotateZ(-0.32);
    b.add('fir', bough.rotateY(-a), 0, y, 0);
    const cap = new THREE.ConeGeometry(0.6, len * 0.8, 5).rotateZ(-Q).scale(1, 0.3, 1).translate(1.3 + len * 0.42, 0.45, 0).rotateZ(-0.32);
    b.add('snow', cap.rotateY(-a), 0, y, 0);
  }
  return b.build();
}

/** One canopy tier: four whorls, big baubles (red, gold, ice), tinsel and multicolour bulbs. */
function treeTier(t: ObjectType, seed: number): PropParts {
  const [W, H] = t.size;
  const b = new Builder();
  const R = W / 2;
  // The three tiers continue one cone (base r 15 at 10 m → apex ~56 m): the lower two are frustums.
  const topRatio = W > 26 ? 0.62 : W > 18 ? 0.44 : 0;
  // A full skirt: the tiers are seen from below (small machines, the plaza), where a shallow
  // underside read as a stack of dark plates.
  const ws = firStack(b, R, H, 0, 5, 44, seed + W, true, topRatio, 1);
  // Baubles: big, three materials, hung at the whorl edges.
  let n = 0;
  const roles: Role[] = ['festiveRed', 'gold', 'ice', 'festiveRed', 'gold'];
  ws.forEach((w, k) => {
    const count = Math.round(w.rb * 1.6);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + k * 0.7 + seed;
      const p = onWhorl(w, a, 0.08 + 0.12 * (i % 2), 1.02);
      const r = 0.45 + 0.25 * hash(n, seed + W);
      b.add(roles[n % roles.length], new THREE.SphereGeometry(r, 10, 7), p.x, p.y - r * 1.25, p.z);
      b.add('gold', cyl(r * 0.25, r * 0.25, r * 0.3, 8), p.x, p.y + r * 0.0, p.z);
      n++;
    }
  });
  // Tinsel garland swags between whorl edges.
  ws.forEach((w, k) => {
    const swags = Math.round(w.rb * 0.9);
    for (let i = 0; i < swags; i++) {
      const a0 = (i / swags) * TAU + k * 0.4;
      const a1 = ((i + 1) / swags) * TAU + k * 0.4;
      const p0 = onWhorl(w, a0, 0.3, 1.0);
      const p1 = onWhorl(w, a1, 0.3, 1.0);
      const mid = onWhorl(w, (a0 + a1) / 2, 0.18, 1.05);
      mid.y -= w.h * 0.12;
      b.add('gold', new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p0, mid, p1), 10, 0.12, 5));
    }
  });
  // Bulbs: a dense multicolour spiral.
  const glows: Role[] = ['fairyGlow', 'redGlow', 'fairyGlow', 'blueGlow', 'fairyGlow', 'greenGlow'];
  const bulbs = Math.round(R * 14);
  for (let i = 0; i < bulbs; i++) {
    const f = i / bulbs;
    const k = Math.min(ws.length - 1, Math.floor(f * ws.length));
    const w = ws[k];
    const local = f * ws.length - k;
    const a = f * TAU * 7 + seed;
    const p = onWhorl(w, a, 0.1 + local * 0.75, 1.01);
    b.add(glows[i % glows.length], new THREE.SphereGeometry(0.2, 5, 3), p.x, p.y, p.z);
  }
  return b.build();
}

function treeStar(t: ObjectType): PropParts {
  const [W, H, D] = t.size; // gilded star with a glowing core, two crossed faces, on a spike
  const b = new Builder();
  const R = W / 2;
  const cy = H - R - 0.1;
  b.add('gold', cyl(0.35, 0.6, cy, 10), 0, cy / 2, 0);
  for (const ry of [0, Q]) {
    b.add('gold', slab(starShape(R, R * 0.45), D * 0.5, 0.15).rotateY(ry), 0, cy, 0);
    b.add('starGlow', slab(starShape(R * 0.8, R * 0.36), D * 0.7, 0.1).rotateY(ry), 0, cy, 0);
  }
  b.add('starGlow', new THREE.SphereGeometry(R * 0.32, 16, 10), 0, cy, 0);
  return b.build();
}

export const CHRISTMAS_BUILDERS = {
  peppermint,
  jingleBell,
  starCookie,
  candyCane,
  ornament,
  gingerbreadMan,
  mitten,
  snowGlobe,
  stocking,
  giftBox,
  snowball,
  nutcracker,
  handLantern,
  snowman,
  sled,
  wreathStand,
  presentStack,
  northPoleMailbox,
  wickerReindeer,
  toyTrain,
  marketStall,
  victorianLamp,
  candyCanePole,
  iceSculpture,
  carouselHorse,
  gingerbreadHouse: scaledFrom(gingerbreadHouse, [2.6, 2.8, 2.6]),
  santaSleigh,
  carousel,
  rinkKiosk,
  decoratedFir,
  firTree,
  cottage,
  bakery,
  workshop,
  clockTower,
  treeLeg,
  treeTrunk,
  treeTier,
  treeStar,
} satisfies Partial<Record<Shape, Factory>>;
