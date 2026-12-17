import * as THREE from 'three';
import { growthConfig } from '../config/growth';
import { hatById, skinById } from '../config/cosmetics';
import type { VehicleLook } from '../config/vehicles';
import { PlayerModel } from '../entities/PlayerModel';
import { BodyKit } from '../entities/BodyKit';
import { Hat } from '../entities/Hat';
import { skipAO } from '../art/layers';
import type { MaterialLibrary } from '../art/materials';
import { diameterForMass } from '../systems/growth';
import type { CityDef } from '../world/city';
import type { World, WorldObject } from '../world/World';
import { GooglyEyes } from './comedy';

/**
 * Home screen "garage": the player's machine (vehicle + equipped skin, kit and hat) at its real
 * starting size, slowly turning on a glowing pad at the first arena spawn of the selected city.
 * The camera sits low behind the spawn, looking in towards the city centre, so the level's
 * landmark (the thing you will eat at the end) stands in the background.
 *
 * The machine is framed in the free area left of the home screen's right-hand column through a
 * camera view offset (the projection shifts; the camera itself still looks straight at the pad).
 */
const PAD_COLOR = 0xffb347; // --ge-accent
/** Pad offset from the spawn, sideways (m). */
const SIDE_STEP = 1.6;
/** The idle pose: front three-quarter (rad off straight-at-camera), swaying ± FACE_SWAY. */
const FACE_TURN = 0.55;
const FACE_SWAY = 0.45;
/** Props hidden within this radius of the pad (m), and in a strip this wide (m) back past the camera. */
const CLEAR_R = 2.4;
const CLEAR_STRIP = 1.6;

export class HomeGarage {
  private readonly root = new THREE.Group();
  private model: PlayerModel | null = null;
  private eyes: GooglyEyes | null = null;
  private kit: BodyKit | null = null;
  private hat: Hat | null = null;
  private readonly pad: THREE.Group;
  private readonly padGlow: THREE.MeshBasicMaterial;
  private readonly x: number;
  private readonly z: number;
  private readonly y: number;
  /** Display size: the real starting diameter (the cans around the pad give the scale). */
  private readonly d = diameterForMass(growthConfig.startMass);
  /** Heading that points the machine's front at the camera (set from the pad → camera direction). */
  private readonly face: number;
  private heading = 0;
  private t = 0;
  /** A short spring "hop" when the machine changes (squash on landing). */
  private hop = 0;
  /** Drag offset (rad) on top of the idle sway; springs back to the front three-quarter after a drag. */
  private drag = 0;
  private dragV = 0;
  private dragging = false;
  /** The preview camera's own field of view, given back on dispose (the lobby flyover uses it). */
  private readonly fov0: number;

  constructor(
    private readonly lib: MaterialLibrary,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    city: CityDef,
    private readonly world: World,
  ) {
    this.fov0 = camera.fov;
    const s = city.spawns[0] ?? city.spawn;
    // A step to the side of the spawn: spawns sit on road centre lines, which would cut through the pad.
    const o = Math.hypot(s.x, s.z) > 1 ? { x: s.x / Math.hypot(s.x, s.z), z: s.z / Math.hypot(s.x, s.z) } : { x: 0, z: 1 };
    this.x = s.x - o.z * SIDE_STEP;
    this.z = s.z + o.x * SIDE_STEP;
    this.y = city.groundHeight(this.x, this.z);
    // Forward is (−sin h, −cos h): face the camera, which sits on the pad's outward side.
    const out = this.outward();
    this.face = Math.atan2(-out.x, -out.y);
    this.heading = this.face + FACE_TURN;
    this.root.name = 'HOME_Garage';
    // Pad: a soft radial glow on the ground and a thin bright rim (unlit, no AO, no shadows).
    this.pad = new THREE.Group();
    this.pad.name = 'HOME_Pad';
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,179,71,0.55)');
    grad.addColorStop(0.55, 'rgba(255,179,71,0.22)');
    grad.addColorStop(1, 'rgba(255,179,71,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const glowTex = new THREE.CanvasTexture(c);
    glowTex.colorSpace = THREE.SRGBColorSpace;
    this.padGlow = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), this.padGlow);
    glow.name = 'HOME_PadGlow';
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(0.78, 0.82, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: PAD_COLOR, transparent: true, opacity: 0.75, depthWrite: false }),
    );
    rim.name = 'HOME_PadRim';
    rim.position.y = 0.002;
    glow.renderOrder = rim.renderOrder = 2;
    this.pad.add(glow, rim);
    this.pad.scale.setScalar(this.d);
    this.pad.position.set(this.x, this.y + 0.015, this.z);
    skipAO(this.pad);
    this.root.add(this.pad);
    scene.add(this.root);
    this.clearStage();
  }

  /** Show this vehicle with the equipped looks (rebuilds the model; a little hop announces it). */
  setLook(vehicle: VehicleLook, skinId: string, hatId: string): void {
    this.removeModel();
    const skin = skinById(skinId);
    const m = new PlayerModel(this.lib, vehicle, skin);
    skipAO(m.root);
    m.root.name = `HOME_Machine_${vehicle}`;
    m.setTier(1, false);
    this.eyes = new GooglyEyes(m.root);
    this.kit = skin.kit ? new BodyKit(m.root, skin.kit) : null;
    const hat = hatById(hatId);
    this.hat = hat.id === 'none' ? null : new Hat(m.root, hat.id);
    this.model = m;
    this.root.add(m.root);
    // Settle the pose (eyes/kit/hat place themselves from the model bounds).
    for (let k = 0; k < 3; k++) this.pose(0.05);
    if (this.t > 0) {
      this.hop = 1;
      m.squash(-0.18);
    }
  }

  /** Drag on the stage turns the machine (px of horizontal drag); it eases back when let go. */
  nudge(px: number): void {
    this.dragging = true;
    this.drag = THREE.MathUtils.clamp(this.drag + px * 0.012, -Math.PI, Math.PI);
    this.dragV = 0;
  }

  /** The drag ended: spring back to the showroom pose. */
  release(): void {
    this.dragging = false;
  }

  /**
   * Per frame. `fx`/`fy` are where the machine should appear on screen (0–1 of the viewport);
   * `w`/`h` are the viewport size in CSS px.
   */
  update(dt: number, fx: number, fy: number, w: number, h: number): void {
    this.t += dt;
    if (!this.dragging) {
      // Critically damped spring back to 0 (no overshoot past the front).
      const k = 18;
      this.dragV += (-k * this.drag - 2 * Math.sqrt(k) * this.dragV) * dt;
      this.drag += this.dragV * dt;
    }
    this.heading = this.face + FACE_TURN + FACE_SWAY * Math.sin(this.t * 0.5) + this.drag;
    this.hop = Math.max(0, this.hop - dt * 3.2);
    this.pose(dt);
    this.padGlow.opacity = 0.85 + Math.sin(this.t * 1.6) * 0.15;
    // Camera: low, behind the spawn on the side away from the centre, looking in over the pad.
    const d = this.d;
    const out = this.outward();
    const cam = this.camera;
    const narrow = w / Math.max(1, h) < 1.2; // portrait: pull back so the machine fits the width
    const dist = d * (narrow ? 6.2 : h > 520 ? 5.0 : 4.3); // desktop: a little more city around it
    cam.fov = 30;
    cam.position.set(this.x + out.x * dist, this.y + d * 0.8, this.z + out.y * dist);
    cam.lookAt(this.x, this.y + d * 0.5, this.z); // aim above the body: hats and body kits stay in frame
    // Shift the projection so the pad lands at (fx, fy) of the screen.
    const ox = Math.round((0.5 - fx) * w);
    const oy = Math.round((0.5 - fy) * h);
    if (!cam.view?.enabled || cam.view.offsetX !== ox || cam.view.offsetY !== oy || cam.view.fullWidth !== w || cam.view.fullHeight !== h) cam.setViewOffset(w, h, ox, oy, w, h);
    cam.aspect = w / Math.max(1, h);
    cam.updateProjectionMatrix();
  }

  /** Remove the garage from the scene and give the camera back its normal projection. */
  dispose(): void {
    for (const o of this.cleared) {
      o.state = 'idle';
      o.dirty = true;
    }
    this.world.syncInstances();
    this.removeModel();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
    });
    this.scene.remove(this.root);
    this.camera.fov = this.fov0;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  private pose(dt: number): void {
    const m = this.model;
    if (!m) return;
    const lift = Math.sin(this.hop * Math.PI) * 0.25 * this.d;
    m.update(dt, this.d, 0, this.heading, this.x, this.z, 0, this.y + lift);
    m.root.position.y = this.y + lift; // no ground-follow lag on the pad
    this.eyes?.place(1);
    // In a round the eyes look back at the chase camera; on the home they look out of the front at you.
    this.eyes?.group.rotation.set(-0.2, 0, 0, 'YXZ');
    this.eyes?.update(dt, 0, this.heading, this.d, 0);
    this.kit?.place(1);
    this.kit?.update(dt);
    this.hat?.place(1, this.kit?.lift ?? 0);
    this.hat?.update(dt, 0, 0);
  }

  /** Loose props (class ≤ 4) hidden around the pad and in front of the camera; shown again on dispose. */
  private readonly cleared: WorldObject[] = [];

  /**
   * A clean stage: the starter food ring and street props around the spawn would stand between the
   * low camera and the machine. Parked cars and anything bigger stay (they are the backdrop). The
   * preview world is never simulated, so this only changes what the home screen draws.
   */
  /** Unit vector from the city centre out through the pad: the camera sits on this side. */
  private outward(): THREE.Vector2 {
    const out = new THREE.Vector2(this.x, this.z);
    if (out.lengthSq() < 1) out.set(0, 1);
    return out.normalize();
  }

  private clearStage(): void {
    const out = this.outward();
    const reach = CLEAR_R + this.d * 8;
    for (const o of this.world.objects) {
      if (o.state !== 'idle' || o.def.objectClass > 4) continue;
      const dx = o.x - this.x;
      const dz = o.z - this.z;
      // Around the pad, and in the strip from the pad back past the camera.
      const along = dx * out.x + dz * out.y;
      const side = Math.abs(dx * out.y - dz * out.x);
      const nearPad = dx * dx + dz * dz < CLEAR_R * CLEAR_R;
      const inView = along > 0 && along < reach && side < CLEAR_STRIP + along * 0.3;
      if (!nearPad && !inView) continue;
      o.state = 'absorbed';
      o.dirty = true;
      this.cleared.push(o);
    }
    this.world.syncInstances();
  }

  /**
   * Free the machine. Geometry is per instance. Materials: only the ones this machine made for
   * itself — PlayerModel's MAT_Player_* (shell, gunmetal, hazard + its three cloned textures,
   * intake glow) and the googly eyes' two. MaterialLibrary roles, the cached livery textures and
   * the BodyKit / Hat module material caches are shared and stay.
   */
  private removeModel(): void {
    if (!this.model) return;
    this.root.remove(this.model.root);
    const own = new Set<THREE.Material>();
    this.eyes?.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) own.add(m.material as THREE.Material);
    });
    this.model.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry?.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (mat.name.startsWith('MAT_Player_')) own.add(mat);
    });
    for (const mat of own) {
      if (mat.name === 'MAT_Player_Hazard') {
        const h = mat as THREE.MeshStandardMaterial;
        for (const t of [h.map, h.normalMap, h.roughnessMap]) t?.dispose();
      }
      mat.dispose();
    }
    this.model = null;
    this.eyes = null;
    this.kit = null;
    this.hat = null;
  }
}
