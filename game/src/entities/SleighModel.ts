import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Santa's sleigh with four reindeer (Christmas map airdrop, arena/sleigh.ts). Procedural, real
 * scale (metres): a 2.9 m lacquered sleigh on curled brass runners, Santa on the bench with the
 * reins, a sack of presents behind him, and two pairs of reindeer (~1.1 m at the shoulder) in red
 * harness with brass bells, galloping in the air.
 *
 * Root origin under the sleigh; heading 0 faces −Z (heading h faces (−sin h, −cos h)) like the
 * machines. Draw calls: everything is vertex-coloured on three shared materials (lacquer, brass,
 * soft cloth/fur) and merged per moving part: sleigh 3, each reindeer 4 (body, bells, front legs,
 * hind legs) → 19 while it is on screen.
 */
type Part = THREE.BufferGeometry;

let mats: { lacquer: THREE.MeshStandardMaterial; brass: THREE.MeshStandardMaterial; soft: THREE.MeshStandardMaterial } | null = null;
function M() {
  mats ??= {
    lacquer: new THREE.MeshStandardMaterial({ name: 'MAT_Sleigh_Lacquer', vertexColors: true, roughness: 0.32, metalness: 0.05 }),
    brass: new THREE.MeshStandardMaterial({ name: 'MAT_Sleigh_Brass', vertexColors: true, roughness: 0.28, metalness: 0.9, emissive: 0x2a1a00, emissiveIntensity: 0.5 }),
    soft: new THREE.MeshStandardMaterial({ name: 'MAT_Sleigh_Soft', vertexColors: true, roughness: 0.86, metalness: 0 }),
  };
  return mats;
}

const C = {
  lacquer: 0x9e0f19,
  lacquerDark: 0x5c070d,
  velvet: 0x6d0a14,
  wood: 0x3a2416,
  gold: 0xd9a63c,
  santaRed: 0xb8141c,
  fur: 0xf4f0e8,
  skin: 0xe9b998,
  cheek: 0xd98878,
  black: 0x17181a,
  sack: 0x8a6540,
  sackDark: 0x6b4c2e,
  deer: 0x7a5233,
  deerDark: 0x4e321e,
  deerLight: 0xcdb595,
  antler: 0xd8c8a4,
  hoof: 0x231a14,
  harness: 0x8c1219,
  muzzle: 0x2a1d16,
};

/** Non-indexed, position + normal + one flat vertex colour (so any primitives merge). */
function paint(geo: THREE.BufferGeometry, hex: number): Part {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
/** Place a part: translate, rotate (XYZ), scale. */
function at(geo: Part, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): Part {
  tmpQ.setFromEuler(tmpE.set(rx, ry, rz));
  geo.applyMatrix4(tmpM.compose(new THREE.Vector3(x, y, z), tmpQ, new THREE.Vector3(sx, sy, sz)));
  return geo;
}

/** A cylinder from a to b (radii ra → rb). */
function limb(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, hex: number, seg = 10): Part {
  const d = b.clone().sub(a);
  const geo = paint(new THREE.CylinderGeometry(rb, ra, d.length(), seg, 1), hex);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  geo.applyMatrix4(tmpM.compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
  return geo;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function meshOf(name: string, parts: Part[], mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(mergeGeometries(parts)!, mat);
  m.name = name;
  m.castShadow = true;
  return m;
}

// ── Sleigh ────────────────────────────────────────────────────────────────────
/** Side-panel profile in (forward u, up y): high scrolled back, low waist, curled dash. */
const PROFILE: [number, number][] = [
  [-1.3, 0.36],
  [1.0, 0.36],
  [1.3, 0.55],
  [1.42, 0.86],
  [1.32, 1.08],
  [1.12, 1.1],
  [1.02, 0.94],
  [0.55, 0.78],
  [-0.35, 0.8],
  [-0.9, 1.0],
  [-1.18, 1.36],
  [-1.42, 1.5],
  [-1.56, 1.36],
  [-1.46, 1.14],
  [-1.36, 0.8],
];

function sidePanel(x: number): { lacquer: Part[]; brass: Part[] } {
  const s = new THREE.Shape();
  PROFILE.forEach(([u, y], i) => (i ? s.lineTo(u, y) : s.moveTo(u, y)));
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.025, bevelSegments: 2, curveSegments: 6 });
  // Shape x = forward (−Z), extrusion → X.
  geo.rotateY(Math.PI / 2);
  geo.translate(x - 0.035, 0, 0);
  const lacquer = [paint(geo, C.lacquer)];
  // Brass trim along the top edge (scroll to scroll).
  const top = PROFILE.slice(2, 14).map(([u, y]) => v(x + (x > 0 ? 0.04 : -0.04), y + 0.015, -u));
  const trim = paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(top), 48, 0.022, 6, false), C.gold);
  return { lacquer, brass: [trim] };
}

function runner(x: number): Part[] {
  const pts = [v(x, 0.06, 1.55), v(x, 0.05, 0.6), v(x, 0.05, -1.15), v(x, 0.2, -1.72), v(x, 0.55, -1.86), v(x, 0.74, -1.7), v(x, 0.62, -1.52)];
  const out: Part[] = [paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.04, 8, false), C.gold)];
  for (const u of [-1.0, 0, 0.95]) out.push(limb(v(x, 0.06, -u), v(x * 0.92, 0.38, -u), 0.028, 0.028, C.gold, 8));
  return out;
}

function santa(): Part[] {
  const p: Part[] = [];
  const z0 = 0.45; // bench (behind the centre)
  // Body: a round red coat with white fur trim, black belt.
  p.push(at(paint(new THREE.SphereGeometry(0.3, 18, 14), C.santaRed), 0, 1.22, z0, 0, 0, 0, 1.25, 1.2, 1.05));
  p.push(at(paint(new THREE.TorusGeometry(0.34, 0.045, 8, 24), C.black), 0, 1.12, z0 - 0.02, Math.PI / 2, 0, 0, 1.1, 1, 1));
  p.push(at(paint(new THREE.CylinderGeometry(0.05, 0.05, 0.62, 8), C.fur), 0, 1.24, z0 - 0.31, 0.1, 0, 0, 1, 1, 0.5));
  // Thighs forward, boots down to the floor.
  for (const s of [-1, 1]) {
    p.push(limb(v(s * 0.15, 0.98, z0 - 0.05), v(s * 0.17, 0.92, z0 - 0.48), 0.12, 0.11, C.santaRed));
    p.push(limb(v(s * 0.17, 0.92, z0 - 0.5), v(s * 0.17, 0.5, z0 - 0.58), 0.09, 0.08, C.santaRed));
    p.push(at(paint(new THREE.SphereGeometry(0.1, 10, 8), C.black), s * 0.17, 0.46, z0 - 0.66, 0, 0, 0, 0.9, 0.7, 1.5));
    // Arms reaching forward to the reins, fur cuffs, black mittens.
    p.push(limb(v(s * 0.33, 1.42, z0), v(s * 0.3, 1.2, z0 - 0.4), 0.085, 0.075, C.santaRed));
    p.push(at(paint(new THREE.TorusGeometry(0.07, 0.03, 6, 14), C.fur), s * 0.3, 1.2, z0 - 0.4, 1.2, 0, 0));
    p.push(at(paint(new THREE.SphereGeometry(0.07, 10, 8), C.black), s * 0.29, 1.18, z0 - 0.48));
  }
  // Head: face, rosy cheeks and nose, big white beard and moustache, hat.
  p.push(at(paint(new THREE.SphereGeometry(0.15, 16, 12), C.skin), 0, 1.68, z0 - 0.02));
  for (const s of [-1, 1]) p.push(at(paint(new THREE.SphereGeometry(0.04, 8, 6), C.cheek), s * 0.08, 1.65, z0 - 0.13));
  p.push(at(paint(new THREE.SphereGeometry(0.035, 8, 6), C.cheek), 0, 1.66, z0 - 0.16));
  for (const s of [-1, 1]) p.push(at(paint(new THREE.SphereGeometry(0.018, 6, 5), C.black), s * 0.055, 1.72, z0 - 0.135));
  p.push(at(paint(new THREE.SphereGeometry(0.17, 14, 12), C.fur), 0, 1.53, z0 - 0.08, 0, 0, 0, 1, 1.25, 0.8));
  for (const s of [-1, 1]) p.push(at(paint(new THREE.SphereGeometry(0.06, 8, 6), C.fur), s * 0.06, 1.6, z0 - 0.15, 0, 0, s * 0.5, 1.4, 0.7, 0.8));
  p.push(at(paint(new THREE.TorusGeometry(0.15, 0.04, 8, 20), C.fur), 0, 1.79, z0, Math.PI / 2 + 0.15, 0, 0));
  p.push(at(paint(new THREE.ConeGeometry(0.15, 0.36, 14), C.santaRed), 0, 1.92, z0 + 0.1, -0.9, 0, 0));
  p.push(at(paint(new THREE.SphereGeometry(0.055, 8, 6), C.fur), 0, 1.97, z0 + 0.3));
  return p;
}

function sack(): Part[] {
  const p: Part[] = [];
  const z = 1.05;
  p.push(at(paint(new THREE.SphereGeometry(0.42, 16, 12), C.sack), 0, 1.12, z, 0, 0, 0, 1.15, 1.05, 0.9));
  p.push(at(paint(new THREE.CylinderGeometry(0.12, 0.2, 0.22, 10), C.sackDark), 0, 1.58, z));
  // Presents poking out of the sack.
  p.push(at(paint(new THREE.BoxGeometry(0.26, 0.22, 0.24), 0x2f7a46), -0.14, 1.72, z + 0.02, 0.2, 0.3, 0.15));
  p.push(at(paint(new THREE.BoxGeometry(0.22, 0.2, 0.2), 0x2c5fb3), 0.15, 1.7, z - 0.04, -0.15, -0.4, -0.2));
  p.push(at(paint(new THREE.BoxGeometry(0.2, 0.26, 0.2), 0xe8c14a), 0.02, 1.8, z + 0.12, 0.1, 0.8, 0));
  return p;
}

function sleighBody(): { lacquer: Part[]; brass: Part[]; soft: Part[] } {
  const lacquer: Part[] = [];
  const brass: Part[] = [];
  for (const x of [-0.62, 0.62]) {
    const s = sidePanel(x);
    lacquer.push(...s.lacquer);
    brass.push(...s.brass);
    brass.push(...runner(x * 0.88));
  }
  // Floor, front dash, back board, bench.
  lacquer.push(at(paint(new THREE.BoxGeometry(1.2, 0.06, 2.6), C.lacquerDark), 0, 0.4, 0.15));
  lacquer.push(at(paint(new THREE.BoxGeometry(1.2, 0.5, 0.07), C.lacquer), 0, 0.62, -1.15, -0.35, 0, 0));
  lacquer.push(at(paint(new THREE.BoxGeometry(1.2, 1.0, 0.07), C.lacquer), 0, 0.95, 1.38, 0.2, 0, 0));
  lacquer.push(at(paint(new THREE.BoxGeometry(1.14, 0.18, 0.62), C.velvet), 0, 0.92, 0.5));
  lacquer.push(at(paint(new THREE.BoxGeometry(1.14, 0.55, 0.12), C.velvet), 0, 1.2, 0.86, 0.18, 0, 0));
  brass.push(at(paint(new THREE.BoxGeometry(0.14, 0.1, 0.03), C.gold), 0, 1.12, -0.06));
  const soft: Part[] = [...santa(), ...sack()];
  return { lacquer, brass, soft };
}

// ── Reindeer ──────────────────────────────────────────────────────────────────
function antler(s: number): Part[] {
  const out: Part[] = [];
  const base = v(s * 0.07, 1.78, -0.8);
  const a = v(s * 0.2, 2.02, -0.72);
  const b = v(s * 0.3, 2.22, -0.6);
  const c = v(s * 0.32, 2.36, -0.45);
  out.push(limb(base, a, 0.025, 0.022, C.antler, 6), limb(a, b, 0.022, 0.018, C.antler, 6), limb(b, c, 0.018, 0.012, C.antler, 6));
  out.push(limb(a, v(s * 0.16, 2.16, -0.86), 0.016, 0.01, C.antler, 5));
  out.push(limb(b, v(s * 0.24, 2.38, -0.7), 0.014, 0.009, C.antler, 5));
  return out;
}

function deerBody(): { soft: Part[]; brass: Part[] } {
  const p: Part[] = [];
  const brass: Part[] = [];
  // Barrel body, lighter belly and chest, rump.
  p.push(at(paint(new THREE.CapsuleGeometry(0.25, 0.7, 6, 14), C.deer), 0, 1.0, 0, Math.PI / 2, 0, 0));
  p.push(at(paint(new THREE.SphereGeometry(0.24, 12, 10), C.deerLight), 0, 0.92, -0.05, 0, 0, 0, 0.9, 0.7, 1.6));
  p.push(at(paint(new THREE.SphereGeometry(0.22, 12, 10), C.deerLight), 0, 1.08, -0.42, 0, 0, 0, 1, 1.05, 0.9));
  // Neck and head (long muzzle, dark nose), ears, eyes, white tail.
  p.push(limb(v(0, 1.12, -0.45), v(0, 1.52, -0.72), 0.15, 0.1, C.deer));
  p.push(at(paint(new THREE.SphereGeometry(0.13, 12, 10), C.deer), 0, 1.62, -0.8, 0.35, 0, 0, 0.9, 0.95, 1.6));
  p.push(at(paint(new THREE.SphereGeometry(0.06, 8, 6), C.muzzle), 0, 1.53, -1.0));
  for (const s of [-1, 1]) {
    p.push(at(paint(new THREE.ConeGeometry(0.045, 0.14, 6), C.deerDark), s * 0.1, 1.74, -0.72, 0, 0, s * 1.0));
    p.push(at(paint(new THREE.SphereGeometry(0.02, 6, 5), C.black), s * 0.075, 1.67, -0.88));
    p.push(...antler(s));
  }
  p.push(at(paint(new THREE.SphereGeometry(0.07, 8, 6), C.fur), 0, 1.1, 0.6));
  // Harness: chest strap and girth in red leather; brass bells on the collar.
  p.push(at(paint(new THREE.TorusGeometry(0.27, 0.03, 6, 20), C.harness), 0, 1.0, -0.2));
  p.push(at(paint(new THREE.TorusGeometry(0.17, 0.028, 6, 18), C.harness), 0, 1.36, -0.6, 0.9, 0, 0));
  for (let i = 0; i < 5; i++) {
    const a = (i / 4 - 0.5) * 2.2;
    brass.push(at(paint(new THREE.SphereGeometry(0.035, 8, 6), C.gold), Math.sin(a) * 0.19, 1.3 - Math.cos(a) * 0.05, -0.63 - Math.cos(a) * 0.11));
  }
  return { soft: p, brass };
}

/** A pair of legs (both sides) hanging from a hip pivot at the origin. */
function legPair(): Part[] {
  const out: Part[] = [];
  for (const s of [-1, 1]) {
    out.push(limb(v(s * 0.13, 0, 0), v(s * 0.13, -0.42, 0.04), 0.07, 0.05, C.deer, 8));
    out.push(limb(v(s * 0.13, -0.42, 0.04), v(s * 0.13, -0.82, -0.02), 0.04, 0.032, C.deerDark, 8));
    out.push(at(paint(new THREE.CylinderGeometry(0.04, 0.045, 0.07, 8), C.hoof), s * 0.13, -0.86, -0.02));
  }
  return out;
}

interface Deer {
  root: THREE.Group;
  front: THREE.Mesh;
  hind: THREE.Mesh;
  phase: number;
}

export class SleighModel {
  readonly root = new THREE.Group();
  private readonly deer: Deer[] = [];
  private readonly body = new THREE.Group();
  private t = 0;

  constructor() {
    const m = M();
    this.root.name = 'FX_SantaSleigh';
    this.body.name = 'Sleigh_Body';
    const b = sleighBody();
    this.body.add(meshOf('Sleigh_Lacquer', b.lacquer, m.lacquer), meshOf('Sleigh_Brass', b.brass, m.brass), meshOf('Sleigh_SantaSack', b.soft, m.soft));
    this.root.add(this.body);
    // Two pairs ahead of the sleigh, traces from the dash to each pair's harness.
    const traces: Part[] = [];
    const slots: [number, number][] = [
      [-0.5, -3.1],
      [0.5, -3.1],
      [-0.5, -5.2],
      [0.5, -5.2],
    ];
    const geoBody = deerBody();
    const bodyGeo = mergeGeometries(geoBody.soft)!;
    const bellGeo = mergeGeometries(geoBody.brass)!;
    const legGeo = mergeGeometries(legPair())!;
    slots.forEach(([x, z], i) => {
      const root = new THREE.Group();
      root.name = `Sleigh_Reindeer_${i}`;
      root.position.set(x, 0.1, z);
      const bodyMesh = new THREE.Mesh(bodyGeo, m.soft);
      bodyMesh.name = `Reindeer_Body_${i}`;
      bodyMesh.castShadow = true;
      const bells = new THREE.Mesh(bellGeo, m.brass);
      bells.name = `Reindeer_Bells_${i}`;
      const front = new THREE.Mesh(legGeo, m.soft);
      front.name = `Reindeer_FrontLegs_${i}`;
      front.position.set(0, 0.92, -0.38);
      front.castShadow = true;
      const hind = new THREE.Mesh(legGeo, m.soft);
      hind.name = `Reindeer_HindLegs_${i}`;
      hind.position.set(0, 0.95, 0.38);
      hind.castShadow = true;
      root.add(bodyMesh, bells, front, hind);
      this.root.add(root);
      this.deer.push({ root, front, hind, phase: i * 0.9 + (i % 2) * 0.35 });
      traces.push(limb(v(x * 0.6, 0.85, -1.3), v(x, 1.05, z + 0.62), 0.018, 0.018, C.harness, 5));
    });
    // Reins from Santa's mittens to the leading pair.
    for (const s of [-1, 1]) traces.push(limb(v(s * 0.29, 1.18, -0.03), v(s * 0.45, 1.4, -5.75), 0.01, 0.01, C.black, 4));
    this.root.add(meshOf('Sleigh_Traces', traces, m.soft));
  }

  /** Gallop and bob; `x, y, z` in the world, heading like the machines, `bank` rolls into a turn. */
  update(dt: number, x: number, y: number, z: number, heading: number, pitch = 0): void {
    this.t += dt;
    this.root.position.set(x, y, z);
    this.root.rotation.set(pitch, heading, 0, 'YXZ');
    this.body.position.y = Math.sin(this.t * 2.2) * 0.06;
    this.body.rotation.x = Math.sin(this.t * 2.2 + 0.6) * 0.025;
    for (const d of this.deer) {
      const ph = this.t * 7.5 + d.phase;
      d.front.rotation.x = -0.25 + Math.sin(ph) * 0.75;
      d.hind.rotation.x = 0.25 + Math.sin(ph + 2.4) * 0.7;
      d.root.position.y = 0.1 + Math.abs(Math.sin(ph * 0.5)) * 0.12;
      d.root.rotation.x = Math.sin(ph) * 0.05;
    }
  }

  setVisible(on: boolean): void {
    this.root.visible = on;
  }

  dispose(): void {
    const seen = new Set<THREE.BufferGeometry>();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !seen.has(m.geometry)) {
        seen.add(m.geometry);
        m.geometry.dispose();
      }
    });
    // The shared materials go with the round; the next sleigh builds fresh ones.
    if (mats) for (const m of Object.values(mats)) m.dispose();
    mats = null;
  }
}
