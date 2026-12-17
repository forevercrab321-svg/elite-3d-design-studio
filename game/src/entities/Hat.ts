import * as THREE from 'three';
import type { HatId } from '../config/cosmetics';

/**
 * Hat decorations (cosmetic only): a small procedural prop sitting on the machine's roof,
 * behind the googly eyes. Parented to the model root (1 unit = machine diameter) and re-seated
 * on every tier change from the bounds of the parts actually shown at that tier.
 * Built from a handful of primitives with shared materials: 2–4 draw calls per machine.
 */
const std = (color: number, roughness = 0.45, metalness = 0, emissive = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity: emissive ? 0.6 : 0 });

let mats: Record<string, THREE.MeshStandardMaterial> | null = null;
function M(): Record<string, THREE.MeshStandardMaterial> {
  mats ??= {
    magenta: std(0xff3bb0, 0.5),
    yellow: std(0xffd23b, 0.5),
    orange: std(0xff6a13, 0.55),
    white: std(0xf4f2ec, 0.6),
    black: std(0x1a1b1d, 0.7),
    red: std(0xd8282f, 0.45),
    blue: std(0x2f6fd8, 0.45),
    green: std(0x3fbf5a, 0.45),
    gold: std(0xe0b040, 0.22, 1),
    gem: std(0xd0103a, 0.1, 0.2, 0x60001a),
    // Santa hat: brushed felt (matte, a touch of sheen) and a soft fur trim.
    felt: std(0x9c0c14, 0.78),
    fur: std(0xf5f1ea, 1),
  };
  return mats;
}

function mesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/** Hat geometry with its base at y = 0 and about 0.3 units wide. */
function build(id: HatId): { group: THREE.Group; spin: THREE.Object3D | null } {
  const g = new THREE.Group();
  const m = M();
  let spin: THREE.Object3D | null = null;
  if (id === 'party') {
    const cone = mesh('Hat_Party_Cone', new THREE.ConeGeometry(0.11, 0.3, 20, 1, true), m.magenta, 0, 0.15, 0);
    const band = mesh('Hat_Party_Band', new THREE.TorusGeometry(0.075, 0.012, 8, 20).rotateX(Math.PI / 2), m.yellow, 0, 0.1, 0);
    const pom = mesh('Hat_Party_Pom', new THREE.SphereGeometry(0.035, 12, 8), m.yellow, 0, 0.31, 0);
    g.add(cone, band, pom);
    g.rotation.z = 0.25; // jaunty
  } else if (id === 'cone') {
    g.add(mesh('Hat_Cone_Base', new THREE.BoxGeometry(0.26, 0.025, 0.26), m.orange, 0, 0.012, 0));
    g.add(mesh('Hat_Cone_Body', new THREE.CylinderGeometry(0.018, 0.1, 0.32, 18), m.orange, 0, 0.18, 0));
    g.add(mesh('Hat_Cone_Stripe', new THREE.CylinderGeometry(0.052, 0.066, 0.05, 18), m.white, 0, 0.19, 0));
    g.rotation.z = -0.18;
  } else if (id === 'chef') {
    g.add(mesh('Hat_Chef_Band', new THREE.CylinderGeometry(0.1, 0.1, 0.12, 20), m.white, 0, 0.06, 0));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      g.add(mesh(`Hat_Chef_Puff_${i}`, new THREE.SphereGeometry(0.07, 12, 8), m.white, Math.cos(a) * 0.06, 0.17, Math.sin(a) * 0.06));
    }
    g.add(mesh('Hat_Chef_Top', new THREE.SphereGeometry(0.08, 12, 8), m.white, 0, 0.2, 0));
  } else if (id === 'propeller') {
    const cap = new THREE.SphereGeometry(0.11, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const a = mesh('Hat_Prop_CapA', cap, m.red);
    const b = mesh('Hat_Prop_CapB', new THREE.SphereGeometry(0.111, 16, 8, 0, Math.PI, 0, Math.PI / 2), m.blue);
    b.rotation.y = Math.PI / 2;
    g.add(a, b, mesh('Hat_Prop_Stem', new THREE.CylinderGeometry(0.008, 0.008, 0.07, 8), m.black, 0, 0.14, 0));
    const rotor = new THREE.Group();
    rotor.name = 'Hat_Prop_Rotor';
    rotor.position.y = 0.175;
    rotor.add(mesh('Hat_Prop_BladeA', new THREE.BoxGeometry(0.26, 0.006, 0.035), m.yellow), mesh('Hat_Prop_Hub', new THREE.SphereGeometry(0.014, 8, 6), m.green));
    g.add(rotor);
    spin = rotor;
  } else if (id === 'crown') {
    g.add(mesh('Hat_Crown_Ring', new THREE.CylinderGeometry(0.12, 0.11, 0.07, 24, 1, true), m.gold, 0, 0.035, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.add(mesh(`Hat_Crown_Spike_${i}`, new THREE.ConeGeometry(0.028, 0.08, 6), m.gold, Math.cos(a) * 0.11, 0.105, Math.sin(a) * 0.11));
      if (i % 2 === 0) g.add(mesh(`Hat_Crown_Gem_${i}`, new THREE.SphereGeometry(0.018, 10, 8), m.gem, Math.cos(a) * 0.118, 0.035, Math.sin(a) * 0.118));
    }
  } else if (id === 'santa') {
    santaHat(g, m.felt, m.fur);
  }
  return { group: g, spin };
}

/** Soft, rounded tufts (a few low-frequency waves, no spiky per-vertex noise). */
function fluff(x: number, y: number, z: number): number {
  return 0.5 + 0.25 * Math.sin(x * 61 + z * 23) * Math.sin(y * 57 + x * 19) + 0.25 * Math.sin(z * 71 - y * 37 + 1.3);
}

/** Push every vertex out along its normal by up to `amp` (fur). */
function fuzz(geo: THREE.BufferGeometry, amp: number): THREE.BufferGeometry {
  const p = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    const k = (fluff(p.getX(i), p.getY(i), p.getZ(i)) - 0.5) * amp;
    p.setXYZ(i, p.getX(i) + n.getX(i) * k, p.getY(i) + n.getY(i) * k, p.getZ(i) + n.getZ(i) * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Santa hat: a soft felt cone that flops over towards the back (−Z is the machine's front), with
 * one loose fold halfway up, a thick fur band and a fur pom-pom on the tip. The cone's centre line
 * bends progressively (0 → ~115°) and every ring of the cone is rotated with it, so the felt keeps
 * its thickness through the bend instead of shearing.
 */
function santaHat(g: THREE.Group, felt: THREE.Material, fur: THREE.Material): void {
  const H = 0.38;
  const R = 0.106;
  const RINGS = 14;
  const SEG = 22;
  const BEND = 2.0;
  const pos: number[] = [];
  const idx: number[] = [];
  // Centre line: integrate the bend angle along the height.
  const centre: THREE.Vector3[] = [];
  const angle: number[] = [];
  let cy = 0;
  let cz = 0;
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    const phi = BEND * Math.pow(t, 1.7);
    if (i > 0) {
      const prev = angle[i - 1];
      const mid = (prev + phi) / 2;
      cy += Math.cos(mid) * (H / RINGS);
      cz += Math.sin(mid) * (H / RINGS);
    }
    centre.push(new THREE.Vector3(0, cy, cz));
    angle.push(phi);
  }
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    // Taper to a soft tip, a loose fold at ~55 % and a slight squash where it bends.
    const fold = 1 + 0.09 * Math.exp(-(((t - 0.55) / 0.07) ** 2));
    const r = Math.max(0.012, R * Math.pow(1 - t, 0.9)) * fold;
    const phi = angle[i];
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      const lx = Math.cos(a) * r * (1 + 0.05 * Math.sin(a * 3 + t * 5) * t);
      const lz = Math.sin(a) * r;
      // Ring in the plane perpendicular to the centre line (rotated by phi about X).
      pos.push(centre[i].x + lx, centre[i].y - lz * Math.sin(phi), centre[i].z + lz * Math.cos(phi));
    }
  }
  for (let i = 0; i < RINGS; i++)
    for (let j = 0; j < SEG; j++) {
      const a = i * (SEG + 1) + j;
      const b = a + SEG + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const cone = new THREE.BufferGeometry();
  cone.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cone.setIndex(idx);
  cone.computeVertexNormals();
  const tip = centre[RINGS];
  g.add(mesh('Hat_Santa_Felt', cone, felt, 0, 0.03, 0));
  g.add(mesh('Hat_Santa_Band', fuzz(new THREE.TorusGeometry(R + 0.006, 0.032, 14, 36).rotateX(Math.PI / 2), 0.014), fur, 0, 0.034, 0));
  g.add(mesh('Hat_Santa_Pom', fuzz(new THREE.SphereGeometry(0.04, 18, 14), 0.012), fur, 0, tip.y + 0.03 - 0.014, tip.z + 0.01));
  g.rotation.z = 0.12; // a little rakish
}

/** Bounds of the meshes shown at the current tier, in `root` space, ignoring decorations. */
export function visibleBounds(root: THREE.Object3D): THREE.Box3 | null {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || o.userData.decoration) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox;
      if (bb && !bb.isEmpty() && [bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z].every(Number.isFinite)) box.union(bb.clone().applyMatrix4(m.matrixWorld));
    }
    for (const c of o.children) walk(c);
  };
  for (const c of root.children) walk(c); // the root itself may be blinking (respawn)
  if (box.isEmpty()) return null;
  const inv = root.matrixWorld.clone().invert();
  return new THREE.Box3().setFromPoints([box.min.clone().applyMatrix4(inv), box.max.clone().applyMatrix4(inv)]);
}

const ray = new THREE.Raycaster();

export class Hat {
  readonly group: THREE.Group;
  private readonly spin: THREE.Object3D | null;
  private placedTier = -1;
  private bob = 0;

  constructor(
    private readonly root: THREE.Object3D,
    id: HatId,
  ) {
    const { group, spin } = build(id);
    this.group = group;
    this.spin = spin;
    group.name = `DECO_Hat_${id}`;
    group.userData.decoration = true;
    group.visible = false;
    root.add(group);
  }

  /**
   * Sit behind the eyes on the roof (the model's front is -Z). The seat height is found by casting
   * a ray straight down through the hat's spot onto the parts shown at this tier, body-kit roof
   * parts included: the hat rests on whatever is really under it (tier 4's narrow exhaust stacks
   * used to lift every hat into the air when it sat on the top of the bounds). `lift` is only the
   * fallback when nothing is under the spot.
   */
  place(tier: number, lift = 0): void {
    if (tier === this.placedTier) return;
    const b = visibleBounds(this.root);
    if (!b) return;
    this.placedTier = tier;
    this.group.visible = true;
    const z = b.max.z * 0.35;
    const seat = this.seatHeight(z, b.max.y + 0.5);
    this.group.position.set(0, seat !== null ? seat - 0.012 : b.max.y - 0.01 + lift, z);
    this.group.scale.setScalar(1.5);
  }

  /**
   * Seat height under the hat band in root space, or null: rays straight down through the centre
   * and six points on the band, median of the hits. A thin part (a shark fin, an antenna) under
   * one ray no longer lifts the whole hat onto its tip.
   */
  private seatHeight(z: number, from: number): number | null {
    const root = this.root;
    root.updateMatrixWorld(true);
    const targets: THREE.Object3D[] = [];
    const walk = (o: THREE.Object3D) => {
      if (!o.visible || o === this.group || o.name === 'FX_GooglyEyes') return;
      if ((o as THREE.Mesh).isMesh) targets.push(o);
      for (const c of o.children) walk(c);
    };
    for (const c of root.children) walk(c);
    const band = 0.11 * 1.5;
    const pts: [number, number][] = [[0, z]];
    for (let i = 0; i < 6; i++) pts.push([Math.cos((i / 6) * Math.PI * 2) * band, z + Math.sin((i / 6) * Math.PI * 2) * band]);
    const hits: number[] = [];
    for (const [x, pz] of pts) {
      const origin = root.localToWorld(new THREE.Vector3(x, from, pz));
      const dir = root.localToWorld(new THREE.Vector3(x, from - 1, pz)).sub(origin);
      const far = dir.length() * (from + 1);
      ray.set(origin, dir.normalize());
      ray.far = far;
      const hit = ray.intersectObjects(targets, false)[0];
      if (hit) hits.push(root.worldToLocal(hit.point.clone()).y);
    }
    if (!hits.length) return null;
    hits.sort((a, b) => a - b);
    return hits[Math.floor(hits.length / 2)];
  }

  update(dt: number, speed: number, jolt: number): void {
    if (this.spin) this.spin.rotation.y += dt * (6 + Math.abs(speed) * 3);
    // A little wobble from speed and hits.
    this.bob += dt * (4 + Math.abs(speed));
    this.group.rotation.x = Math.sin(this.bob) * 0.04 * Math.min(1, Math.abs(speed) * 0.3) + jolt * 0.2;
  }
}
