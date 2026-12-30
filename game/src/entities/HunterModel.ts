import * as THREE from 'three';
import { APP_CAST } from './hunterCastApp';
import { SITE_CAST } from './hunterCastSite';
import { NOMINAL_H, canvasTex, type Cls, type Dangle, type EyeSpots, type HunterKind, type HunterPose, type Look, type PoseT } from './hunterKit';

export type { HunterKind, HunterPose } from './hunterKit';

/**
 * Halloween hunters (docs/halloween-mode.md): three stylised cartoon horror villains that chase
 * the machines in the second half of the Halloween round.
 *
 * Two casts share this rig and every gameplay number (reach, speed, height):
 *   hunterCastSite.ts — the website and the portals (the Creative Director's original three);
 *   hunterCastApp.ts  — the iOS / Android apps: original characters made for the stores
 *                       (App Review 2.1 / 5.2: no likeness of a real person or a film character).
 *
 * Art direction (threejs-aaa-graphics-builder, hero-character recipe): silhouette first (each
 * villain reads by shape and colour block from the top-down gameplay camera), sculpted smooth
 * forms instead of stacked primitives (lathed torsos and skirts, deformed head and jaw shapes),
 * real joints (shoulder / elbow / hip / knee / neck pivots), four-finger cartoon hands, layered
 * costume parts (lapels, collars, pockets, cuffs, seams), expressive faces (eyelids, brows, irises
 * with highlights). Materials: vertex-coloured skin / cloth / gloss / metal classes shared by all
 * hunters, plus a moonlit rim and a little self-light so faces still read in the night scene.
 *
 * Built at a nominal 2.6 m (head ≈ 1/3 of the height) and scaled to `height`. Root origin at the
 * feet; heading 0 faces −Z (heading h faces (−sin h, −cos h)) like PlayerModel; character right = +X.
 * Each rig segment is one mesh with one geometry group per material class.
 */
// Vite folds the condition, so each bundle holds one cast only (tools/build-portal.mjs checks the app's).
const CAST = import.meta.env?.VITE_PORTAL === 'native' ? APP_CAST : SITE_CAST;
let MATS: Record<Cls, THREE.Material> | null = null;
const mats = (): Record<Cls, THREE.Material> => (MATS ??= CAST.materials());

/** Write a pair in place (the pose arrays are reused every frame). */
function set2(a: [number, number] | number[], x: number, y: number): void {
  a[0] = x;
  a[1] = y;
}
const tmpPose: PoseT = { spine: 0, neck: 0, tilt: 0, shL: [0, 0], shR: [0, 0], elL: 0, elR: 0 };

let GLOW_TEX: THREE.Texture | null | undefined;
function glowTex(): THREE.Texture | null {
  if (GLOW_TEX !== undefined) return GLOW_TEX;
  GLOW_TEX = canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.6)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  });
  return GLOW_TEX;
}

// ──────────────────────────────────────────────────────────────── model ──
/** Exponential ease of one joint angle (monomorphic named access: no per-frame closure). */
function easeX(g: THREE.Object3D, k: number, target: number): void {
  const r = g.rotation;
  r.x += (target - r.x) * k;
}
function easeZ(g: THREE.Object3D, k: number, target: number): void {
  const r = g.rotation;
  r.z += (target - r.z) * k;
}

export class HunterModel {
  readonly root = new THREE.Group();
  readonly kind: HunterKind;
  private readonly body = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly neck = new THREE.Group();
  private readonly shL = new THREE.Group();
  private readonly shR = new THREE.Group();
  private readonly elL = new THREE.Group();
  private readonly elR = new THREE.Group();
  private readonly hipL = new THREE.Group();
  private readonly hipR = new THREE.Group();
  private readonly knL = new THREE.Group();
  private readonly knR = new THREE.Group();
  private readonly scale: number;
  private readonly look: Look;
  private readonly dangles: { g: THREE.Group; mode: Dangle['mode']; sh: THREE.Group; el: THREE.Group }[] = [];
  private phase = 0;
  private time = 0;
  private sparkT = 0;
  /** Creepy head jerks: next jerk time and the current snapped offset. */
  private twitchAt = 1;
  private twitch = 0;
  private sparks: THREE.LineSegments | null = null;
  private glow: THREE.Sprite | null = null;
  private readonly own: THREE.Material[] = [];
  private ownTex: THREE.Texture | null = null;
  private readonly eyeGlows: THREE.Sprite[] = [];

  constructor(kind: HunterKind, height = NOMINAL_H) {
    this.kind = kind;
    this.scale = height / NOMINAL_H;
    this.look = CAST.looks[kind];
    const s = this.look.spec;
    const m = mats();
    const parts = this.look.build(s);
    this.root.name = `Hunter_${kind}`;
    this.root.scale.setScalar(this.scale);
    this.root.add(this.body);
    this.body.add(this.pelvis);
    this.pelvis.position.y = s.hipY;
    this.pelvis.add(parts.pelvis.build('pelvis', m), this.spine, this.hipL, this.hipR);
    this.spine.add(parts.torso.build('torso', m), this.neck, this.shL, this.shR);
    this.neck.position.y = s.neckY;
    const head = parts.head.build('head', m);
    head.position.y = s.headY;
    this.neck.add(head);
    for (const [sh, el, up, fo, sx] of [[this.shL, this.elL, parts.upperL, parts.foreL, -1], [this.shR, this.elR, parts.upperR, parts.foreR, 1]] as const) {
      sh.position.set(sx * s.shoulderX, s.shoulderY, 0);
      sh.add(up.build('upperArm', m), el);
      el.position.y = -s.upper;
      el.add(fo.build('forearm', m));
    }
    for (const [hp, kn, th, sh, sx] of [[this.hipL, this.knL, parts.thighL, parts.shinL, -1], [this.hipR, this.knR, parts.thighR, parts.shinR, 1]] as const) {
      hp.position.set(sx * s.hipX, -0.04, 0);
      hp.add(th.build('thigh', m), kn);
      kn.position.y = -s.thigh;
      kn.add(sh.build('shin', m));
    }
    if (this.look.sparksY !== undefined) this.addSparks(this.look.sparksY);
    for (const d of parts.dangles ?? []) {
      const g = new THREE.Group();
      g.position.set(...d.at);
      g.add(d.kit.build('dangle', m));
      ({ head, foreL: this.elL, foreR: this.elR })[d.on].add(g);
      const right = d.on === 'foreR';
      this.dangles.push({ g, mode: d.mode, sh: right ? this.shR : this.shL, el: right ? this.elR : this.elL });
      const tex = d.glow && glowTex();
      if (d.glow && tex) {
        const sm = new THREE.SpriteMaterial({ map: tex, color: d.glow.color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        this.own.push(sm);
        const sp = new THREE.Sprite(sm);
        sp.position.set(...d.glow.at);
        sp.scale.setScalar(d.glow.size);
        g.add(sp);
      }
    }
    this.addEyeGlow(head, parts.eyes ?? [], parts.eyeGlow ?? 0xff3040);
  }

  /** Additive glow over each eye: the villains' eyes burn in the dark. */
  private addEyeGlow(head: THREE.Object3D, spots: EyeSpots, color: number): void {
    const tex = glowTex();
    if (!tex) return;
    const m = new THREE.SpriteMaterial({ map: tex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.own.push(m);
    for (const [x, y, z] of spots) {
      const sp = new THREE.Sprite(m);
      sp.position.set(x, y, z - 0.03);
      sp.scale.setScalar(0.22);
      head.add(sp);
      this.eyeGlows.push(sp);
    }
  }

  private addSparks(tipY: number): void {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 6 * 2 * 3), 3));
    const lm = new THREE.LineBasicMaterial({ color: 0xcff2ff, transparent: true, opacity: 0.95, toneMapped: false });
    this.sparks = new THREE.LineSegments(geo, lm);
    this.sparks.frustumCulled = false;
    const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    let tex: THREE.Texture | null = null;
    if (c) {
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(220,245,255,1)');
      gr.addColorStop(0.35, 'rgba(120,200,255,0.55)');
      gr.addColorStop(1, 'rgba(60,120,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      tex = new THREE.CanvasTexture(c);
    }
    const sm = new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.glow = new THREE.Sprite(sm);
    this.glow.scale.setScalar(0.32);
    this.glow.position.set(0, tipY, -0.02);
    this.sparks.position.set(0, tipY, -0.02);
    this.elR.add(this.glow, this.sparks);
    this.own.push(lm, sm);
    this.ownTex = tex; // per-model canvas texture: freed in dispose() (leaked one per round before)
  }

  private redrawSparks(): void {
    const sp = this.sparks;
    if (!sp) return;
    const a = sp.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = a.array as Float32Array;
    let o = 0;
    for (let b = 0; b < 3; b++) {
      let x = 0;
      let y = 0;
      let z = 0;
      const dx = (Math.random() - 0.5) * 0.12;
      const dy = -0.05 - Math.random() * 0.06;
      const dz = (Math.random() - 0.5) * 0.12;
      for (let i = 0; i < 6; i++) {
        const nx = x + dx + (Math.random() - 0.5) * 0.06;
        const ny = y + dy * 0.5 + (Math.random() - 0.5) * 0.05;
        const nz = z + dz + (Math.random() - 0.5) * 0.06;
        arr[o] = x;
        arr[o + 1] = y;
        arr[o + 2] = z;
        arr[o + 3] = nx;
        arr[o + 4] = ny;
        arr[o + 5] = nz;
        o += 6;
        x = nx;
        y = ny;
        z = nz;
      }
    }
    a.needsUpdate = true;
  }

  update(dt: number, x: number, z: number, heading: number, speed: number, groundY: number, pose: HunterPose, riseT = 1): void {
    this.time += dt;
    const t = this.time;
    this.root.position.set(x, groundY, z);
    this.root.rotation.y = heading;
    const run = pose === 'chase' || pose === 'lunge' ? Math.min(1, speed / (4.5 * this.scale)) : 0;
    this.phase += ((speed / this.scale) / 1.7) * Math.PI * 2 * dt;
    const ph = this.phase;
    const base = this.look.idle;
    const p = tmpPose;
    p.spine = base.spine - 0.28 * run;
    p.neck = base.neck + 0.15 * run;
    p.tilt = base.tilt;
    p.shL[0] = base.shL[0];
    p.shL[1] = base.shL[1];
    p.shR[0] = base.shR[0];
    p.shR[1] = base.shR[1];
    p.elL = base.elL;
    p.elR = base.elR;
    // Arm swing: free arms pump against the legs; the prop arm and cuffed arms swing a little.
    const swing = Math.sin(ph) * 0.9 * run;
    if (this.look.arms === 'cuffed') {
      p.shL[0] += Math.abs(swing) * 0.15;
      p.shR[0] += Math.abs(swing) * 0.15;
    } else {
      p.shL[0] += 0.45 * run - swing * 0.2; // reaching claw, barely swinging
      p.elL -= 0.15 * run;
      if (this.look.arms === 'swing') p.shR[0] += swing * 0.25 + 0.25 * run;
      else p.shR[0] += Math.sin(ph * 2) * 0.25 * run - 0.1 * run; // the knife stabs in time
    }
    let legA = 0.75 * run;
    let bodyY = Math.abs(Math.sin(ph)) * 0.07 * run;
    let riseOff = 0;
    if (pose === 'idle') {
      const br = Math.sin(t * 1.8);
      p.spine += br * 0.02;
      p.neck += Math.sin(t * 0.7) * 0.06;
      p.tilt += Math.sin(t * 0.5) * 0.08;
      bodyY += br * 0.008;
    } else if (pose === 'lunge') {
      p.spine = -0.55;
      p.neck = 0.35;
      set2(p.shL, 1.55, -0.1);
      if (this.look.arms === 'raised') set2(p.shR, 2.9, 0.2);
      else set2(p.shR, 1.5, 0.1);
      p.elL = 0.15;
      p.elR = this.look.arms === 'raised' ? 0.5 : 0.15;
      legA = Math.max(legA, 0.6);
    } else if (pose === 'grab') {
      const j = Math.sin(t * 40) * 0.05;
      p.spine = -0.35;
      p.neck = 0.2;
      set2(p.shL, 1.35 + j, 0.3);
      set2(p.shR, 1.35 - j, -0.3);
      p.elL = 0.55;
      p.elR = 0.55;
      legA = 0;
    } else if (pose === 'rise') {
      const e = riseT * riseT * (3 - 2 * riseT);
      riseOff = -(1 - e) * 1.05 * NOMINAL_H;
      const wob = Math.sin(t * 9) * (1 - e) * 0.2;
      p.spine = -0.25 + wob;
      p.neck = 0.4;
      p.tilt = wob;
      set2(p.shL, 2.7 + Math.sin(t * 7) * 0.3, -0.25);
      set2(p.shR, 2.7 - Math.sin(t * 7) * 0.3, 0.25);
      p.elL = 0.6;
      p.elR = 0.6;
      legA = 0;
    }
    // Every second or two the head snaps to a new crooked angle, then slowly settles.
    if (t >= this.twitchAt && pose !== 'rise') {
      this.twitchAt = t + 0.8 + Math.random() * 1.8;
      this.twitch = (Math.random() - 0.5) * 0.7;
      this.neck.rotation.z = p.tilt + this.twitch;
    }
    this.twitch *= Math.exp(-1.2 * dt);
    p.tilt += this.twitch;
    const k = 1 - Math.exp(-14 * dt);
    this.body.position.y += (bodyY + riseOff - this.body.position.y) * (pose === 'rise' ? 1 : k);
    easeX(this.spine, k, p.spine);
    easeZ(this.spine, k, p.tilt * 0.3);
    this.spine.rotation.y = Math.sin(ph) * 0.15 * run;
    easeX(this.neck, k, p.neck);
    easeZ(this.neck, k, p.tilt);
    easeX(this.shL, k, p.shL[0]);
    easeZ(this.shL, k, p.shL[1]);
    easeX(this.shR, k, p.shR[0]);
    easeZ(this.shR, k, p.shR[1]);
    easeX(this.elL, k, p.elL);
    easeX(this.elR, k, p.elR);
    // Legs: thighs swing opposite, knees fold on the back swing.
    const sL = Math.sin(ph);
    const sR = -sL;
    easeX(this.hipL, k, sL * legA);
    easeX(this.hipR, k, sR * legA);
    easeX(this.knL, k, -(0.15 + 1.1 * Math.max(0, -Math.cos(ph))) * (legA > 0 ? run || 0.6 : 0) - (pose === 'grab' ? 0.25 : 0));
    easeX(this.knR, k, -(0.15 + 1.1 * Math.max(0, Math.cos(ph))) * (legA > 0 ? run || 0.6 : 0) - (pose === 'grab' ? 0.25 : 0));
    for (const { g, mode, sh, el } of this.dangles) {
      if (mode === 'plumb') {
        // Cancel the arm's pitch so it hangs from the hand, then let it swing with the steps.
        g.rotation.x = -(this.spine.rotation.x + sh.rotation.x + el.rotation.x) + Math.sin(ph + 0.8) * 0.35 * run + Math.sin(t * 1.6) * 0.06;
        g.rotation.z = -sh.rotation.z + Math.sin(t * 1.1) * 0.05;
      } else {
        easeX(g, k * 0.45, 0.22 * run + Math.sin(ph * 2) * 0.1 * run);
        easeZ(g, k * 0.45, -this.neck.rotation.z * 0.6 + Math.sin(t * 1.3) * 0.03);
      }
    }
    const pulse = 0.2 + Math.sin(t * 5.3) * 0.03 + (Math.random() < 0.02 ? 0.08 : 0);
    for (const g of this.eyeGlows) g.scale.setScalar(pulse);
    // Baton: flickering glow and redrawn sparks.
    if (this.glow) {
      (this.glow.material as THREE.SpriteMaterial).opacity = 0.65 + Math.random() * 0.35;
      this.glow.scale.setScalar(0.26 + Math.random() * 0.12);
      this.sparkT -= dt;
      if (this.sparkT <= 0) {
        this.sparkT = 0.045;
        this.redrawSparks();
      }
    }
  }

  setVisible(v: boolean): void {
    this.root.visible = v;
  }

  dispose(): void {
    this.root.parent?.remove(this.root);
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
    });
    for (const m of this.own) m.dispose();
    this.ownTex?.dispose();
  }
}
