/**
 * GROW EVERYTHING — central balance configuration.
 * Every tunable gameplay number lives in game/src/config/. Do not bury balance values elsewhere.
 *
 * Model: player POWER is the collector's diameter in metres. Mass drives diameter by a
 * cube-root law (volume-honest), so doubling size costs 8× mass and growth reads as physical.
 */
export const growthConfig = {
  startMass: 5, // kg
  startDiameter: 0.35, // m — tier 1 fits between two bricks
  sizeExponent: 1 / 3,
  /** Rendered size eases toward the target so every pickup is a visible swell, not a pop. */
  visualGrowthRate: 6,
  /** Tier = character evolution. A tier is reached when its size class unlocks. */
  tiers: [
    { tier: 1, name: 'Scrap Collector', nameZh: '拾荒机', unlockClass: 0 },
    { tier: 2, name: 'Intake Chassis', nameZh: '吞吐底盘', unlockClass: 2 },
    { tier: 3, name: 'Reinforced Hauler', nameZh: '加固运载机', unlockClass: 5 },
    { tier: 4, name: 'Industrial Recycler', nameZh: '工业回收机', unlockClass: 7 },
    { tier: 5, name: 'City Recycler', nameZh: '城市回收机', unlockClass: 9 },
  ],
} as const;

export const movementConfig = {
  baseTopSpeed: 3.4, // m/s at start diameter
  topSpeedExponent: 0.36, // top speed ∝ (d/d0)^0.36: faster in m/s, much slower in body lengths (mass reads as heavy)
  accelSeconds: 0.16, // time to top speed at start mass
  accelMassDrag: 0.15, // accel time grows with ln(mass ratio): heavier = slower to spin up
  baseTurnRate: 11, // rad/s
  steerSensitivityExp: 1.5, // joystick turn rate ∝ (player's sensitivity setting)^this: 11 rad/s is far above what a thumb needs, so a linear cut would barely be felt
  turnMassDrag: 0.12, // turning gets heavier with ln(mass ratio)
  lateralGrip: 16, // how fast sideways slide is killed
  // Keyboard driving (W/S throttle, A/D steer). Joystick and AI keep driving towards a direction.
  steerRate: 2.9, // rad/s at full lock and start mass (heavier machines turn slower via turnMassDrag)
  steerResponse: 10, // 1/s: how fast the wheel reaches full lock (a tap is a small correction)
  steerReturn: 16, // 1/s: how fast it re-centres on release
  steerDashFactor: 0.6, // turn rate multiplier while dashing (fast = wider arcs)
  reverseSpeedRatio: 0.55, // reverse top speed / forward top speed
  reverseSteerBlend: 0.3, // steering fully mirrors at this fraction of top speed in reverse
  stickRelatchRate: 3, // 1/s: joystick frame eases to the camera while the stick points up the screen
  // A deliberate thumb swing re-reads the screen: the stick frame moves to the camera by the angle the
  // thumb swept / stickRelatchAngle, counted only while the thumb turns faster than stickFlickSpeed
  // (a resting or slowly drifting thumb keeps the frame latched, so holding a direction never orbits).
  stickRelatchAngle: 0.6, // rad of thumb sweep for a full re-latch
  stickFlickSpeed: 2, // rad/s of thumb rotation that counts as a deliberate swing
  stickFlickMinOutput: 0.5, // stick output below this never counts as a swing (a trembling light touch)
  /** Touch joystick geometry and response (Input.ts). */
  stick: {
    radius: 60, // CSS px from the centre to full throw
    deadZone: 0.12, // fraction of the radius that reads as no input (a resting thumb)
    saturation: 0.7, // fraction of the radius that already gives full speed (a comfortable thumb throw)
    curve: 1.3, // response exponent between dead zone and saturation: fine control near the centre
    zone: 0.45, // left fraction of the screen where a touch places the joystick
    fineTurn: 0.35, // below this output the turn rate scales down (a light touch steers gently)
    fineTolerance: 0.18, // rad of heading error a resting light touch ignores (fades to 0 at fineTurn)
  },
  brakeFactor: 2.4, // S while rolling forward brakes this much harder than coasting
  dash: { speedMultiplier: 2.1, duration: 0.28, cooldown: 1.1, buffer: 0.25 },
} as const;

export const collectionConfig = {
  /** Magnet reach beyond the body edge, as a fraction of diameter, plus a flat minimum (m). */
  reachFactor: 0.6,
  reachFlat: 0.3,
  pullAcceleration: 30, // m/s² at 1 m diameter, scales with size
  absorbDistanceFactor: 0.42, // absorbed once within this × diameter of the intake
  maxPullSeconds: 0.9, // safety: never let a pulled object orbit forever
  /** Objects needing up to this much more power than the player has can be shoved. */
  pushPowerRatio: 0.72,
  bumpToastCooldown: 1.6,
  /** Anti-frustration vacuum: debris smaller than this fraction of the machine is pulled from further away. */
  vacuumSizeRatio: 0.08,
  vacuumReachMultiplier: 2.6,
  /** Destruction phase length grows with class above 5: tearing down a structure takes a beat. */
  heavyPhasePerClass: 1.0,
} as const;

export const cameraConfig = {
  distanceBase: 1.25,
  distancePerMetre: 4.2,
  heightBase: 0.5,
  heightPerMetre: 2.0,
  lookHeightPerMetre: 0.55,
  lookAheadPerMetre: 0.9,
  fovBase: 56,
  fovPerMetre: 1.6,
  fovMax: 64,
  followSharpness: 6,
  occludedSharpness: 24, // pull-in rate while scenery blocks the view (fast; easing out uses followSharpness)
  occludedPitchMax: 1.36, // rad: steepest look-down when a wall is right behind the machine
  minView: 0.72, // share of the follow distance kept when only a hideable building is in the way
  liftSharpness: 5, // how fast the camera swings up over the machine …
  liftReturnSharpness: 1.8, // … and settles back once the view behind is clear
  mouseYawPerPixel: 0.005,
  mousePitchPerPixel: 0.003,
  autoAlignDelay: 1.2, // s without mouse input before the camera swings behind the player
  autoAlignRate: 1.8,
  // Keyboard driving: the camera stays behind the machine like a chase cam.
  chaseAlignDelay: 0.35, // s after a mouse drag before it swings back
  chaseAlignRate: 4,
  // Touch joystick: the camera re-centres behind the heading on a critically damped spring
  // (eases in and out, never overshoots). While the stick is released it scales with speed.
  touchAlignOmega: 6, // rad/s natural frequency (≈ 0.55 s to re-centre after a 90° turn)
  touchAlignDelay: 0.8, // s after a camera drag before the spring takes over again
  // First-person camera (toggle V / 🎥): eye in the cab, FOV opens with speed.
  fpEyeHeight: 0.62, // × diameter above the ground
  fpEyeForward: 0.38, // × diameter ahead of the machine centre (front of the cab)
  fpBasePitch: -0.12, // rad, slightly down so the intake and near pickups stay in view
  fpFollowSharpness: 12, // steering yaw → heading
  fpPositionSharpness: 30,
  fpFovBase: 72,
  fpFovSpeed: 10, // + degrees at top speed
  fpFovDash: 8, // + degrees while dashing
  fpFovSharpness: 5,
  fpLookYawMax: 1.4, // rad look-around from a drag
  fpLookPitchMax: 0.6,
  fpLookReturnDelay: 1.0, // s after the last drag before the view eases back to straight ahead
  fpLookReturnRate: 3,
} as const;

export const feelConfig = {
  pickupTrauma: 0.04, // barely perceptible; small pickups must not shake the screen
  largePickupTrauma: 0.35, // for objects of class ≥ 3
  tierUpTrauma: 0.3,
  bumpTrauma: 0.12,
  traumaDecay: 1.4,
  maxShakeOffset: 0.06, // × camera distance
} as const;
