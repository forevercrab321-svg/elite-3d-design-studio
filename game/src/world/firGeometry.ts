import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Fir geometry shared by the Christmas prop kit (decorated firs, the Giant Tree) and the set
 * dressing (the snowy forest): drooping, saw-edged whorls of branches and the patchy snow that
 * lies on them.
 */
const lathe = (pts: [number, number][], seg: number) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/**
 * Fir whorl: a drooping, saw-edged skirt of branches (lathe profile, displaced per angle so the
 * outline breaks into branch tips that hang lower than the gaps). Base edge at y0, top at y0 + h.
 */
export function firWhorl(rBot: number, rTop: number, h: number, y0: number, seg: number, tips: number, droop: number, seed: number, skirt = 0): THREE.BufferGeometry {
  // `skirt` (0–1) turns the shallow underside into a steep hanging fringe of branch tips right
  // behind the edge, so a big whorl seen from below reads as boughs, not as a dark flat plate.
  const prof: [number, number][] = [
    [rBot * 0.2, y0 + h * (0.45 + 0.1 * skirt)],
    [rBot * (0.7 + 0.2 * skirt), y0 + h * (0.1 + 0.3 * skirt)],
    [rBot, y0],
    [rBot * 0.97, y0 + h * 0.06],
    [(rBot + rTop) / 2 + rBot * 0.04, y0 + h * 0.52],
    [rTop, y0 + h],
    [0.001, y0 + h * 1.04],
  ];
  const g = lathe(prof, seg);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-5);
  const p = m.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-3) continue;
    const a = Math.atan2(z, x);
    const out = THREE.MathUtils.clamp((r - rTop) / Math.max(1e-3, rBot - rTop), 0, 1);
    const tip = Math.pow(0.5 + 0.5 * Math.cos(a * tips + seed), 2.2) * 0.85 + 0.15 * (0.5 + 0.5 * Math.sin(a * tips * 2.3 + seed * 1.7));
    const k = 1 + 0.16 * (tip - 0.5) * out;
    p.setXYZ(i, x * k, y - droop * tip * out * out, z * k);
  }
  m.computeVertexNormals();
  return m;
}

/** Patchy snow on a fir whorl's upper face (same tips, sunk below the needles in places). */
export function whorlSnow(rBot: number, rTop: number, h: number, y0: number, seg: number, tips: number, droop: number, seed: number): THREE.BufferGeometry {
  const prof: [number, number][] = [
    [rBot * 0.9, y0 + h * 0.08],
    [(rBot + rTop) / 2 + rBot * 0.04, y0 + h * 0.54],
    [rTop * 0.9, y0 + h * 0.99],
    [0.001, y0 + h * 1.05],
  ];
  const g = lathe(prof, seg);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-5);
  const p = m.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-3) continue;
    const a = Math.atan2(z, x);
    const out = THREE.MathUtils.clamp((r - rTop) / Math.max(1e-3, rBot - rTop), 0, 1);
    const tip = Math.pow(0.5 + 0.5 * Math.cos(a * tips + seed), 2.2) * 0.85 + 0.15 * (0.5 + 0.5 * Math.sin(a * tips * 2.3 + seed * 1.7));
    const k = 1 + 0.16 * (tip - 0.5) * out;
    // Patches: snow lies thick on the branch tips' upper faces, thin in between.
    const patch = Math.sin(a * 3 + seed) * Math.sin(y * 1.7 / Math.max(0.3, h) + seed);
    const lift = h * 0.035 * (0.4 + patch) - h * 0.02;
    p.setXYZ(i, x * k * 0.985, y - droop * tip * out * out + lift, z * k * 0.985);
  }
  m.computeVertexNormals();
  return m;
}

