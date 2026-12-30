import * as THREE from 'three';
import { P, baseMats, box, buildFace, canvasTex, common, cyl, deform, ell, lathe, onHead, smooth, stylise, torsoZ, tube, type Cast, type Parts, type Spec } from './hunterKit';

/**
 * The website's cast (docs/halloween-mode.md):
 *   shock    — the electro-shock "director": round face, black side-parted hair, square glasses,
 *              smug grin, white coat over a blue shirt and navy tie, stethoscope, crackling baton.
 *   cannibal — gaunt, slicked-back hair with a widow's peak, heavy-lidded red eyes, white muzzle
 *              mask with a barred grille, orange jumpsuit with a number patch, cuffed hands.
 *   motel    — lanky young man in his mother's clothes: grey curled wig with a bun, smeared
 *              lipstick grin, pink floral dress, mustard cardigan, pearls, raised kitchen knife.
 * The iOS / Android build never bundles this file: it uses the original characters of hunterCastApp.ts.
 */
const floralTex = () =>
  canvasTex(
    256,
    256,
    (g) => {
      g.fillStyle = '#e48aa6';
      g.fillRect(0, 0, 256, 256);
      let s = 11;
      const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 26; i++) {
        const x = rnd() * 256;
        const y = rnd() * 256;
        const r = 9 + rnd() * 7;
        g.fillStyle = '#5d9a55';
        g.beginPath();
        g.ellipse(x + r * 1.1, y + r * 0.5, r * 0.8, r * 0.32, 0.7, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = i % 3 === 0 ? '#fff6ea' : i % 3 === 1 ? '#c22e55' : '#ffd0de';
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2 + i;
          g.beginPath();
          g.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.46, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = '#f4c534';
        g.beginPath();
        g.arc(x, y, r * 0.26, 0, Math.PI * 2);
        g.fill();
      }
    },
    [3, 2],
  );

const badgeTex = () =>
  canvasTex(128, 64, (g) => {
    g.fillStyle = '#fbfbf6';
    g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#1f5fbf';
    g.fillRect(0, 0, 128, 16);
    g.fillStyle = '#d42a2a';
    g.fillRect(10, 30, 22, 7);
    g.fillRect(17.5, 23, 7, 21);
    g.fillStyle = '#16181c';
    g.font = 'bold 26px sans-serif';
    g.fillText('院长', 44, 50);
  });

const patchTex = () =>
  canvasTex(128, 64, (g) => {
    g.fillStyle = '#f4f1e8';
    g.fillRect(0, 0, 128, 64);
    g.strokeStyle = '#1b1b1b';
    g.lineWidth = 4;
    g.strokeRect(3, 3, 122, 58);
    g.fillStyle = '#1b1b1b';
    g.font = 'bold 30px monospace';
    g.fillText('1031', 26, 44);
  });

const TORSO_STD: [number, number][] = [
  [0, -0.16], [0.22, -0.15], [0.29, -0.06], [0.3, 0.12], [0.3, 0.3], [0.32, 0.46], [0.34, 0.58], [0.31, 0.68], [0.2, 0.76], [0.1, 0.79], [0, 0.8],
];
function buildShock(s: Spec): Parts {
  const coat = P('cloth', 0xf6f7f8);
  const coatShade = P('cloth', 0xd9dfe6);
  const shirt = P('cloth', 0x9cc4ea);
  const tie = P('gloss', 0x1b2a52);
  const trousers = P('cloth', 0x343842);
  const p = common(s, { top: coat, sleeve: coat, leg: trousers, shoe: P('gloss', 0x17171a), cuff: coatShade });
  const r = s.head;
  // Coat: open-front tails over the hips to the knee, lapels, shirt V, tie, pockets, buttons.
  p.pelvis.add(lathe([[0.31, 0.02], [0.34, -0.2], [0.38, -0.42], [0.4, -0.52]], 32, Math.PI + 0.32, Math.PI * 2 - 0.64), coat, 0, 0, 0, 0, 0, 0, 1.05, 1, 0.84);
  p.pelvis.add(lathe([[0.4, -0.52], [0.405, -0.535]], 32, Math.PI + 0.32, Math.PI * 2 - 0.64), coatShade, 0, 0, 0, 0, 0, 0, 1.05, 1, 0.84); // hem
  for (const sx of [-1, 1]) p.pelvis.add(box(0.15, 0.13, 0.02), coatShade, sx * 0.22, -0.2, -0.29, 0.08, sx * 0.35, 0); // pockets
  const front = -0.3 * s.flat;
  p.torso.add(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.13, 0.36), new THREE.Vector2(0.13, 0.36), new THREE.Vector2(0, 0.08)])).rotateY(Math.PI), shirt, 0, 0.36, front - 0.035);
  p.torso.add(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.035, 0), new THREE.Vector2(0.035, 0), new THREE.Vector2(0.05, -0.24), new THREE.Vector2(0, -0.3), new THREE.Vector2(-0.05, -0.24)]), { depth: 0.012, bevelEnabled: false }).rotateY(Math.PI), tie, 0, 0.68, front - 0.04);
  p.torso.add(ell(0.045, 0.035, 0.03, 12, 8), tie, 0, 0.69, front - 0.04); // knot
  for (const sx of [-1, 1]) {
    // Lapel: a long folded wedge from the collar down to the top button.
    const lap = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(sx * 0.13, 0.02), new THREE.Vector2(sx * 0.17, -0.12), new THREE.Vector2(sx * 0.03, -0.36)]);
    if (sx > 0) lap.curves.reverse();
    p.torso.add(new THREE.ExtrudeGeometry(lap, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 }), coat, sx * 0.02, 0.72, front - 0.03, -0.12, 0, 0);
    p.torso.add(tube([[sx * 0.11, 0.73, front + 0.04], [sx * 0.15, 0.78, 0.02], [sx * 0.09, 0.79, 0.12]], 0.025, 10, 6), coatShade); // collar roll
  }
  for (let i = 0; i < 3; i++) p.torso.add(cyl(0.022, 0.022, 0.012, 12), P('gloss', 0x2a2d33), 0.04, 0.32 - i * 0.14, front - 0.02, Math.PI / 2, 0, 0);
  p.torso.add(new THREE.PlaneGeometry(0.17, 0.085), P('badge', 0xffffff), -0.17, 0.5, torsoZ(s, -0.17, 0.5) - 0.012, 0, Math.PI - 0.6, 0); // badge (wearer's left)
  p.torso.add(box(0.15, 0.12, 0.015), coatShade, 0.17, 0.48, torsoZ(s, 0.17, 0.48) - 0.006, 0, 0.6, 0); // breast pocket
  p.torso.add(cyl(0.012, 0.012, 0.13, 8), P('gloss', 0x1f5fbf), 0.15, 0.56, torsoZ(s, 0.15, 0.56) - 0.015); // pen
  // Grime: grey-brown stains on the coat.
  for (const [x, y] of [[-0.12, 0.22], [0.2, 0.05], [0.05, 0.4], [-0.22, 0.6]] as const) p.torso.add(ell(0.06, 0.045, 0.012, 10, 6), P('cloth', 0x8c8070), x, y, torsoZ(s, x, y) - 0.003, 0, Math.atan2(x, 0.3) + Math.PI, 0);
  for (const a of [0.6, 2.2, 3.6, 4.4]) p.pelvis.add(ell(0.07, 0.05, 0.012, 10, 6), P('cloth', 0x7d7262), Math.sin(a) * 0.4, -0.38, Math.cos(a) * 0.34, 0, a, 0);
  // Stethoscope around the neck, chest piece on the right.
  p.torso.add(tube([[-0.16, 0.5, front + 0.02], [-0.15, 0.7, -0.08], [0, 0.79, 0.12], [0.15, 0.7, -0.08], [0.16, 0.5, front + 0.02]], 0.014, 28, 6), P('gloss', 0x2b2e35));
  p.torso.add(cyl(0.04, 0.04, 0.02, 16), P('metal', 0xc9d0d8), 0.16, 0.47, front + 0.01, Math.PI / 2, 0, 0);
  // Head: round, full cheeks, double chin.
  p.head.add(deform(ell(r[0], r[1], r[2], 40, 30), (v) => {
    const low = smooth(0.0, -0.36, v.y);
    v.x *= 1 + 0.12 * low; // jowls
    v.z *= 1 + 0.05 * low;
  }), s.skin, 0, 0, 0);
  for (const sx of [-1, 1]) p.head.add(ell(0.07, 0.05, 0.03, 12, 8), P('skin', 0xa89a78), sx * 0.2, -0.17, -0.31, 0, sx * 0.5, 0); // sallow, sunken cheeks
  p.eyes = buildFace(p.head, s, { iris: P('glow', 0x8fe8ff), glowIris: true, sclera: P('gloss', 0xe6dcb4), eyeY: 0.05, eyeX: 0.3, eyeSize: 0.075, lid: 0.25, brow: P('gloss', 0x141418), browAngle: 0.45, browY: 0.17, grin: 'smug' });
  p.eyeGlow = 0x7fd8ff;
  // Hair: black helmet with a side part and a swept fringe; short sides.
  const hairM = P('cloth', 0x0b0c0f);
  p.head.add(new THREE.SphereGeometry(1, 40, 18, 0, Math.PI * 2, 0, 1.15).scale(r[0] * 1.06, r[1] * 1.07, r[2] * 1.07), hairM, 0, 0.01, 0.01);
  p.head.add(new THREE.SphereGeometry(1, 32, 16, -0.45, Math.PI + 0.9, 1.0, 0.85).scale(r[0] * 1.05, r[1] * 1.05, r[2] * 1.06), hairM, 0, 0, 0.01);
  p.head.add(deform(ell(0.26, 0.07, 0.12, 24, 12), (v) => {
    v.y += 0.05 * (v.x / 0.26); // swept up to the right
  }), hairM, 0.05, 0.27, -0.25, -0.55, 0, -0.1);
  p.head.add(box(0.012, 0.012, 0.26), P('skin', 0xd9a882), -0.15, 0.37, -0.08, 0.6, 0, 0.3); // side part
  // Square black glasses on the nose, temples back to the ears.
  for (const sx of [-1, 1]) {
    const [x, y, z] = onHead(r, sx * 0.3, 0.05, -0.04);
    const fr = new THREE.Shape();
    fr.moveTo(-0.1, -0.075);
    fr.lineTo(0.1, -0.075);
    fr.lineTo(0.1, 0.075);
    fr.lineTo(-0.1, 0.075);
    fr.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-0.08, -0.058);
    hole.lineTo(-0.08, 0.058);
    hole.lineTo(0.08, 0.058);
    hole.lineTo(0.08, -0.058);
    hole.closePath();
    fr.holes.push(hole);
    p.head.add(new THREE.ExtrudeGeometry(fr, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 }), P('gloss', 0x0d0d10), x, y, z - 0.02, 0, sx * 0.25, 0);
    p.head.add(tube([[sx * 0.2, y + 0.05, z + 0.03], [sx * 0.37, y + 0.04, -0.05], [sx * 0.38, y - 0.02, 0.1]], 0.012, 10, 5), P('gloss', 0x0d0d10));
  }
  p.head.add(tube([[-0.08, 0.1, onHead(r, 0, 0.08, -0.05)[2]], [0, 0.085, onHead(r, 0, 0.06, -0.06)[2]], [0.08, 0.1, onHead(r, 0, 0.08, -0.05)[2]]], 0.012, 8, 5), P('gloss', 0x0d0d10));
  // Electro-shock baton in the right fist (along the forearm, beyond the hand).
  const fy = -s.fore - 0.08;
  p.foreR.add(cyl(0.032, 0.036, 0.16, 14), P('gloss', 0x1d2026), 0, fy - 0.02, -0.02);
  p.foreR.add(cyl(0.022, 0.026, 0.36, 14), P('metal', 0x9aa3ad), 0, fy - 0.27, -0.02);
  for (let i = 0; i < 3; i++) p.foreR.add(cyl(0.03, 0.03, 0.02, 14), P('gloss', 0xf2c200), 0, fy - 0.14 - i * 0.1, -0.02);
  p.foreR.add(ell(0.035, 0.05, 0.035, 14, 10), P('glow', 0xbfe8ff), 0, fy - 0.47, -0.02);
  return p;
}

function buildCannibal(s: Spec): Parts {
  const suit = P('cloth', 0xf0661c);
  const suitDark = P('cloth', 0xc44f10);
  const p = common(s, { top: suit, sleeve: suit, leg: suit, shoe: P('cloth', 0xf3f2ee), cuff: suitDark });
  const r = s.head;
  const front = -0.3 * s.flat;
  // Jumpsuit details: V collar, placket and press studs, chest pocket, number patches, belt seam, rolled cuffs.
  for (const sx of [-1, 1]) {
    const col = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(sx * 0.16, 0.03), new THREE.Vector2(sx * 0.14, -0.1), new THREE.Vector2(0, -0.24)]);
    if (sx > 0) col.curves.reverse();
    p.torso.add(new THREE.ExtrudeGeometry(col, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 }), suitDark, sx * 0.01, 0.76, front - 0.02, -0.18, 0, 0);
  }
  p.torso.add(box(0.035, 0.54, 0.02), suitDark, 0, 0.26, front - 0.03);
  for (let i = 0; i < 4; i++) p.torso.add(cyl(0.012, 0.012, 0.01, 8), P('metal', 0xd0d4d8), 0, 0.46 - i * 0.13, front - 0.042, Math.PI / 2, 0, 0);
  p.torso.add(new THREE.PlaneGeometry(0.16, 0.08), P('patch', 0xffffff), -0.17, 0.5, torsoZ(s, -0.17, 0.5) - 0.012, 0, Math.PI - 0.6, 0);
  p.torso.add(new THREE.PlaneGeometry(0.34, 0.17), P('patch', 0xffffff), 0, 0.46, 0.3 * s.flat + 0.025, 0, 0, 0); // back
  p.pelvis.add(cyl(0.33, 0.33, 0.06, 28), suitDark, 0, 0.02, 0, 0, 0, 0, 1, 1, s.flat);
  // Head: long and gaunt, hollow cheeks, strong jaw.
  p.head.add(deform(ell(r[0], r[1], r[2], 40, 30), (v) => {
    const mid = Math.exp(-(((v.y + 0.08) / 0.12) ** 2));
    v.x *= 1 - 0.1 * mid; // hollow cheeks
    const jaw = smooth(-0.2, -0.4, v.y);
    v.x *= 1 + 0.08 * jaw;
  }), s.skin, 0, 0, 0);
  p.eyeGlow = 0xff2238;
  p.eyes = buildFace(p.head, s, { iris: P('glow', 0xff1f36), glowIris: true, sclera: P('gloss', 0xe8c9b8), eyeY: 0.08, eyeX: 0.29, eyeSize: 0.068, lid: 0.7, brow: P('gloss', 0x3a2e28), browAngle: 0.5, browY: 0.16, grin: 'none' });
  // Slicked-back hair with a widow's peak, greying temples.
  const hair = P('cloth', 0x1e1612);
  p.head.add(new THREE.SphereGeometry(1, 40, 16, -0.6, Math.PI + 1.2, 0, 1.75).scale(r[0] * 1.05, r[1] * 1.05, r[2] * 1.06), hair, 0, 0.01, 0.015);
  p.head.add(new THREE.SphereGeometry(1, 40, 12, 0, Math.PI * 2, 0, 0.98).scale(r[0] * 1.06, r[1] * 1.06, r[2] * 1.07), hair, 0, 0.012, 0);
  // Widow's peak: the slicked hair dips to a point mid-forehead.
  p.head.add(deform(new THREE.SphereGeometry(1, 24, 10, Math.PI * 1.25, Math.PI * 0.5, 0.5, 0.55).scale(r[0] * 1.05, r[1] * 1.05, r[2] * 1.06), (v) => {
    const off = Math.abs(v.x) / (r[0] * 0.5);
    if (v.y < r[1] * 0.75) v.y += Math.min(0.12, off * 0.12);
  }), hair, 0, 0.012, 0);
  // Muzzle mask: cream face plate over mouth and jaw, barred grille, straps round the head.
  const mask = P('gloss', 0xf1ebdc);
  p.head.add(new THREE.SphereGeometry(1, 36, 14, Math.PI + 0.55, Math.PI - 1.1, 1.75, 0.95).scale(r[0] * 1.08, r[1] * 1.04, r[2] * 1.1), mask, 0, 0, 0);
  const g = onHead(r, 0, -0.42, -0.05);
  p.head.add(ell(0.13, 0.075, 0.03, 20, 10), P('gloss', 0x16100e), g[0], g[1], g[2] + 0.005);
  for (let i = -3; i <= 3; i++) p.head.add(cyl(0.008, 0.008, 0.15, 8), P('metal', 0xbfc6cc), g[0] + i * 0.034, g[1], g[2] - 0.022);
  p.head.add(box(0.27, 0.016, 0.02), P('metal', 0xbfc6cc), g[0], g[1] + 0.075, g[2] - 0.02);
  p.head.add(box(0.27, 0.016, 0.02), P('metal', 0xbfc6cc), g[0], g[1] - 0.075, g[2] - 0.02);
  const strap = P('gloss', 0x4a2e1a);
  // Straps: from the mask's sides round the back of the head, and one over the crown.
  const sy = -0.2;
  const sk = Math.sqrt(1 - (sy / r[1]) ** 2) * 1.04;
  p.head.add(new THREE.TorusGeometry(1, 0.022, 6, 40, Math.PI * 1.1).rotateX(Math.PI / 2).rotateY(-Math.PI * 0.05).scale(r[0] * sk, 1, r[2] * sk), strap, 0, sy, 0);
  p.head.add(new THREE.TorusGeometry(1, 0.02, 6, 40, Math.PI * 0.62).rotateZ(Math.PI * 0.19).scale(r[0] * 1.05, r[1] * 1.05, 1), strap, 0, 0, 0.1, 0, Math.PI / 2, 0);
  for (const sx of [-1, 1]) p.head.add(cyl(0.028, 0.028, 0.02, 12), P('metal', 0xd2d6da), sx * r[0] * sk, sy, -0.06, 0, 0, Math.PI / 2);
  // Handcuffs on both wrists; the chain hangs from the right one across to the left.
  for (const fk of [p.foreL, p.foreR]) fk.add(new THREE.TorusGeometry(s.armR * 0.95, 0.014, 8, 20).rotateX(Math.PI / 2), P('metal', 0xc7cdd3), 0, -s.fore + 0.07, 0);
  for (let i = 0; i < 5; i++) p.foreR.add(new THREE.TorusGeometry(0.022, 0.007, 6, 10), P('metal', 0xc7cdd3), -0.03 - i * 0.04, -s.fore + 0.06 - Math.sin((i / 4) * Math.PI) * 0.04, 0, 0, i % 2 ? Math.PI / 2 : 0, 0);
  return p;
}

function buildMotel(s: Spec): Parts {
  const cardigan = P('cloth', 0xb48a3c);
  const cardiganDark = P('cloth', 0x8d6a2b);
  const dress = P('floral', 0xffffff);
  const p = common(s, { top: dress, sleeve: cardigan, leg: P('skin', 0xd9b8a0), shoe: P('gloss', 0x5a3320), cuff: cardiganDark });
  const r = s.head;
  // Dress: bell skirt from the waist to below the knee, scalloped hem; cardigan open over it.
  p.pelvis.add(lathe([[0.25, 0.05], [0.31, -0.12], [0.42, -0.42], [0.5, -0.6], [0.49, -0.62]], 36), dress, 0, 0, 0, 0, 0, 0, 1, 1, 0.92);
  p.pelvis.add(new THREE.TorusGeometry(0.495, 0.018, 6, 48).rotateX(Math.PI / 2).scale(1, 1, 0.92), P('cloth', 0xfff2f4), 0, -0.6, 0);
  p.torso.add(lathe(s.torso.map(([rr, y]): [number, number] => [rr * 1.08, y]).filter(([, y]) => y > -0.06 && y < 0.74), 32, Math.PI + 0.42, Math.PI * 2 - 0.84), cardigan, 0, 0, 0, 0, 0, 0, s.torsoW, 1, s.flat * 1.05);
  for (const sx of [-1, 1]) {
    const edge: [number, number, number][] = [];
    for (let i = 0; i <= 6; i++) {
      const y = -0.04 + i * 0.12;
      const rr = (s.torso.find(([, yy]) => yy >= y)?.[0] ?? 0.25) * 1.08 * s.torsoW;
      edge.push([sx * Math.sin(0.42) * rr, y, -Math.cos(0.42) * rr * s.flat * 1.05]);
    }
    p.torso.add(tube(edge, 0.018, 16, 6), cardiganDark);
    for (let i = 0; i < 3; i++) p.torso.add(ell(0.018, 0.018, 0.01, 8, 6), P('gloss', 0x4a3420), edge[1 + i * 2][0], edge[1 + i * 2][1], edge[1 + i * 2][2] - 0.012);
  }
  p.torso.add(lathe([[0.2, 0.0], [0.21, 0.02], [0.2, 0.04]], 32), P('cloth', 0xfff2f4), 0, 0.73, 0, 0, 0, 0, 1, 1, 0.9); // lace collar
  // Pearls.
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI + (i / 14 - 0.5) * 2.4;
    p.torso.add(ell(0.018, 0.018, 0.018, 8, 6), P('gloss', 0xf8f2e6), Math.sin(a) * 0.16, 0.72 - Math.cos((i / 14 - 0.5) * Math.PI) * 0.06, Math.cos(a) * 0.15);
  }
  // Head: narrow, long neck, wide-eyed, smeared lipstick grin.
  p.head.add(deform(ell(r[0], r[1], r[2], 40, 30), (v) => {
    v.x *= 1 - 0.1 * smooth(-0.1, -0.4, v.y); // narrow chin
  }), s.skin, 0, 0, 0);
  for (const sx of [-1, 1]) p.head.add(ell(0.06, 0.04, 0.02, 12, 8), P('skin', 0xee8f9a), sx * 0.19, -0.16, -0.27, 0, sx * 0.55, 0); // rouge
  p.eyeGlow = 0xffd84a;
  p.eyes = buildFace(p.head, s, { iris: P('glow', 0xffe066), glowIris: true, sclera: P('gloss', 0xf0e2c0), eyeY: 0.07, eyeX: 0.29, eyeSize: 0.09, lid: 0.0, brow: P('gloss', 0x5a4636), browAngle: -0.35, browY: 0.24, grin: 'wide', lipstick: true });
  // Wig: grey curled helmet, bun on top, curls round the sides and back.
  const wig = P('cloth', 0xbfc0c8);
  const wigDark = P('cloth', 0x9fa1ab);
  p.head.add(new THREE.SphereGeometry(1, 40, 18, -0.55, Math.PI + 1.1, 0, 1.9).scale(r[0] * 1.12, r[1] * 1.1, r[2] * 1.12), wig, 0, 0.02, 0.02);
  p.head.add(new THREE.SphereGeometry(1, 40, 10, 0, Math.PI * 2, 0, 0.95).scale(r[0] * 1.13, r[1] * 1.1, r[2] * 1.13), wig, 0, 0.025, 0);
  p.head.add(ell(0.17, 0.15, 0.16, 24, 18), wigDark, 0, r[1] + 0.07, 0.08);
  p.head.add(new THREE.TorusGeometry(0.15, 0.03, 8, 24).rotateX(Math.PI / 2), wig, 0, r[1] + 0.02, 0.08);
  for (let i = 0; i < 16; i++) {
    const b = (i / 15 - 0.5) * 3.9; // 0 = back of the head, ±1.95 = just behind the ears
    const ry = i % 2 ? -0.08 : 0.08;
    p.head.add(ell(0.08, 0.075, 0.08, 12, 10), i % 3 ? wig : wigDark, Math.sin(b) * r[0] * 1.1, ry, Math.cos(b) * r[2] * 1.1);
  }
  for (let i = -2; i <= 2; i++) {
    const c = onHead(r, i * 0.32, 0.72 - Math.abs(i) * 0.05, -0.05);
    p.head.add(ell(0.07, 0.06, 0.06, 12, 10), wig, c[0], c[1], c[2]); // forehead curls above the hairline
  }
  // Kitchen knife (stab grip): handle above the fist, long blade down along the forearm.
  const fy = -s.fore - 0.07;
  p.foreR.add(box(0.04, 0.16, 0.05), P('gloss', 0x3b2416), 0, fy - 0.08, -0.05);
  p.foreR.add(box(0.06, 0.02, 0.09), P('metal', 0xb8c0c8), 0, fy + 0.005, -0.075); // bolster
  const blade = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.085, 0), new THREE.Vector2(0.08, 0.36), new THREE.Vector2(0.0, 0.52)]);
  p.foreR.add(ell(0.03, 0.06, 0.008, 8, 6), P('gloss', 0x5a0d12), 0.0, fy + 0.4, -0.115); // dark stain near the tip
  p.foreR.add(new THREE.ExtrudeGeometry(blade, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.004, bevelSegments: 1 }), P('metal', 0xe6ecf2), -0.004, fy + 0.0, -0.11, 0, Math.PI / 2, 0);
  return p;
}

export const SITE_CAST: Cast = {
  materials: () => ({
    ...baseMats(),
    floral: stylise(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, map: floralTex(), side: THREE.DoubleSide }), 0.35, 0.08),
    badge: stylise(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, map: badgeTex() }), 0.2, 0.15),
    patch: stylise(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, map: patchTex() }), 0.2, 0.1),
  }),
  looks: {
    shock: {
      spec: { hipY: 0.95, hipX: 0.15, thigh: 0.45, shin: 0.4, legR: 0.12, torso: TORSO_STD.map(([r, y]) => [r * (y < 0.4 ? 1.08 : 1), y]), flat: 0.8, torsoW: 1.05, shoulderY: 0.66, shoulderX: 0.37, upper: 0.33, fore: 0.29, armR: 0.085, neckY: 0.78, head: [0.4, 0.4, 0.38], headY: 0.38, skin: P('skin', 0xd6c7a0) },
      idle: { spine: -0.3, neck: 0.32, tilt: 0.12, shL: [0.9, -0.25], shR: [0.95, 0.15], elL: 0.25, elR: 0.6 },
      arms: 'swing',
      sparksY: -0.84,
      build: buildShock,
    },
    cannibal: {
      spec: { hipY: 1.0, hipX: 0.15, thigh: 0.48, shin: 0.42, legR: 0.115, torso: TORSO_STD, flat: 0.76, torsoW: 1.0, shoulderY: 0.66, shoulderX: 0.37, upper: 0.34, fore: 0.3, armR: 0.085, neckY: 0.78, head: [0.34, 0.42, 0.36], headY: 0.4, skin: P('skin', 0xcfc8c2) },
      idle: { spine: -0.18, neck: 0.12, tilt: -0.1, shL: [0.85, 0.2], shR: [0.85, -0.2], elL: 0.75, elR: 0.75 },
      arms: 'cuffed',
      build: buildCannibal,
    },
    motel: {
      spec: { hipY: 1.0, hipX: 0.12, thigh: 0.48, shin: 0.43, legR: 0.09, torso: TORSO_STD.map(([r, y]) => [r * 0.84, y]), flat: 0.78, torsoW: 0.9, shoulderY: 0.64, shoulderX: 0.31, upper: 0.35, fore: 0.31, armR: 0.068, neckY: 0.8, head: [0.33, 0.41, 0.34], headY: 0.42, skin: P('skin', 0xf1ebe6) },
      idle: { spine: -0.25, neck: 0.3, tilt: 0.35, shL: [0.95, -0.2], shR: [2.75, 0.25], elL: 0.2, elR: 0.7 },
      arms: 'raised',
      build: buildMotel,
    },
  },
};
