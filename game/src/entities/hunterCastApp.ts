import * as THREE from 'three';
import { Kit, P, baseMats, box, buildFace, canvasTex, common, cyl, deform, ell, lathe as latheUp, limb, onHead, smooth, stylise, torsoZ, tube, type Cast, type Parts, type Spec } from './hunterKit';

/**
 * The apps' cast (iOS / Android): three original monsters. No real person, no film character.
 *
 *   shock    — Dr. Zap: a living light bulb screwed into a hazard-yellow rubber coat. The filament
 *              is its face. Two Tesla coils on its back, black rubber gloves, a sparking zap fork.
 *   cannibal — The Midnight Chef: a huge pot-bellied purple ghoul with bat ears, tusks and a curled
 *              moustache, a crooked toque that flops as it runs, a ladle and a pot lid.
 *   motel    — The Motel Keeper: a lanky ghost bellhop in burgundy and brass with a pillbox hat, a
 *              giant room key held high and a green lantern that swings from its hand.
 *
 * Silhouettes, from the gameplay camera: round bulb between two coils · wide with a tall hat ·
 * thin with a raised key. Colour blocks: yellow · white and purple · burgundy.
 */

const checkTex = () =>
  canvasTex(
    64,
    64,
    (g) => {
      g.fillStyle = '#f2ead8';
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = 'rgba(222,96,24,0.62)';
      g.fillRect(0, 0, 32, 64);
      g.fillRect(0, 0, 64, 32);
    },
    [9, 7],
  );
const tagTex = () =>
  canvasTex(96, 128, (g) => {
    g.fillStyle = '#f0d9a0';
    g.fillRect(0, 0, 96, 128);
    g.strokeStyle = '#6a1a2a';
    g.lineWidth = 7;
    g.strokeRect(7, 7, 82, 114);
    g.fillStyle = '#6a1a2a';
    g.font = 'bold 58px serif';
    g.textAlign = 'center';
    g.fillText('13', 48, 84);
  });

const BRASS = P('metal', 0xd9a441);
const COPPER = P('metal', 0xc8703a);
const STEEL = P('metal', 0xc4ccd4);
const BLACK = P('gloss', 0x17191d);

/** A lathe faces outward only when its profile runs bottom to top: accept either order. */
const lathe: typeof latheUp = (pts, ...a) => latheUp(pts[0][1] > pts[pts.length - 1][1] ? [...pts].reverse() : pts, ...a);

/** Flat shape in the XY plane, extruded and bevelled, front face towards −Z. */
function plate(pts: [number, number][], depth: number, bevel = 0.008): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 }).rotateY(Math.PI);
}

// ───────────────────────────────────────────────────────────── Dr. Zap ──
function buildZap(s: Spec): Parts {
  const coat = P('rubber', 0xf2b61c);
  const coatDark = P('cloth', 0xb97a10);
  const p = common(s, { top: coat, sleeve: coat, leg: P('cloth', 0x2c3440), shoe: BLACK, cuff: coatDark });
  const front = (x: number, y: number) => torsoZ(s, x, y);
  // Rubber coat: a flared skirt open at the front, storm flap with toggles, big pockets, hazard hem.
  const open = 0.24;
  const skirt = (pts: [number, number][]) => lathe(pts, 36, Math.PI + open, Math.PI * 2 - open * 2);
  p.pelvis.add(skirt([[0.31, 0.04], [0.36, -0.16], [0.43, -0.36], [0.5, -0.52]]), coat, 0, 0, 0, 0, 0, 0, 1.05, 1, 0.88);
  p.pelvis.add(skirt([[0.485, -0.47], [0.512, -0.53], [0.49, -0.545]]), BLACK, 0, 0, 0, 0, 0, 0, 1.05, 1, 0.88);
  p.pelvis.add(new THREE.TorusGeometry(0.325, 0.03, 8, 36).rotateX(Math.PI / 2), BLACK, 0, 0.02, 0, 0, 0, 0, 1.05, 1.2, s.flat * 1.03); // belt
  p.pelvis.add(plate([[-0.06, -0.05], [0.06, -0.05], [0.06, 0.05], [-0.06, 0.05]], 0.025), BRASS, 0, 0.02, -0.325 * s.flat);
  for (const sx of [-1, 1]) {
    p.pelvis.add(ell(0.1, 0.1, 0.03, 18, 12), coatDark, sx * 0.27, -0.2, -0.27, 0.2, sx * -0.75, 0);
    p.pelvis.add(cyl(0.02, 0.02, 0.02, 12), BLACK, sx * 0.275, -0.15, -0.3, Math.PI / 2, 0, 0);
  }
  p.torso.add(box(0.13, 0.5, 0.025), coatDark, 0, 0.33, front(0, 0.33) - 0.006, 0.02, 0, 0);
  // Lightning emblem across the chest.
  p.torso.add(plate([[0.05, 0.17], [-0.09, -0.02], [-0.01, -0.02], [-0.05, -0.17], [0.1, 0.035], [0.015, 0.035]], 0.03), P('glow', 0x9ff2ff), 0, 0.4, front(0, 0.42) - 0.01);
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) p.torso.add(limb(0.016, 0.016, 0.075, 8), BLACK, sx * 0.13, 0.58 - i * 0.2, front(sx * 0.13, 0.58 - i * 0.2) - 0.01, 0, 0, sx * 1.57);
  // Neck: a brass lamp socket with a screw thread and bolts, on a rubber yoke.
  p.torso.add(lathe([[0.3, 0.64], [0.27, 0.74], [0.2, 0.79], [0.18, 0.8]], 32), BLACK, 0, 0, 0, 0, 0, 0, 1.1, 1, 0.95);
  p.torso.add(lathe([[0.2, 0.77], [0.215, 0.79], [0.215, 0.85], [0.17, 0.87]], 32), BRASS);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    p.torso.add(ell(0.022, 0.022, 0.022, 10, 8), COPPER, Math.sin(a) * 0.216, 0.82, Math.cos(a) * 0.216);
  }
  // Back: battery box and two Tesla coils rising past the shoulders.
  p.torso.add(box(0.46, 0.44, 0.16), P('gloss', 0x39424f), 0, 0.42, 0.34);
  p.torso.add(box(0.5, 0.05, 0.19), BLACK, 0, 0.2, 0.34);
  p.torso.add(box(0.5, 0.05, 0.19), BLACK, 0, 0.64, 0.34);
  p.torso.add(plate([[-0.09, -0.06], [0.09, -0.06], [0.09, 0.06], [-0.09, 0.06]], 0.01), P('glow', 0x62e8c0), 0, 0.44, 0.44);
  for (const sx of [-1, 1]) {
    const lean = -sx * 0.52;
    const at = (h: number): [number, number, number] => [sx * 0.24 - Math.sin(lean) * h, 0.66 + Math.cos(lean) * h, 0.36];
    p.torso.add(cyl(0.05, 0.065, 0.64, 16), P('gloss', 0x5a2c18), ...at(0.3), 0, 0, lean);
    for (let i = 0; i < 12; i++) p.torso.add(new THREE.TorusGeometry(0.072 - i * 0.0015, 0.016, 8, 20).rotateX(Math.PI / 2), COPPER, ...at(0.05 + i * 0.046), 0, 0, lean);
    p.torso.add(new THREE.TorusGeometry(0.125, 0.05, 10, 24).rotateX(Math.PI / 2), STEEL, ...at(0.64), 0, 0, lean);
    p.torso.add(ell(0.06, 0.06, 0.06, 14, 10), P('glow', 0xbff6ff), ...at(0.71));
    p.torso.add(tube([[sx * 0.19, 0.5, 0.42], [sx * 0.36, 0.36, 0.34], [sx * 0.36, 0.1, 0.1], [sx * 0.31, 0.02, -0.05]], 0.02, 18, 6), BLACK); // cable to the belt
  }
  // Head: a dark plasma core in a glass bulb; filament eyes and a lightning grin on the core.
  const r = s.head;
  const bulb: [number, number][] = [];
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * Math.PI;
    const y = -Math.cos(a) * r[1];
    bulb.push([Math.sin(a) * r[0] * (1 - 0.42 * smooth(0.02, -r[1], y)), y]);
  }
  p.head.add(lathe([[0.15, -r[1] - 0.05], [0.19, -r[1] + 0.04], ...bulb.filter(([, y]) => y > -r[1] * 0.86)], 40), P('glass', 0xc8f4ff), 0, 0, 0, 0, 0, 0, 1.07, 1.07, 1.07);
  p.head.add(deform(ell(r[0] * 0.95, r[1] * 0.95, r[2] * 0.95, 40, 28), (v) => {
    const k = 1 - 0.42 * smooth(0.02, -r[1], v.y);
    v.x *= k;
    v.z *= k;
  }), P('gloss', 0x0c2b48));
  const on = (yaw: number, pitch: number, out = 0.0): [number, number, number] => onHead([r[0] * 0.96, r[1] * 0.96, r[2] * 0.96], yaw, pitch, -out);
  const hot = P('glow', 0xeaffff);
  const arc = P('glow', 0x5fe0ff);
  p.eyes = [];
  for (const sx of [-1, 1]) {
    // Slanted angry eyes: a solid hot wedge with a coil of filament over it.
    const c = on(sx * 0.4, 0.12);
    p.head.add(ell(0.095, 0.062, 0.022, 20, 12), arc, c[0], c[1], c[2], 0, sx * -0.4, sx * 0.38);
    p.head.add(ell(0.062, 0.038, 0.02, 16, 10), hot, c[0] * 1.02, c[1], c[2] * 1.03, 0, sx * -0.4, sx * 0.38);
    p.head.add(tube([on(sx * 0.13, 0.17, 0.008), on(sx * 0.36, 0.33, 0.012), on(sx * 0.66, 0.5, 0.008)], 0.02, 12, 6), arc); // brow
    p.eyes.push([c[0], c[1], c[2] - 0.02]);
  }
  p.eyeGlow = 0x6fdcff;
  const zig: [number, number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8 - 0.5;
    const q = on(u * 1.35, -0.34 + u * u + (i % 2 ? -0.075 : 0.075), 0.012);
    const k = 1 - 0.42 * smooth(0.02, -r[1], q[1]);
    zig.push([q[0] * k, q[1], q[2] * k - 0.006]);
  }
  for (let i = 0; i < 8; i++) p.head.add(tube([zig[i], zig[i].map((v, j) => (v + zig[i + 1][j]) / 2) as [number, number, number], zig[i + 1]], 0.02, 3, 6), i % 2 ? arc : hot);
  for (const q of zig) p.head.add(ell(0.021, 0.021, 0.021, 8, 6), hot, q[0], q[1], q[2]);
  // Thread and crown: copper cap with two bent lightning rods.
  for (let i = 0; i < 3; i++) p.head.add(new THREE.TorusGeometry(0.175 - i * 0.008, 0.018, 8, 28).rotateX(Math.PI / 2), BRASS, 0, -r[1] - 0.005 - i * 0.03, 0);
  p.head.add(lathe([[0, 0.13], [0.03, 0.12], [0.06, 0.06], [0.15, 0.0], [0.16, -0.035]], 28), COPPER, 0, r[1] * 1.03, 0);
  for (const sx of [-1, 1]) {
    p.head.add(tube([[sx * 0.07, r[1] + 0.03, 0], [sx * 0.2, r[1] + 0.13, 0.01], [sx * 0.17, r[1] + 0.24, 0.02], [sx * 0.27, r[1] + 0.34, 0.03]], 0.014, 16, 6), STEEL);
    p.head.add(ell(0.036, 0.036, 0.036, 12, 10), P('glow', 0xbff6ff), sx * 0.27, r[1] + 0.35, 0.03);
  }
  // Gauntlets: flared orange cuffs; the zap fork in the right fist.
  for (const fk of [p.foreL, p.foreR]) fk.add(lathe([[0.1, -s.fore + 0.02], [0.125, -s.fore + 0.09], [0.15, -s.fore + 0.17], [0.135, -s.fore + 0.175]], 24), P('gloss', 0x2a2e36));
  const y0 = -s.fore - 0.06;
  p.foreR.add(cyl(0.035, 0.04, 0.22, 14), P('gloss', 0xd8442c), 0, y0 - 0.02, -0.02);
  p.foreR.add(cyl(0.05, 0.05, 0.03, 16), BLACK, 0, y0 - 0.14, -0.02);
  p.foreR.add(cyl(0.022, 0.022, 0.16, 10), STEEL, 0, y0 - 0.22, -0.02);
  p.foreR.add(tube([[0, y0 - 0.56, -0.13], [0, y0 - 0.38, -0.13], [0, y0 - 0.3, -0.02], [0, y0 - 0.38, 0.09], [0, y0 - 0.56, 0.09]], 0.022, 24, 8), STEEL);
  for (const z of [-0.13, 0.09]) p.foreR.add(ell(0.036, 0.036, 0.036, 12, 10), P('glow', 0xbff6ff), 0, y0 - 0.58, z);
  return p;
}

// ─────────────────────────────────────────────────────── The Midnight Chef ──
function buildChef(s: Spec): Parts {
  const jacket = P('cloth', 0xf3efe4);
  const plum = P('cloth', 0x5a2470);
  const p = common(s, { top: jacket, sleeve: jacket, leg: P('cloth', 0x2b2836), shoe: P('gloss', 0x3a2418), cuff: plum });
  const front = (x: number, y: number) => torsoZ(s, x, y);
  // Double-breasted jacket: crossed front panel, two button rows, plum piping, neckerchief.
  p.torso.add(tube([[-0.2, 0.7, front(-0.18, 0.66) + 0.03], [-0.22, 0.52, front(-0.22, 0.5) - 0.008], [-0.21, 0.36, front(-0.21, 0.36) - 0.008]], 0.014, 16, 6), plum);
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) p.torso.add(ell(0.032, 0.032, 0.018, 14, 10), P('gloss', 0x35203f), sx * 0.14, 0.64 - i * 0.12, front(sx * 0.14, 0.64 - i * 0.12) - 0.012);
  p.torso.add(new THREE.TorusGeometry(0.2, 0.055, 10, 28).rotateX(Math.PI / 2), P('cloth', 0xe8671c), 0, 0.77, -0.01, 0.12, 0, 0, 1.05, 1, 0.95);
  for (const sx of [-1, 1]) p.torso.add(limb(0.045, 0.02, 0.2, 10), P('cloth', 0xe8671c), sx * 0.03, 0.74, front(0, 0.7) - 0.03, 0.25, 0, sx * 0.35);
  // Gingham apron tied round the belly, with a pocket and a bow at the back.
  const ap = s.torso.map(([q, y]): [number, number] => [q * 1.045 + 0.004, y]).filter(([, y]) => y > -0.12 && y < 0.36);
  p.torso.add(lathe(ap, 32, Math.PI - 1.05, 2.1), P('check', 0xffffff), 0, 0, 0, 0, 0, 0, s.torsoW, 1, s.flat);
  p.pelvis.add(lathe([[0.4, 0.06], [0.44, -0.12], [0.45, -0.32], [0.44, -0.34]], 32, Math.PI - 0.95, 1.9), P('check', 0xffffff), 0, 0, 0, 0, 0, 0, s.torsoW, 1, s.flat);
  const wy = 0.33;
  const wr = (s.torso.find(([, y]) => y >= wy)?.[0] ?? 0.4) * 1.06;
  p.torso.add(new THREE.TorusGeometry(wr, 0.026, 8, 44).rotateX(Math.PI / 2), P('cloth', 0xe8671c), 0, wy, 0, 0, 0, 0, s.torsoW, 1, s.flat);
  for (const sx of [-1, 1]) {
    p.torso.add(ell(0.13, 0.07, 0.035, 14, 10), P('cloth', 0xe8671c), sx * 0.12, wy + 0.02, wr * s.flat + 0.04, 0, 0, sx * 0.3);
    p.torso.add(limb(0.035, 0.03, 0.26, 10), P('cloth', 0xe8671c), sx * 0.05, wy, wr * s.flat + 0.05, 0.1, 0, sx * 0.25);
  }
  // Head: broad, heavy-jawed, no neck; bat ears, snub nose, tusks, curled moustache.
  const r = s.head;
  p.head.add(deform(ell(r[0], r[1], r[2], 44, 32), (v) => {
    const low = smooth(0.06, -r[1] * 0.8, v.y);
    v.x *= 1 + 0.2 * low;
    v.z *= 1 + 0.1 * low;
  }), s.skin);
  const skinDark = P('skin', 0x6a4590);
  for (const sx of [-1, 1]) {
    const ear = deform(new THREE.ConeGeometry(0.13, 0.36, 20, 6), (v) => {
      v.z *= 0.35;
      v.x += 0.05 * Math.sin((v.y + 0.18) * 6);
    });
    p.head.add(ear, s.skin, sx * (r[0] + 0.1), 0.14, 0.03, 0, 0, sx * -0.95);
    p.head.add(new THREE.ConeGeometry(0.075, 0.24, 14).scale(1, 1, 0.3), P('skin', 0xd77fa0), sx * (r[0] + 0.08), 0.12, -0.012, 0, 0, sx * -0.95);
    p.head.add(ell(0.13, 0.085, 0.05, 16, 12), skinDark, sx * 0.3, -0.12, -r[2] * 0.79, 0, sx * -0.65, 0); // cheeks
  }
  p.eyeGlow = 0xffb52e;
  p.eyes = buildFace(p.head, s, { iris: P('glow', 0xffc23a), glowIris: true, sclera: P('gloss', 0xf6ecc0), eyeY: 0.2, eyeX: 0.36, eyeSize: 0.092, lid: 0.45, brow: P('cloth', 0x1c1226), browAngle: 0.55, browY: 0.2, grin: 'wide' });
  p.head.add(ell(0.105, 0.075, 0.09, 20, 14), skinDark, 0, -0.0, -r[2] * 1.05);
  for (const sx of [-1, 1]) {
    p.head.add(ell(0.022, 0.018, 0.012, 10, 8), P('gloss', 0x24122e), sx * 0.04, -0.022, -r[2] * 1.05 - 0.078);
    // Moustache: a thick stroke that thins out into a curl.
    const m: [number, number, number][] = [[sx * 0.015, -0.075, -r[2] * 1.1], [sx * 0.14, -0.1, -r[2] * 1.07], [sx * 0.27, -0.06, -r[2] * 0.97], [sx * 0.345, 0.02, -r[2] * 0.87]];
    p.head.add(tube(m, 0.03, 20, 8), P('gloss', 0x17101f));
    p.head.add(new THREE.TorusGeometry(0.04, 0.017, 8, 18, 4.6), P('gloss', 0x17101f), sx * 0.31, 0.04, -r[2] * 0.89, 0, sx * -0.6, sx > 0 ? -1.4 : -0.2);
    const t = onHead(r, sx * 0.36, -0.5, -0.03);
    p.head.add(new THREE.ConeGeometry(0.036, 0.16, 12), P('gloss', 0xfff3d2), t[0] * 1.08, t[1] + 0.05, t[2], -0.1, 0, sx * -0.16); // tusk
  }
  // Toque: a plum band on the head; the tall pleated crown flops on its own pivot.
  const bandY = r[1] * 0.74;
  p.head.add(lathe([[0.295, -0.06], [0.315, -0.05], [0.315, 0.09], [0.295, 0.1]], 36), plum, 0, bandY, 0.02, -0.06, 0, 0);
  p.head.add(new THREE.TorusGeometry(0.062, 0.02, 8, 22, 3.9), P('glow', 0xffd66a), 0, bandY + 0.02, -0.31, 0, 0, 1.2); // crescent badge
  const hat = new Kit();
  const pleats = 11;
  hat.add(deform(lathe([[0.29, -0.02], [0.29, 0.1], [0.31, 0.24], [0.4, 0.34], [0.43, 0.44], [0.4, 0.55], [0.27, 0.62], [0.1, 0.64], [0, 0.64]], 66), (v) => {
    const a = Math.atan2(v.x, v.z);
    const k = 1 + 0.075 * Math.cos(a * pleats) * smooth(0.0, 0.3, v.y) * (1 - smooth(0.6, 0.64, v.y));
    v.x = v.x * k + 0.2 * v.y * v.y * 1.6; // leans over to one side
    v.z = v.z * k + 0.05 * v.y;
    v.y -= Math.max(0, v.x) * 0.22 * smooth(0.3, 0.6, v.y);
  }), jacket);
  p.dangles = [{ on: 'head', kit: hat, at: [0, bandY + 0.09, 0.02], mode: 'flop' }];
  // Ladle in the right fist, pot lid on the left forearm.
  const y0 = -s.fore - 0.06;
  p.foreR.add(cyl(0.028, 0.032, 0.3, 12), P('gloss', 0x6b3c1c), 0, y0 - 0.02, -0.02);
  p.foreR.add(cyl(0.02, 0.022, 0.42, 10), STEEL, 0, y0 - 0.36, -0.02);
  p.foreR.add(new THREE.SphereGeometry(0.17, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), P('metal', 0xb9c2cb), 0, y0 - 0.6, -0.15, -1.57, 0, 0, 1, 1, 1);
  p.foreR.add(new THREE.SphereGeometry(0.155, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), P('gloss', 0x5a6470), 0, y0 - 0.6, -0.153, -1.57, 0, 0, 0.98, 0.9, 0.98);
  p.foreR.add(new THREE.TorusGeometry(0.168, 0.014, 8, 32), P('metal', 0xe2e8ee), 0, y0 - 0.6, -0.158);
  p.foreR.add(ell(0.148, 0.148, 0.03, 24, 12), P('glow', 0x8fe04a), 0, y0 - 0.6, -0.135); // glowing slime soup
  p.foreL.add(lathe([[0, 0.09], [0.06, 0.088], [0.2, 0.055], [0.29, 0.0], [0.3, -0.015], [0.285, -0.02]], 40), P('metal', 0xcf7a42), -0.13, -s.fore * 0.62, -0.02, 0, 0, Math.PI / 2);
  p.foreL.add(new THREE.TorusGeometry(0.29, 0.018, 8, 40), P('metal', 0xe8a868), -0.13, -s.fore * 0.62, -0.02, 0, Math.PI / 2, 0);
  p.foreL.add(ell(0.045, 0.045, 0.045, 14, 10), BLACK, -0.26, -s.fore * 0.62, -0.02);
  return p;
}

// ─────────────────────────────────────────────────────── The Motel Keeper ──
function buildKeeper(s: Spec): Parts {
  const coat = P('cloth', 0x8a1c36);
  const coatDark = P('cloth', 0x55101f);
  const p = common(s, { top: coat, sleeve: coat, leg: P('cloth', 0x24202c), shoe: BLACK, cuff: coatDark });
  const front = (x: number, y: number) => torsoZ(s, x, y);
  // Tailcoat: short front, two long pointed tails, brass frogging and epaulettes.
  p.pelvis.add(lathe([[0.25, 0.06], [0.285, -0.08], [0.3, -0.16]], 32), coat, 0, 0, 0, 0, 0, 0, 1, 1, 0.86);
  p.pelvis.add(new THREE.TorusGeometry(0.3, 0.014, 6, 40).rotateX(Math.PI / 2), BRASS, 0, -0.16, 0, 0, 0, 0, 1, 1, 0.86);
  for (const sx of [-1, 1]) {
    const tail = deform(new THREE.PlaneGeometry(0.31, 0.78, 6, 12), (v) => {
      const d = (0.39 - v.y) / 0.78; // 0 top … 1 tip
      v.x = v.x * (1 - 0.8 * smooth(0.55, 1, d)) + sx * 0.05 * d;
      v.z = 0.07 * d + 0.05 * d * d - v.x * v.x * 0.8;
    });
    p.pelvis.add(tail, coatDark, sx * 0.15, -0.44, 0.24, 0, sx * 0.2, 0);
    p.torso.add(lathe([[0.02, 0.03], [0.09, 0.022], [0.115, 0.0], [0.11, -0.01]], 24), BRASS, sx * s.shoulderX, s.shoulderY + 0.055, 0, 0, 0, sx * -0.35);
    for (let i = 0; i < 9; i++) {
      const a = (i / 8 - 0.5) * 3.0 + (sx > 0 ? Math.PI / 2 : -Math.PI / 2);
      p.torso.add(limb(0.011, 0.008, 0.075, 6), BRASS, sx * s.shoulderX + Math.sin(a) * 0.105, s.shoulderY + 0.035 - Math.abs(Math.sin(a)) * 0.03, Math.cos(a) * 0.105);
    }
  }
  for (const sk of [p.shinL, p.shinR]) sk.add(cyl(s.legR * 0.98, s.legR * 1.1, 0.13, 16), P('cloth', 0xe9e4d6), 0, -s.shin + 0.09, -0.01); // spats
  for (let i = 0; i < 5; i++) {
    const y = 0.62 - i * 0.125;
    const w = 0.13 - i * 0.012;
    for (const sx of [-1, 1]) p.torso.add(ell(0.024, 0.024, 0.016, 12, 8), BRASS, sx * w, y, front(sx * w, y) - 0.01);
    p.torso.add(tube([[-w, y, front(-w, y) - 0.006], [0, y - 0.018, front(0, y) - 0.012], [w, y, front(w, y) - 0.006]], 0.008, 10, 5), BRASS);
  }
  p.torso.add(lathe([[0.15, 0.71], [0.145, 0.8], [0.125, 0.86], [0.12, 0.86]], 28), coatDark); // stand collar
  p.torso.add(new THREE.TorusGeometry(0.128, 0.011, 6, 28).rotateX(Math.PI / 2), BRASS, 0, 0.86, 0);
  for (const fk of [p.foreL, p.foreR]) fk.add(new THREE.TorusGeometry(s.armR * 1.04, 0.011, 6, 20).rotateX(Math.PI / 2), BRASS, 0, -s.fore + 0.1, 0);
  // Head: a long, see-in-the-dark ghost face with hollow sockets, drooping cheeks and a wisp of a tail.
  const r = s.head;
  p.head.add(deform(ell(r[0], r[1], r[2], 40, 32), (v) => {
    const low = smooth(-0.05, -r[1], v.y);
    v.x *= 1 - 0.28 * low + 0.06 * Math.exp(-(((v.y + 0.12) / 0.1) ** 2));
    v.y -= 0.07 * low; // long chin
  }), s.skin);
  const hollow = P('gloss', 0x0d2226);
  p.eyes = [];
  for (const sx of [-1, 1]) {
    const c = onHead(r, sx * 0.4, 0.08, 0.012);
    p.head.add(deform(ell(0.098, 0.135, 0.035, 22, 16), (v) => {
      v.x *= 1 - 0.25 * smooth(0, 0.13, v.y); // tear-drop hollows
    }), hollow, c[0], c[1], c[2], 0, sx * -0.4, sx * 0.12);
    p.head.add(ell(0.036, 0.042, 0.02, 14, 10), P('glow', 0x9dffc4), c[0] * 1.04 - sx * 0.012, c[1] - 0.012, c[2] - 0.03);
    p.eyes.push([c[0] * 1.04, c[1] - 0.012, c[2] - 0.05]);
    p.head.add(tube([onHead(r, sx * 0.14, 0.42, -0.012), onHead(r, sx * 0.36, 0.53, -0.014), onHead(r, sx * 0.62, 0.38, -0.012)], 0.016, 12, 6), P('cloth', 0x2f5a58)); // worried brows
    p.head.add(tube([onHead(r, sx * 0.24, -0.16, -0.004), onHead(r, sx * 0.4, -0.3, -0.006), onHead(r, sx * 0.38, -0.5, -0.004)], 0.012, 10, 6), P('skin', 0x74aaa6)); // cheek folds
    p.head.add(ell(0.045, 0.1, 0.03, 12, 10), s.skin, sx * r[0] * 0.98, 0, 0.02, 0, 0, sx * -0.15);
  }
  p.eyeGlow = 0x5dffa6;
  p.head.add(limb(0.03, 0.045, 0.15, 12), s.skin, 0, 0.05, -r[2] * 0.97, 0.2, 0, 0); // long nose
  // Heavy, never-closing lids: the night shift has lasted a few hundred years.
  for (const sx of [-1, 1]) {
    const c = onHead(r, sx * 0.4, 0.08, 0.004);
    p.head.add(new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.112, 0.15, 0.07), P('skin', 0x7fb9b4), c[0], c[1] + 0.012, c[2], 0.22, sx * -0.4, sx * -0.2);
    const b = onHead(r, sx * 0.4, -0.27, -0.002);
    p.head.add(ell(0.07, 0.028, 0.018, 14, 8), P('skin', 0x6d9fa6), b[0], b[1], b[2], 0, sx * -0.4, sx * 0.2);
  }
  // A thin, polite smile with one gold tooth.
  p.head.add(tube([-0.5, -0.28, 0, 0.28, 0.5].map((u) => {
    const q = onHead(r, u, -0.62 + u * u * 0.75, -0.004);
    return [q[0] * 0.95, q[1] - 0.03, q[2] - 0.004] as [number, number, number];
  }), 0.015, 20, 6), hollow);
  const gold = onHead(r, 0.2, -0.6, -0.012);
  p.head.add(box(0.034, 0.036, 0.016), P('metal', 0xffcf5a), gold[0] * 0.95, gold[1] - 0.035, gold[2], 0, -0.2, 0);
  // Ectoplasm: curling side whiskers and a chin wisp that drift off like smoke.
  const wisp = P('skin', 0xd6fbf0);
  for (const sx of [-1, 1]) {
    p.head.add(tube([[sx * r[0] * 0.92, 0.16, 0.02], [sx * (r[0] + 0.06), -0.02, 0.0], [sx * (r[0] + 0.05), -0.2, -0.04], [sx * (r[0] + 0.17), -0.27, -0.03], [sx * (r[0] + 0.2), -0.17, 0.0], [sx * (r[0] + 0.14), -0.14, 0.01]], 0.036, 28, 8), wisp);
    p.head.add(ell(0.03, 0.03, 0.03, 10, 8), wisp, sx * (r[0] + 0.14), -0.14, 0.01);
    p.head.add(tube([[sx * 0.2, 0.2, 0.2], [sx * 0.26, 0.0, 0.3], [sx * 0.16, -0.2, 0.32], [sx * 0.22, -0.36, 0.42]], 0.04, 20, 8), wisp); // back locks
  }
  p.head.add(tube([[0, -r[1] - 0.03, -0.16], [0.0, -r[1] - 0.14, -0.2], [0.06, -r[1] - 0.22, -0.23], [0.13, -r[1] - 0.18, -0.24], [0.1, -r[1] - 0.12, -0.24]], 0.032, 22, 8), wisp);
  // Pillbox hat, cocked to one side, with brass bands and a button.
  const hy = r[1] * 0.8;
  p.head.add(cyl(0.225, 0.215, 0.19, 36), coat, 0.05, hy + 0.1, 0.0, 0.06, 0, -0.2);
  p.head.add(new THREE.TorusGeometry(0.219, 0.016, 8, 40).rotateX(Math.PI / 2), BRASS, 0.034, hy + 0.02, 0.0, 0.06, 0, -0.2);
  p.head.add(new THREE.TorusGeometry(0.224, 0.013, 8, 40).rotateX(Math.PI / 2), BRASS, 0.069, hy + 0.19, 0.006, 0.06, 0, -0.2);
  p.head.add(ell(0.03, 0.024, 0.03, 12, 8), BRASS, 0.07, hy + 0.205, 0.006);
  // Giant brass room key held high: bow, collar, shaft, bit; number tag on a cord.
  const y0 = -s.fore - 0.06;
  p.foreR.add(new THREE.TorusGeometry(0.085, 0.026, 10, 28), BRASS, 0, y0 + 0.13, 0.0, 0, Math.PI / 2, 0);
  p.foreR.add(cyl(0.032, 0.032, 0.86, 14), BRASS, 0, y0 - 0.37, 0);
  for (const d of [0.02, 0.1, 0.62]) p.foreR.add(new THREE.TorusGeometry(0.04, 0.014, 8, 20).rotateX(Math.PI / 2), P('metal', 0xf0c768), 0, y0 - d, 0);
  p.foreR.add(plate([[0, 0], [0.24, 0], [0.24, -0.07], [0.16, -0.07], [0.16, -0.1], [0.24, -0.1], [0.24, -0.2], [0.13, -0.2], [0.13, -0.15], [0.07, -0.15], [0.07, -0.2], [0, -0.2]], 0.045, 0.006), BRASS, 0, y0 - 0.58, 0.02, 0, Math.PI / 2, 0);
  p.foreR.add(ell(0.045, 0.045, 0.045, 14, 10), P('metal', 0xf0c768), 0, y0 - 0.82, 0);
  // Lantern in the left hand.
  const lamp = new Kit();
  lamp.add(new THREE.TorusGeometry(0.075, 0.011, 6, 22, Math.PI), BRASS, 0, -0.08, 0);
  lamp.add(lathe([[0, -0.07], [0.03, -0.075], [0.05, -0.11], [0.12, -0.15], [0.125, -0.17], [0, -0.17]], 20), coatDark);
  lamp.add(cyl(0.085, 0.1, 0.2, 20), P('glow', 0x8dffb8), 0, -0.27, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    lamp.add(cyl(0.01, 0.01, 0.21, 6), BRASS, Math.sin(a) * 0.108, -0.27, Math.cos(a) * 0.108);
  }
  lamp.add(lathe([[0, -0.37], [0.12, -0.37], [0.13, -0.39], [0.12, -0.42], [0, -0.42]], 20), BRASS);
  p.dangles = [{ on: 'foreL', kit: lamp, at: [0, -s.fore - 0.09, 0], mode: 'plumb', glow: { at: [0, -0.27, 0], color: 0x4dff96, size: 0.85 } }];
  const tag = new Kit();
  tag.add(tube([[0, 0, 0], [0.01, -0.05, 0.01], [0, -0.1, 0]], 0.007, 8, 5), P('cloth', 0xe9e4d6));
  tag.add(new THREE.PlaneGeometry(0.15, 0.2), P('tag', 0xffffff), 0, -0.2, 0, 0, Math.PI, 0);
  p.dangles.push({ on: 'foreR', kit: tag, at: [0, y0 + 0.05, -0.07], mode: 'plumb' });
  return p;
}

const BODY: [number, number][] = [[0, -0.16], [0.22, -0.15], [0.29, -0.06], [0.3, 0.12], [0.3, 0.3], [0.32, 0.46], [0.34, 0.58], [0.31, 0.68], [0.2, 0.76], [0.1, 0.79], [0, 0.8]];
const BELLY: [number, number][] = [[0, -0.18], [0.24, -0.17], [0.38, -0.08], [0.46, 0.06], [0.48, 0.2], [0.45, 0.36], [0.4, 0.5], [0.36, 0.62], [0.28, 0.72], [0.16, 0.78], [0, 0.8]];

export const APP_CAST: Cast = {
  materials: () => ({
    ...baseMats(),
    rubber: stylise(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3, side: THREE.DoubleSide }), 0.34, 0.06),
    check: stylise(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, map: checkTex(), side: THREE.DoubleSide }), 0.35, 0.08),
    tag: stylise(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, map: tagTex(), side: THREE.DoubleSide }), 0.2, 0.18),
    // Last, so the bulb blends over the face inside it.
    glass: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.2, depthWrite: false }),
  }),
  looks: {
    shock: {
      spec: { hipY: 0.9, hipX: 0.15, thigh: 0.42, shin: 0.38, legR: 0.12, torso: BODY.map(([r, y]) => [r * (y < 0.4 ? 1.06 : 0.98), y]), flat: 0.84, torsoW: 1.05, shoulderY: 0.64, shoulderX: 0.39, upper: 0.33, fore: 0.3, armR: 0.092, neckY: 0.82, head: [0.45, 0.47, 0.45], headY: 0.58, skin: P('gloss', 0x22262d) },
      idle: { spine: -0.24, neck: 0.2, tilt: 0.1, shL: [0.95, -0.3], shR: [0.95, 0.2], elL: 0.35, elR: 0.6 },
      arms: 'swing',
      sparksY: -0.94,
      build: buildZap,
    },
    cannibal: {
      spec: { hipY: 0.82, hipX: 0.2, thigh: 0.36, shin: 0.36, legR: 0.15, torso: BELLY, flat: 0.94, torsoW: 1.12, shoulderY: 0.6, shoulderX: 0.48, upper: 0.34, fore: 0.32, armR: 0.125, neckY: 0.76, head: [0.42, 0.34, 0.38], headY: 0.3, skin: P('skin', 0x9468c2) },
      idle: { spine: -0.12, neck: 0.12, tilt: -0.08, shL: [0.6, -0.35], shR: [0.9, 0.3], elL: 0.7, elR: 0.6 },
      arms: 'swing',
      build: buildChef,
    },
    motel: {
      spec: { hipY: 1.1, hipX: 0.11, thigh: 0.53, shin: 0.48, legR: 0.075, torso: BODY.map(([r, y]) => [r * 0.8, y]), flat: 0.8, torsoW: 0.92, shoulderY: 0.65, shoulderX: 0.31, upper: 0.38, fore: 0.35, armR: 0.064, neckY: 0.84, head: [0.27, 0.39, 0.29], headY: 0.4, skin: P('skin', 0xa9dcd4) },
      idle: { spine: -0.22, neck: 0.26, tilt: 0.25, shL: [1.05, -0.3], shR: [2.75, 0.3], elL: 0.35, elR: 0.35 },
      arms: 'raised',
      build: buildKeeper,
    },
  },
};
