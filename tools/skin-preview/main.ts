// Skin review page: every skin with a body kit or livery (plus the factory look) on one stage.
// Served by vite from the repo root:
//   npx vite --host 127.0.0.1 --port 5199  →  /tools/skin-preview/?tier=1&view=chase|front&hat=party
// tools/skin-preview/shoot.mjs captures the review set to renders/review/skins/.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PlayerModel } from '../../game/src/entities/PlayerModel';
import { BodyKit } from '../../game/src/entities/BodyKit';
import { Hat } from '../../game/src/entities/Hat';
import { GooglyEyes } from '../../game/src/arena/comedy';
import { MaterialLibrary } from '../../game/src/art/materials';
import { buildTextureKit } from '../../game/src/art/textures';
import { SKINS, hatById } from '../../game/src/config/cosmetics';
import type { VehicleLook } from '../../game/src/config/vehicles';

const q = new URLSearchParams(location.search);
const tier = Number(q.get('tier') ?? 1);
const view = q.get('view') ?? 'chase';
const hatId = hatById(q.get('hat') ?? 'none').id;
const look = (q.get('look') ?? 'collector') as VehicleLook;
// ?only=<skin id>&alpha=1: one machine on a transparent background (garage art for UI mockups).
const only = q.get('only');
const alpha = q.get('alpha') === '1';
if (alpha) document.documentElement.style.background = document.body.style.background = 'transparent';
const W = 1600, H = 900;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha });
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
if (!alpha) scene.background = new THREE.Color(0xb9c4cf);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.6;
scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x5a5048, 1.1));
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
sun.position.set(-6, 10, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
if (!alpha) scene.add(ground);

const lib = new MaterialLibrary(buildTextureKit(512, 4), 'high');
const skins = only ? SKINS.filter((s) => s.id === only) : SKINS.filter((s) => s.id === 'stock' || s.kit || s.pattern);
const cols = 4;
const gap = 2.6;
const items: { m: PlayerModel; kit: BodyKit | null; hat: Hat | null; eyes: GooglyEyes; x: number; z: number }[] = [];
skins.forEach((s, i) => {
  const m = new PlayerModel(lib, look, s);
  m.setTier(tier, false);
  const eyes = new GooglyEyes(m.root);
  const kit = s.kit ? new BodyKit(m.root, s.kit) : null;
  const hat = hatId === 'none' ? null : new Hat(m.root, hatId);
  scene.add(m.root);
  const x = only ? 0 : ((i % cols) - (cols - 1) / 2) * gap;
  const z = only ? 0 : Math.floor(i / cols) * gap * 0.95;
  items.push({ m, kit, hat, eyes, x, z });
  // Name card under each machine.
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(15,18,24,0.82)';
  g.fillRect(0, 0, 512, 96);
  g.fillStyle = '#fff';
  g.font = 'bold 40px sans-serif';
  g.textAlign = 'center';
  g.fillText(`${s.icon ?? ''} ${s.name} · ${s.nameZh}`, 256, 62);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.36), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
  label.rotation.x = -Math.PI / 2;
  label.position.set(x, 0.01, z + 0.95);
  if (!only) scene.add(label);
});
// Heading: chase view looks at the back (heading 0 faces −Z away from a camera at +Z).
const heading = view === 'front' ? Math.PI - 0.5 : view === 'side' ? Math.PI / 2 : 0.45;
const diameter = 1.25;
for (let k = 0; k < 3; k++) {
  for (const it of items) {
    it.m.update(0.05, diameter, 0, heading, it.x, it.z, 0, 0);
    it.eyes.place(tier);
    it.kit?.place(tier);
    it.kit?.update(0.05);
    it.hat?.place(tier, it.kit?.lift ?? 0);
  }
}
const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);
// Close enough that each machine fills its cell; the side view looks along the rows.
cam.position.set(0, 6.2, 11.5);
cam.lookAt(0, 0.3, 2.4);
if (only) {
  cam.fov = 22;
  cam.position.set(3.2, 2.4, 4.6);
  cam.lookAt(0, 0.55, 0);
  cam.updateProjectionMatrix();
}
renderer.render(scene, cam);
const info = renderer.info.render;
(window as unknown as Record<string, unknown>).__stats = { calls: info.calls, triangles: info.triangles, skins: skins.length };
(window as unknown as Record<string, unknown>).__ready = true;
