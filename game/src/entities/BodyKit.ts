import * as THREE from 'three';
import type { KitId, PatternId } from '../config/cosmetics';
import { visibleBounds } from './Hat';

/**
 * Body kits (cosmetic only): bolt-on shapes that change how the machine reads — a shark fin,
 * dragon horns, a pumpkin dome, a fire ladder… — plus painted liveries (flames, lava, galaxy).
 * Collision, reach and every stat come from the vehicle definition and the machine's diameter,
 * never from these meshes.
 *
 * Parts hang on four anchors re-seated on every tier change from the bounds of the parts shown
 * at that tier (like hats): roof (top centre), front (−Z face), rear (+Z face) and both sides.
 * Built from a handful of primitives over shared per-kit materials: about 2–5 draw calls each.
 * Authored in the model's unit space (1 = machine diameter, forward = −Z).
 */
type Anchor = 'roof' | 'front' | 'rear' | 'left' | 'right';

const std = (color: number, roughness = 0.45, metalness = 0, emissive = 0, intensity = 1.2) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity: emissive ? intensity : 0 });

let mats: Record<string, THREE.MeshStandardMaterial> | null = null;
function M(): Record<string, THREE.MeshStandardMaterial> {
  mats ??= {
    sharkGrey: std(0x5d7486, 0.35, 0.1),
    belly: std(0xe9edf0, 0.5),
    toothWhite: std(0xfbfaf4, 0.3),
    gill: std(0x1d262e, 0.7),
    gold: std(0xe0b040, 0.25, 1),
    red: std(0xc8202a, 0.4),
    whisker: std(0xf3d36b, 0.4, 0.3),
    pumpkin: std(0xf07a14, 0.55),
    stem: std(0x4f7a2a, 0.7),
    leaf: std(0x3f8f3a, 0.6),
    ladder: std(0xd8dde3, 0.25, 1),
    sirenRed: std(0x400000, 0.3, 0, 0xff2020, 2.2),
    sirenBlue: std(0x000830, 0.3, 0, 0x2a6bff, 2.2),
    hose: std(0xe8d9a8, 0.7),
    beak: std(0xff8c1a, 0.45),
    duckYellow: std(0xffd23b, 0.5),
    waffle: std(0xd9a35b, 0.75),
    scoopPink: std(0xff9ec4, 0.6),
    scoopMint: std(0x9ef0c8, 0.6),
    scoopVanilla: std(0xfff3d6, 0.6),
    cherry: std(0xd0102a, 0.2),
    panel: std(0x1b2a5a, 0.25, 0.6),
    panelFrame: std(0xc9ced6, 0.35, 0.9),
    dish: std(0xeef1f4, 0.4, 0.3),
    white: std(0xf4f5f6, 0.4),
    black: std(0x15171a, 0.5),
  };
  return mats;
}

function mesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  return m;
}

/** A flat profile (in the z–y plane) extruded to `width` along x, centred. */
function fin(pts: [number, number][], width: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (const [z, y] of pts.slice(1)) s.lineTo(z, y);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelThickness: width * 0.3, bevelSize: width * 0.3, bevelSegments: 2 });
  g.translate(0, 0, -width / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}

interface Built {
  parts: Partial<Record<Anchor, THREE.Group>>;
  /** Height the roof part adds (a hat sits on top of it). */
  roofLift: number;
  /** Animated bits: siren lamps blink, the dish turns. */
  blink: THREE.MeshStandardMaterial[];
  spin: THREE.Object3D | null;
}

function build(id: KitId): Built {
  const m = M();
  const parts: Partial<Record<Anchor, THREE.Group>> = {};
  const at = (a: Anchor) => (parts[a] ??= new THREE.Group());
  const blink: THREE.MeshStandardMaterial[] = [];
  let spin: THREE.Object3D | null = null;
  let roofLift = 0;
  if (id === 'shark') {
    // Swept dorsal fin, crescent tail, a row of teeth along the intake and three gill slits a side.
    at('roof').add(mesh('Kit_Shark_Dorsal', fin([[0.22, 0], [-0.1, 0], [0.08, 0.42], [0.18, 0.38]], 0.045), m.sharkGrey));
    roofLift = 0.16;
    at('rear').add(mesh('Kit_Shark_Tail', fin([[0, 0.02], [0.16, 0.24], [0.3, 0.38], [0.2, 0.12], [0.28, -0.1], [0.06, -0.02]], 0.04), m.sharkGrey));
    for (let i = 0; i < 9; i++) at('front').add(mesh('Kit_Shark_Tooth', new THREE.ConeGeometry(0.022, 0.06, 6), m.toothWhite, -0.24 + i * 0.06, 0, -0.012, Math.PI));
    for (const side of ['left', 'right'] as const) for (let i = 0; i < 3; i++) at(side).add(mesh('Kit_Shark_Gill', new THREE.BoxGeometry(0.012, 0.11, 0.018), m.gill, 0, 0, -0.16 + i * 0.05, 0.25));
  } else if (id === 'dragon') {
    // Shanghai lion-dance dragon: gold spine spikes, swept horns and whiskers, a curling tail.
    for (let i = 0; i < 5; i++) at('roof').add(mesh('Kit_Dragon_Spike', new THREE.ConeGeometry(0.05, 0.16 + (i === 2 ? 0.06 : 0), 6), m.gold, 0, 0.07, -0.24 + i * 0.12, -0.35));
    roofLift = 0.08;
    for (const s of [-1, 1]) {
      at('front').add(mesh('Kit_Dragon_Horn', new THREE.ConeGeometry(0.04, 0.32, 8), m.gold, s * 0.2, 0.3, 0.08, 0.6, 0, -s * 0.45));
      const w = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * 0.12, -0.02, -0.06), new THREE.Vector3(s * 0.26, 0.04, -0.04), new THREE.Vector3(s * 0.34, 0.12, 0.02)]);
      at('front').add(mesh('Kit_Dragon_Whisker', new THREE.TubeGeometry(w, 16, 0.011, 6), m.whisker, s * 0.12, 0.02, 0));
    }
    const tail = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.05, 0.12), new THREE.Vector3(0.08, 0.16, 0.22), new THREE.Vector3(0.02, 0.28, 0.2), new THREE.Vector3(-0.06, 0.24, 0.12)]);
    at('rear').add(mesh('Kit_Dragon_Tail', new THREE.TubeGeometry(tail, 28, 0.05, 8), m.red));
    at('rear').add(mesh('Kit_Dragon_TailTuft', new THREE.ConeGeometry(0.05, 0.1, 8), m.gold, -0.08, 0.22, 0.1, 0, 0, 1.6));
  } else if (id === 'pumpkin') {
    // Ribbed jack-o'-lantern dome with a curly stem and a leaf.
    const rib = new THREE.SphereGeometry(0.28, 24, 14);
    const p = rib.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 + 0.07 * Math.cos(a * 8);
      p.setXYZ(i, x * k, p.getY(i) * 0.72, z * k);
    }
    rib.computeVertexNormals();
    at('roof').add(mesh('Kit_Pumpkin_Dome', rib, m.pumpkin, 0, 0.14, 0.04));
    at('roof').add(mesh('Kit_Pumpkin_Stem', new THREE.CylinderGeometry(0.025, 0.04, 0.12, 8), m.stem, 0, 0.37, 0.04, 0.25));
    at('roof').add(mesh('Kit_Pumpkin_Leaf', new THREE.SphereGeometry(0.09, 10, 6).scale(1, 0.15, 0.6), m.leaf, 0.09, 0.34, 0.06, 0, 0.5, 0.4));
    roofLift = 0.42;
  } else if (id === 'firetruck') {
    // Roof ladder, a red-blue siren bar up front and a hose reel on each side.
    const ladder = at('roof');
    for (const s of [-1, 1]) ladder.add(mesh('Kit_Fire_LadderRail', new THREE.BoxGeometry(0.02, 0.02, 0.62), m.ladder, s * 0.09, 0.05, 0.08));
    for (let i = 0; i < 8; i++) ladder.add(mesh('Kit_Fire_LadderRung', new THREE.CylinderGeometry(0.008, 0.008, 0.18, 6), m.ladder, 0, 0.05, -0.2 + i * 0.08, 0, 0, Math.PI / 2));
    for (const s of [-1, 1]) ladder.add(mesh('Kit_Fire_LadderPost', new THREE.BoxGeometry(0.02, 0.05, 0.02), m.ladder, s * 0.09, 0.02, 0.3));
    ladder.add(mesh('Kit_Fire_SirenBase', new THREE.BoxGeometry(0.34, 0.03, 0.07), m.black, 0, 0.015, -0.24));
    ladder.add(mesh('Kit_Fire_SirenL', new THREE.BoxGeometry(0.13, 0.05, 0.06), m.sirenRed, -0.08, 0.05, -0.24));
    ladder.add(mesh('Kit_Fire_SirenR', new THREE.BoxGeometry(0.13, 0.05, 0.06), m.sirenBlue, 0.08, 0.05, -0.24));
    blink.push(m.sirenRed, m.sirenBlue);
    roofLift = 0.07;
    for (const side of ['left', 'right'] as const) {
      at(side).add(mesh('Kit_Fire_HoseReel', new THREE.TorusGeometry(0.07, 0.03, 8, 18), m.hose, 0, 0, 0.08, 0, Math.PI / 2, 0));
      at(side).add(mesh('Kit_Fire_ReelHub', new THREE.CylinderGeometry(0.035, 0.035, 0.05, 12), m.red, 0, 0, 0.08, 0, 0, Math.PI / 2));
    }
  } else if (id === 'duck') {
    // Rubber duck: flat orange beak, a perky tail and two little wings.
    at('front').add(mesh('Kit_Duck_Beak', new THREE.SphereGeometry(0.2, 16, 10).scale(1, 0.32, 0.8), m.beak, 0, 0.26, 0.06));
    at('rear').add(mesh('Kit_Duck_Tail', new THREE.ConeGeometry(0.16, 0.34, 12).scale(1, 1, 0.5), m.duckYellow, 0, 0.12, 0.06, -0.6));
    for (const [side, s] of [['left', -1], ['right', 1]] as const) at(side).add(mesh('Kit_Duck_Wing', new THREE.SphereGeometry(0.2, 14, 10).scale(0.22, 0.5, 1), m.duckYellow, s * 0.02, 0.02, 0.1, 0.35, 0, s * 0.15));
  } else if (id === 'icecream') {
    // Ice-cream truck: a giant waffle cone with three scoops and a cherry on the roof.
    const cone = at('roof');
    cone.add(mesh('Kit_Ice_Cone', new THREE.ConeGeometry(0.1, 0.24, 14).rotateX(Math.PI), m.waffle, 0, 0.12, 0));
    cone.add(mesh('Kit_Ice_ScoopA', new THREE.SphereGeometry(0.1, 14, 10), m.scoopPink, 0, 0.26, 0));
    cone.add(mesh('Kit_Ice_ScoopB', new THREE.SphereGeometry(0.085, 14, 10), m.scoopMint, 0.02, 0.38, 0.01));
    cone.add(mesh('Kit_Ice_ScoopC', new THREE.SphereGeometry(0.07, 14, 10), m.scoopVanilla, -0.01, 0.48, 0));
    cone.add(mesh('Kit_Ice_Cherry', new THREE.SphereGeometry(0.028, 10, 8), m.cherry, 0, 0.56, 0));
    roofLift = 0.58;
  } else if (id === 'rover') {
    // Moon rover: folding solar wings on both sides and a turning dish antenna.
    for (const [side, s] of [['left', -1], ['right', 1]] as const) {
      const g = at(side);
      g.add(mesh('Kit_Rover_Arm', new THREE.BoxGeometry(0.1, 0.02, 0.03), m.panelFrame, s * 0.05, 0.06, 0));
      g.add(mesh('Kit_Rover_Panel', new THREE.BoxGeometry(0.3, 0.012, 0.42), m.panel, s * 0.25, 0.08, 0, 0, 0, s * 0.18));
      g.add(mesh('Kit_Rover_PanelFrame', new THREE.BoxGeometry(0.31, 0.008, 0.012), m.panelFrame, s * 0.25, 0.09, 0, 0, 0, s * 0.18));
    }
    const dish = new THREE.Group();
    dish.name = 'Kit_Rover_Dish';
    dish.add(mesh('Kit_Rover_DishMast', new THREE.CylinderGeometry(0.012, 0.014, 0.12, 8), m.panelFrame, 0, 0.06, 0));
    dish.add(mesh('Kit_Rover_DishBowl', new THREE.SphereGeometry(0.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), m.dish, 0, 0.13, 0, -1.9));
    at('roof').add(dish);
    spin = dish;
    roofLift = 0.12;
  } else if (id === 'police') {
    // Patrol car: light bar on the roof, white doors over a black shell.
    at('roof').add(mesh('Kit_Police_BarBase', new THREE.BoxGeometry(0.4, 0.03, 0.08), m.black, 0, 0.015, -0.05));
    at('roof').add(mesh('Kit_Police_LampR', new THREE.BoxGeometry(0.17, 0.055, 0.07), m.sirenRed, -0.1, 0.055, -0.05));
    at('roof').add(mesh('Kit_Police_LampB', new THREE.BoxGeometry(0.17, 0.055, 0.07), m.sirenBlue, 0.1, 0.055, -0.05));
    blink.push(m.sirenRed, m.sirenBlue);
    roofLift = 0.06;
    for (const side of ['left', 'right'] as const) at(side).add(mesh('Kit_Police_Door', new THREE.BoxGeometry(0.012, 0.16, 0.4), m.white, 0, 0, 0.02));
  }
  return { parts, roofLift, blink, spin };
}

/** Height of the free roof deck over the shell per tier (PlayerModel: shell 0.73, hopper grate 0.87, cage and light bar). */
const ROOF_Y: Record<number, number> = { 1: 0.735, 2: 0.87, 3: 0.875, 4: 0.97 };
/** Outer face of the shell's flank (PlayerModel Body_Shell: 0.58 wide plus its bevel). */
const SHELL_HALF_WIDTH = 0.34;

export class BodyKit {
  private readonly parts: Partial<Record<Anchor, THREE.Group>>;
  private readonly blink: THREE.MeshStandardMaterial[];
  private readonly spin: THREE.Object3D | null;
  private readonly roofLift: number;
  private scale = 1;
  private placedTier = -1;
  private t = 0;

  constructor(
    private readonly root: THREE.Object3D,
    readonly id: KitId,
  ) {
    const b = build(id);
    this.parts = b.parts;
    this.blink = b.blink;
    this.spin = b.spin;
    this.roofLift = b.roofLift;
    for (const [anchor, g] of Object.entries(this.parts)) {
      g.name = `DECO_Kit_${id}_${anchor}`;
      g.userData.decoration = true; // not part of the bounds hats and eyes sit on
      g.visible = false;
      root.add(g);
    }
  }

  /** Re-seat every anchor from the bounds of the parts shown at this tier. */
  place(tier: number): void {
    if (tier === this.placedTier) return;
    const b = visibleBounds(this.root);
    if (!b) return;
    this.placedTier = tier;
    const h = b.max.y;
    // Bigger tiers are wider: the kit grows a little with them so it keeps reading.
    const s = Math.max(1, Math.min(1.5, Math.sqrt((b.max.x - b.min.x) / 0.74)));
    this.scale = s;
    // Roof: the deck the tier's parts leave free over the shell (hopper grate, cage, light bar),
    // not the top of the bounds — tier 4's narrow exhaust stacks would lift it into the air.
    // Sides: the shell's own flank, inside the wheels and track pods.
    const roofY = ROOF_Y[tier] ?? h;
    const seat: Record<Anchor, [number, number, number]> = {
      roof: [0, roofY - 0.01, 0.06],
      front: [0, h * 0.42, b.min.z],
      rear: [0, Math.min(h * 0.62, 0.62), b.max.z],
      left: [-SHELL_HALF_WIDTH, 0.56, 0],
      right: [SHELL_HALF_WIDTH, 0.56, 0],
    };
    for (const [anchor, g] of Object.entries(this.parts) as [Anchor, THREE.Group][]) {
      g.position.set(...seat[anchor]);
      g.scale.setScalar(s);
      g.visible = true;
    }
  }

  /** How much higher a hat sits because of the roof part, at the current scale. */
  get lift(): number {
    return this.roofLift * this.scale;
  }

  update(dt: number): void {
    this.t += dt;
    if (this.spin) this.spin.rotation.y += dt * 1.5;
    // Sirens alternate red and blue twice a second.
    if (this.blink.length === 2) {
      const on = Math.sin(this.t * Math.PI * 4) > 0;
      this.blink[0].emissiveIntensity = on ? 3 : 0.3;
      this.blink[1].emissiveIntensity = on ? 0.3 : 3;
    }
  }
}

/**
 * Painted liveries: canvas textures for the shell (map) and, for glowing ones, its emissive map.
 * Tileable, so they read on every shell piece whatever its UV orientation. Cached per id.
 */
const patternCache = new Map<PatternId, { map: THREE.Texture; emissive?: THREE.Texture }>();
export function liveryTextures(id: PatternId): { map: THREE.Texture; emissive?: THREE.Texture } {
  const hit = patternCache.get(id);
  if (hit) return hit;
  const N = 256;
  const canvas = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    draw(g);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(2.5, 2.5);
    return t;
  };
  // Deterministic noise so every client paints the same livery.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let out: { map: THREE.Texture; emissive?: THREE.Texture };
  if (id === 'flames') {
    const draw = (g: CanvasRenderingContext2D, glow: boolean) => {
      g.fillStyle = glow ? '#000' : '#141418';
      g.fillRect(0, 0, N, N);
      // Three rows of licking flame tongues, red to yellow.
      for (let row = 0; row < 3; row++) {
        const y0 = row * (N / 3) + N / 3;
        for (const [col, w] of [['#e2261d', 1], ['#ff7a1a', 0.7], ['#ffd33b', 0.42]] as const) {
          g.fillStyle = glow ? (col === '#ffd33b' ? '#ffb020' : '#601000') : col;
          g.beginPath();
          g.moveTo(0, y0);
          for (let x = 0; x <= N; x += N / 8) {
            const peak = y0 - (N / 3.2) * w * (0.7 + 0.3 * Math.sin(x * 0.07 + row));
            g.quadraticCurveTo(x + N / 32, peak, x + N / 16, y0 - (N / 14) * w);
          }
          g.lineTo(N, y0);
          g.closePath();
          g.fill();
        }
      }
    };
    out = { map: canvas((g) => draw(g, false)), emissive: canvas((g) => draw(g, true)) };
  } else if (id === 'lava') {
    const cracks: [number, number][][] = [];
    for (let i = 0; i < 14; i++) {
      const pts: [number, number][] = [[rnd() * N, rnd() * N]];
      for (let k = 0; k < 6; k++) pts.push([pts[k][0] + (rnd() - 0.5) * 70, pts[k][1] + (rnd() - 0.5) * 70]);
      cracks.push(pts);
    }
    const draw = (g: CanvasRenderingContext2D, glow: boolean) => {
      g.fillStyle = glow ? '#000' : '#26201d';
      g.fillRect(0, 0, N, N);
      if (!glow) for (let i = 0; i < 300; i++) {
        g.fillStyle = `rgba(${60 + rnd() * 30},${48 + rnd() * 20},${40 + rnd() * 15},0.5)`;
        g.fillRect(rnd() * N, rnd() * N, 3 + rnd() * 8, 3 + rnd() * 8);
      }
      for (const [w, col] of [[7, glow ? '#a01800' : '#7a1a08'], [3, glow ? '#ffb020' : '#ff8a1a']] as const) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.lineJoin = 'round';
        for (const pts of cracks) {
          for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) {
            g.beginPath();
            g.moveTo(pts[0][0] + ox, pts[0][1] + oy);
            for (const [x, y] of pts.slice(1)) g.lineTo(x + ox, y + oy);
            g.stroke();
          }
        }
      }
    };
    out = { map: canvas((g) => draw(g, false)), emissive: canvas((g) => draw(g, true)) };
  } else {
    // galaxy: deep violet nebula with stars that glow.
    const stars = Array.from({ length: 140 }, () => [rnd() * N, rnd() * N, rnd()] as const);
    const blobs = Array.from({ length: 6 }, () => [rnd() * N, rnd() * N, 40 + rnd() * 60, rnd()] as const);
    const draw = (g: CanvasRenderingContext2D, glow: boolean) => {
      g.fillStyle = glow ? '#000' : '#140c2e';
      g.fillRect(0, 0, N, N);
      if (!glow) for (const [x, y, r, k] of blobs) {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, k > 0.5 ? 'rgba(160,60,220,0.55)' : 'rgba(40,110,230,0.5)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, N, N);
      }
      for (const [x, y, k] of stars) {
        g.fillStyle = k > 0.85 ? '#fff6c8' : '#cfe0ff';
        g.fillRect(x, y, k > 0.9 ? 2.5 : 1.3, k > 0.9 ? 2.5 : 1.3);
      }
    };
    out = { map: canvas((g) => draw(g, false)), emissive: canvas((g) => draw(g, true)) };
  }
  patternCache.set(id, out);
  return out;
}
