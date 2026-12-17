import * as THREE from 'three';
import { skipAO } from '../art/layers';
import { NEAR_FADE } from '../art/surfaceShaders';
import { createSeededRandom } from '../core/rng';
import type { HalloweenFx } from './halloweenFx';

/**
 * CHRISTMAS VILLAGE — atmosphere layer. Everything that makes the blue-hour village feel alive
 * and is not a prop: gentle snowfall, fairy-light strings swagged between the street lamps,
 * warm light pools on the snow under every lamp, a breath of cold haze over the pond and lanes,
 * and distant snowy hills with fir silhouettes that close the horizon.
 *
 * It implements the same interface as the Halloween layer (ArenaGame.attachAtmosphere feeds it
 * the map's fxHints: lamps → setLanterns, haze → setMistZones); the Halloween-only beats
 * (scores lock, hunt, catch) are no-ops here.
 *
 * Budget (technical-art.md, mobile): 5 draw calls, no real lights, no textures, no per-frame
 * allocation. Snow is one instanced draw whose fall, drift and wrap-around are evaluated in the
 * vertex shader from static per-flake attributes and a time uniform; the flake volume follows
 * the camera and grows with its height, so the play area always has the same light snowfall and
 * never a white-out: flakes fade out near the lens and thin with distance.
 *
 *   draw                what                                           visible
 *   BG_SnowHills        hill ring + fir silhouettes beyond the wall    always (opaque, 1 static mesh)
 *   FX_Snowfall         falling flakes (billboards)                    always
 *   FX_LampPools        warm pools on the snow under the lamps         once setLanterns() is fed
 *   FX_FairyStrings     twinkling bulbs swagged between lamps          once setLanterns() is fed
 *   FX_ColdHaze         low soft haze patches                          medium / high tiers
 */
export interface ChristmasFxOptions {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  quality: 'low' | 'medium' | 'high';
  seed: number;
  /** Distant hills beyond the wall (default true). */
  background?: boolean;
}

const TIERS = {
  low: { flakes: 1100, hillSeg: 96, firs: 260, haze: 0, bulbStep: 0.9 },
  medium: { flakes: 2200, hillSeg: 144, firs: 480, haze: 1, bulbStep: 0.7 },
  high: { flakes: 3400, hillSeg: 192, firs: 720, haze: 1, bulbStep: 0.55 },
} as const;

const MAX_LAMPS = 160;
const MAX_BULBS = 3000;
const MAX_HAZE = 48;
/** Lamp head height (world/christmasProps.ts victorianLamp: H 3.6, lantern at ~3.1 m). */
const LAMP_Y = 3.05;

const FINISH = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
const BILLBOARD = /* glsl */ `
  vec3 camRight() { return vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); }
  vec3 camUp() { return vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }
`;

type U = { value: number };

function additive(name: string, uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string, extra: Partial<THREE.ShaderMaterialParameters> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name,
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    ...extra,
  });
}

function instanced(base: THREE.BufferGeometry, count: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
  g.instanceCount = count;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  return g;
}

function mesh(name: string, g: THREE.BufferGeometry, m: THREE.Material, renderOrder: number): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.name = name;
  o.frustumCulled = false;
  o.renderOrder = renderOrder;
  o.matrixAutoUpdate = false;
  return o;
}

export function createChristmasFx(opts: ChristmasFxOptions): HalloweenFx {
  const T = TIERS[opts.quality];
  const rand = createSeededRandom(opts.seed ^ 0x5e0);
  const b = opts.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const half = Math.min(b.maxX - b.minX, b.maxZ - b.minZ) / 2;

  const root = new THREE.Group();
  root.name = 'FX_Christmas';
  const uTime: U = { value: 0 };
  // Low tier renders straight to the canvas (no HDR composer): additive glows saturate sooner.
  const uGain: U = { value: opts.quality === 'low' ? 0.6 : 1 };
  const uSpan: U = { value: 40 };
  const uCam = { value: new THREE.Vector3() };
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const quad = new THREE.PlaneGeometry(1, 1);
  geometries.push(quad);

  // ── Distant hills with fir silhouettes (one static, lit, fogged mesh) ─────────────────────────
  if (opts.background !== false) {
    const g = buildHills(rand, cx, cz, half, T.hillSeg, T.firs);
    const m = new THREE.MeshStandardMaterial({ name: 'MAT_BG_SnowHills', vertexColors: true, roughness: 0.95, metalness: 0, envMapIntensity: 0.6 });
    geometries.push(g);
    materials.push(m);
    const hills = new THREE.Mesh(g, m);
    hills.name = 'BG_SnowHills';
    hills.matrixAutoUpdate = false;
    hills.receiveShadow = false;
    skipAO(hills);
    root.add(hills);
  }

  // ── Snowfall ─────────────────────────────────────────────────────────────────────────────────
  const flakeGeo = instanced(quad, T.flakes);
  const fA = new Float32Array(T.flakes * 4); // unit position xyz, size seed
  for (let i = 0; i < T.flakes; i++) fA.set([rand(), rand(), rand(), rand()], i * 4);
  flakeGeo.setAttribute('aFlake', new THREE.InstancedBufferAttribute(fA, 4));
  geometries.push(flakeGeo);
  const flakeMat = additive(
    'MAT_FX_Snowfall',
    { uTime, uSpan, uCam, uGain },
    /* glsl */ `
    attribute vec4 aFlake;
    uniform float uTime, uSpan;
    uniform vec3 uCam;
    varying vec2 vUv;
    varying float vA;
    ${BILLBOARD}
    void main() {
      vUv = position.xy * 2.0;
      float s = aFlake.w;
      // Fall 0.7–1.2 m/s, a slow wind from the north-west, a personal flutter.
      float fall = 0.7 + 0.5 * s;
      vec3 drift = vec3(0.35, -fall, 0.22) * uTime;
      drift.x += sin(uTime * (0.6 + s) + s * 40.0) * 0.35;
      drift.z += cos(uTime * (0.5 + s * 0.7) + s * 23.0) * 0.3;
      // World-anchored flake, wrapped into a cube of side uSpan around the camera.
      vec3 p = aFlake.xyz * 60.0 + drift;
      // Vertically the cube is centred no lower than half a span up, so it never reaches below
      // the ground: every flake is in the air (none piling up and sliding over the snow).
      vec3 c = vec3(uCam.x, max(uCam.y, 0.5 * uSpan), uCam.z);
      vec3 w = c + mod(p - c + 0.5 * uSpan, uSpan) - 0.5 * uSpan;
      vec3 rel = w - uCam;
      float d = length(rel);
      // Never at the lens (no white blobs), thin out toward the cube edge.
      vA = smoothstep(1.2, 4.0 + uSpan * 0.04, d) * (1.0 - smoothstep(0.3, 0.5, d / uSpan));
      vA *= smoothstep(0.0, 0.25, w.y); // melt into the snow, never a hard pop at the wrap
      float size = (0.035 + 0.03 * s) * (1.0 + uSpan / 120.0);
      size = max(size, d * 0.0024); // at least ~1.5 px far away
      vec3 wp = w + (camRight() * position.x + camUp() * position.y) * size;
      gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
    }`,
    /* glsl */ `
    uniform float uGain;
    varying vec2 vUv;
    varying float vA;
    void main() {
      float r2 = dot(vUv, vUv);
      if (r2 > 1.0) discard;
      float f = exp(-r2 * 3.2);
      gl_FragColor = vec4(vec3(0.82, 0.88, 1.0) * f * vA * 0.55 * uGain, 1.0);
      ${FINISH}
    }`,
  );
  materials.push(flakeMat);
  const snow = mesh('FX_Snowfall', flakeGeo, flakeMat, 6);
  root.add(snow);

  // ── Lamp pools ───────────────────────────────────────────────────────────────────────────────
  const poolGeo = instanced(quad, 0);
  const poolData = new Float32Array(MAX_LAMPS * 4);
  const poolAttr = new THREE.InstancedBufferAttribute(poolData, 4);
  poolGeo.setAttribute('aLamp', poolAttr);
  geometries.push(poolGeo);
  const poolMat = additive(
    'MAT_FX_LampPool',
    { uTime, uGain },
    /* glsl */ `
    attribute vec4 aLamp; // x, ground y, z, phase
    varying vec2 vUv;
    varying float vI;
    void main() {
      vUv = position.xy * 2.0;
      float sz = 7.0;
      vec4 mv = viewMatrix * vec4(aLamp.x + position.x * sz, aLamp.y + 0.03, aLamp.z - position.y * sz, 1.0);
      vI = 1.0 - smoothstep(90.0, 170.0, -mv.z);
      gl_Position = projectionMatrix * mv;
    }`,
    /* glsl */ `
    uniform float uGain;
    varying vec2 vUv;
    varying float vI;
    void main() {
      float r2 = dot(vUv, vUv);
      float f = (exp(-r2 * 7.0) * 0.6 + exp(-r2 * 2.6) * 0.4) * (1.0 - smoothstep(0.55, 1.0, r2));
      gl_FragColor = vec4(vec3(1.0, 0.62, 0.28) * f * 0.42 * vI * uGain, 1.0);
      ${FINISH}
    }`,
    { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 },
  );
  materials.push(poolMat);
  const pools = mesh('FX_LampPools', poolGeo, poolMat, 1);
  pools.visible = false;
  root.add(pools);

  // ── Fairy-light strings between neighbouring lamps ───────────────────────────────────────────
  const bulbGeo = instanced(quad, 0);
  const bulbData = new Float32Array(MAX_BULBS * 4); // x, y, z, colour index + phase
  const bulbAttr = new THREE.InstancedBufferAttribute(bulbData, 4);
  // Which two lamps each bulb's string hangs from: a string goes dark when either lamp is eaten.
  const bulbFrom = new Uint16Array(MAX_BULBS);
  const bulbTo = new Uint16Array(MAX_BULBS);
  const bulbHome = new Float32Array(MAX_BULBS); // the bulb's own height, restored on a refill
  bulbGeo.setAttribute('aBulb', bulbAttr);
  geometries.push(bulbGeo);
  const bulbMat = additive(
    'MAT_FX_FairyBulbs',
    { uTime, uGain },
    /* glsl */ `
    attribute vec4 aBulb;
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vC;
    ${BILLBOARD}
    void main() {
      vUv = position.xy * 2.0;
      float k = floor(aBulb.w);
      float ph = fract(aBulb.w) * 6.2831;
      // Warm white, red, green, gold, blue; a slow chase plus a soft twinkle.
      vec3 c = k < 0.5 ? vec3(1.0, 0.78, 0.45) : k < 1.5 ? vec3(1.0, 0.16, 0.1) : k < 2.5 ? vec3(0.2, 1.0, 0.35) : k < 3.5 ? vec3(1.0, 0.7, 0.15) : vec3(0.3, 0.5, 1.0);
      float tw = 0.65 + 0.35 * sin(uTime * 1.7 + ph) * sin(uTime * 0.9 + ph * 1.7);
      vec4 mv = viewMatrix * vec4(aBulb.xyz, 1.0);
      float dist = -mv.z;
      vC = c * tw * (1.0 - smoothstep(110.0, 200.0, dist));
      float size = max(0.09, dist * 0.0032);
      vec3 wp = aBulb.xyz + (camRight() * position.x + camUp() * position.y) * size * 2.0;
      gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
    }`,
    /* glsl */ `
    uniform float uGain;
    varying vec2 vUv;
    varying vec3 vC;
    void main() {
      float r2 = dot(vUv, vUv);
      if (r2 > 1.0) discard;
      float core = exp(-r2 * 26.0) * 2.2;
      float halo = exp(-r2 * 5.0) * 0.35;
      gl_FragColor = vec4(vC * (core + halo) * uGain, 1.0);
      ${FINISH}
    }`,
  );
  materials.push(bulbMat);
  const bulbs = mesh('FX_FairyStrings', bulbGeo, bulbMat, 5);
  bulbs.visible = false;
  root.add(bulbs);

  // ── Cold haze patches (flat, very soft, normal blending) ─────────────────────────────────────
  const hazeGeo = instanced(quad, 0);
  const hazeData = new Float32Array(MAX_HAZE * 4);
  const hazeAttr = new THREE.InstancedBufferAttribute(hazeData, 4);
  hazeGeo.setAttribute('aHaze', hazeAttr);
  geometries.push(hazeGeo);
  const hazeMat = new THREE.ShaderMaterial({
    name: 'MAT_FX_ColdHaze',
    uniforms: { uTime },
    transparent: true,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      attribute vec4 aHaze; // x, z, radius, phase
      uniform float uTime;
      varying vec2 vUv;
      varying float vF;
      void main() {
        vUv = position.xy * 2.0;
        float r = aHaze.z * (1.0 + 0.06 * sin(uTime * 0.2 + aHaze.w));
        vec4 mv = viewMatrix * vec4(aHaze.x + position.x * r * 2.0, 0.35 + 0.15 * sin(uTime * 0.15 + aHaze.w), aHaze.y - position.y * r * 2.0, 1.0);
        vF = 1.0 - smoothstep(60.0, 150.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vF;
      void main() {
        float r2 = dot(vUv, vUv);
        float a = exp(-r2 * 3.0) * (1.0 - smoothstep(0.7, 1.0, r2)) * 0.16 * vF;
        gl_FragColor = vec4(vec3(0.78, 0.84, 0.98), a);
        ${FINISH}
      }`,
  });
  materials.push(hazeMat);
  const haze = mesh('FX_ColdHaze', hazeGeo, hazeMat, 2);
  haze.visible = false;
  root.add(haze);

  // Lamp state: an eaten lamp takes its pool and every bulb on its strings with it (moved far
  // below the ground, beyond the camera's far plane); a refilled lamp lights them again.
  const poolHome = new Float32Array(MAX_LAMPS);
  const lampLit = new Uint8Array(MAX_LAMPS).fill(1);
  let lampCount = 0;
  let bulbCount = 0;
  let isLit: ((i: number) => boolean) | null = null;
  const HIDDEN_Y = -1e4;
  const syncLamps = (): void => {
    if (!isLit) return;
    let changed = false;
    for (let i = 0; i < lampCount; i++) {
      const lit = isLit(i) ? 1 : 0;
      if (lit === lampLit[i]) continue;
      lampLit[i] = lit;
      poolData[i * 4 + 1] = lit ? poolHome[i] : HIDDEN_Y;
      changed = true;
    }
    if (!changed) return;
    poolAttr.needsUpdate = true;
    for (let k = 0; k < bulbCount; k++) bulbData[k * 4 + 1] = lampLit[bulbFrom[k]] && lampLit[bulbTo[k]] ? bulbHome[k] : HIDDEN_Y;
    bulbAttr.needsUpdate = true;
  };

  const camPos = new THREE.Vector3();
  const fx: HalloweenFx = {
    root,
    update(_dt: number, time: number, camera: THREE.Camera): void {
      uTime.value = time;
      camera.getWorldPosition(camPos);
      uCam.value.copy(camPos);
      // The flake cube grows with the camera's height (machine size), so a big machine's wide
      // view still has snow around it and a small one's never gets a blizzard in its face.
      uSpan.value = THREE.MathUtils.clamp(26 + camPos.y * 1.6, 30, 150);
      // Canopies / roofs between a high camera and its machine dissolve (off for small machines).
      NEAR_FADE.value = camPos.y > 7 ? Math.min(18, camPos.y * 0.6) : 0;
      syncLamps();
    },
    watchLanterns(lit): void {
      isLit = lit;
      syncLamps();
    },
    onScoresLocked(): void {},
    onHuntStart(): void {},
    onCaught(): void {},
    setLanterns(points): void {
      const lamps = points.slice(0, MAX_LAMPS);
      lamps.forEach((p, i) => poolData.set([p.x, p.y, p.z, i * 1.37], i * 4));
      lampCount = lamps.length;
      poolHome.set(lamps.map((p) => p.y));
      lampLit.fill(1);
      poolAttr.needsUpdate = true;
      poolGeo.instanceCount = lamps.length;
      pools.visible = lamps.length > 0;
      // Strings: each lamp to its nearest neighbour(s) between 5 and 18 m, deduplicated.
      const pairs = new Set<string>();
      let n = 0;
      lamps.forEach((a, i) => {
        const near = lamps
          .map((c, j) => ({ j, d: Math.hypot(c.x - a.x, c.z - a.z) }))
          .filter((e) => e.j !== i && e.d > 5 && e.d < 18)
          .sort((x, y) => x.d - y.d)
          .slice(0, 2);
        for (const { j, d } of near) {
          const key = i < j ? `${i}:${j}` : `${j}:${i}`;
          if (pairs.has(key)) continue;
          pairs.add(key);
          const c = lamps[j];
          const count = Math.max(4, Math.round(d / T.bulbStep));
          const sag = 0.35 + d * 0.05;
          for (let k = 1; k < count && n < MAX_BULBS; k++, n++) {
            const t = k / count;
            const y = LAMP_Y + 0.2 - sag * 4 * t * (1 - t);
            const colour = (k + i) % 5;
            bulbData.set([a.x + (c.x - a.x) * t, a.y + y, a.z + (c.z - a.z) * t, colour + ((k * 0.618) % 1) * 0.99], n * 4);
            bulbFrom[n] = i;
            bulbTo[n] = j;
            bulbHome[n] = a.y + y;
          }
        }
      });
      bulbAttr.needsUpdate = true;
      bulbGeo.instanceCount = n;
      bulbCount = n;
      bulbs.visible = n > 0;
    },
    setGraveyard(): void {},
    setMistZones(zones): void {
      if (!T.haze) return;
      const list = zones.slice(0, MAX_HAZE);
      list.forEach((z, i) => hazeData.set([z.x, z.z, z.r, i * 2.1], i * 4));
      hazeAttr.needsUpdate = true;
      hazeGeo.instanceCount = list.length;
      haze.visible = list.length > 0;
    },
    setRoosts(): void {},
    reset(): void {},
    dispose(): void {
      NEAR_FADE.value = 0;
      root.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
  return fx;
}

/**
 * Hill ring beyond the wall: from flat snow at r0 rising to rolling ridges by r1, white-blue
 * vertex colour (darker in the troughs), plus fir silhouettes standing on the slopes (dark green
 * cones with snow tips). Lit and fogged like the world, so the scene fog fades them into the sky.
 */
function buildHills(rand: () => number, cx: number, cz: number, half: number, seg: number, firs: number): THREE.BufferGeometry {
  const r0 = half * 1.5;
  const r1 = half * 3.6;
  const rows = 10;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const ridge = (a: number) => 10 + 14 * (0.5 + 0.5 * Math.sin(a * 3 + 1.3)) + 8 * (0.5 + 0.5 * Math.sin(a * 7.3 + 0.4)) + 4 * Math.sin(a * 17.1);
  const snowC = new THREE.Color(0xe9eef7);
  const shade = new THREE.Color(0xb9c4dc);
  const c = new THREE.Color();
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    for (let j = 0; j <= rows; j++) {
      const f = j / rows;
      const r = r0 + (r1 - r0) * f;
      const h = ridge(a) * Math.pow(f, 1.4) * (0.75 + 0.25 * Math.sin(a * 11 + f * 5));
      pos.push(cx + Math.cos(a) * r, h - 0.05, cz + Math.sin(a) * r);
      c.copy(snowC).lerp(shade, 0.35 + 0.35 * Math.sin(a * 9 + f * 7));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j;
      const b2 = (i + 1) * (rows + 1) + j;
      idx.push(a, b2, a + 1, b2, b2 + 1, a + 1);
    }
  const hills = new THREE.BufferGeometry();
  hills.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  hills.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  hills.setIndex(idx);
  hills.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [hills.toNonIndexed()];
  const green = new THREE.Color(0x172c20);
  const tip = new THREE.Color(0xdfe7f2);
  for (let k = 0; k < firs; k++) {
    const a = rand() * Math.PI * 2;
    const f = 0.05 + Math.pow(rand(), 0.8) * 0.75;
    const r = r0 + (r1 - r0) * f;
    const ground = ridge(a) * Math.pow(f, 1.4) * (0.75 + 0.25 * Math.sin(a * 11 + f * 5));
    const h = 7 + rand() * 7;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    // Two stacked cones: dark needles, snow only on the upper tier's shoulders and tip.
    for (const [rr, hh, y0, snowFrom] of [[h * 0.34, h * 0.62, 0, 2], [h * 0.24, h * 0.6, h * 0.4, 0.15]] as const) {
      const cone = new THREE.ConeGeometry(rr, hh, 7, 1).toNonIndexed();
      const n = cone.getAttribute('position').count;
      const cc = new Float32Array(n * 3);
      for (let v = 0; v < n; v++) {
        const y = cone.getAttribute('position').getY(v) / hh + 0.5;
        c.copy(green).lerp(tip, y > snowFrom ? 0.8 : 0);
        cc.set([c.r, c.g, c.b], v * 3);
      }
      cone.setAttribute('color', new THREE.BufferAttribute(cc, 3));
      cone.deleteAttribute('uv');
      cone.translate(x, ground + y0 + hh / 2 - 0.5, z);
      parts.push(cone);
    }
  }
  for (const p of parts) if (p.getAttribute('uv')) p.deleteAttribute('uv');
  const merged = mergeNonIndexed(parts);
  merged.computeBoundingSphere();
  return merged;
}

function mergeNonIndexed(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let total = 0;
  for (const p of parts) total += p.getAttribute('position').count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  let o = 0;
  for (const p of parts) {
    const n = p.getAttribute('position').count;
    pos.set(p.getAttribute('position').array as Float32Array, o * 3);
    nor.set(p.getAttribute('normal').array as Float32Array, o * 3);
    col.set(p.getAttribute('color').array as Float32Array, o * 3);
    o += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
