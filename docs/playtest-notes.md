# Playtest Notes

Harness: `npm run playtest [-- --seed N]`, output in `renders/review/game/`.

## Method

- **Bot run.** A deterministic, game-time bot with local obstacle avoidance. It targets the nearest absorbable object and favours bigger rewards and the newest unlocked class, the way a player reacts to the unlock banner.
- **Smoke test.** Real keyboard input on the live loop: W, then Space, then R.
- **Screenshots.** Captured at: spawn, first collection, tier 2, class 3, class 4, first large object, 60 s, and live input.

**Assumption (unvalidated):** the bot plays about 1.7× faster than a first-time human, so bot pass windows are the §49 human targets ÷ 1.7. **This must be checked with a real player** by timing the first growth and the dumpster moment, then correcting `BOT_SPEEDUP` in `tools/playtest.mjs`.

## 2026-09-23 — Phase 1 greybox

### Tuning history

| Pass | Tier 2 | Class 3 | Class 4 absorbed | Finding → fix |
| --- | --- | --- | --- | --- |
| 1 | 3.9 s | 9.5 s | 26.7 s | Far too fast, and content ran out by 40 s → halved rewards for classes 0–3, added street content |
| 2 | 5.0 s | 16.9 s | 36.1 s | Early game still fast → class 0/1 rewards ×0.8, class-2 threshold 0.55 → 0.6 m |
| 3 (3 seeds) | 7.6–8.4 s | 17.9–19.5 s | 39–46 s | Dumpster late on 2 seeds. The trace showed the bot unlocking class 4 and still grazing class 3 → the bot now favours the newest class (human-like) |
| 4 | — | — | 45.9 s (seed 7) | The trace found **dead zones**: mass flat for 5–7 s after class 3/4 unlocks because class-3 content sat at the street ends, and the bot shoved the vending machine along the sidewalk → added a class-3 spill at the alley mouth plus local avoidance in the bot |
| 5 (final, 3 seeds) | 7.6–8.4 s | 18.2–20.4 s | 29.8–35.3 s | All gates pass, 0 stuck events |

### Final result (seeds 7, 2026, 1337)

All 16 assertions pass on each seed: spawn, move, collect, mass, ≥3× growth, class unlocks, class-4 absorb, four pacing gates, stuck ≤ 3, keyboard W moves, R restarts, draw calls ≤ 80, no page/console errors.

### Visual review findings (fixed)

- The spawn frame showed no player: the model was not placed until the first step.
- The player read as a black blob on asphalt: added orange paint panels.
- Over-darkened locked objects made cars read black.
- Windows looked like holes; the pulse ring was an opaque disc.
- A brick pile sat between the camera and the player at spawn.
- The crane landmark was hidden behind the alley walls.

### Open issues

| Issue | Severity | Plan |
| --- | --- | --- |
| Content runs out at about 1,300 kg by ~55 s; cars need 3,149 kg | High for the vertical slice, out of scope for the 60 s prototype | Phase 2: class-4/5 transition content |
| No human playtest yet; the 1.7× bot factor is an assumption | High | Creative Director or a first-time player plays `npm run game` and times the two moments |
| No audio (§45–46) | Medium | Phase 6. Gameplay already has the event points (absorb, class unlock, tier up, bump, dash) |
| Toast and banner screenshots in the test harness can show stale or half-faded text, because DOM animations run on wall-clock time while the harness compresses game time | Low (harness artifact, not a game bug) | Accept, or drive HUD animations from game time |
| No FPS evidence (software renderer in the cloud) | Medium | Measure on a real GPU |

## 2026-09-23 — Phase 5 procedural art pass (regression check)

Goal: raise model and world quality without touching gameplay. All footprints, masses, classes and layout coordinates are unchanged. Sidewalks are now raised 0.12 m **visually only**; collision stays 2D.

| Seed | Tier 2 | Class 3 | Class 4 absorbed | Stuck | All assertions |
| --- | --- | --- | --- | --- | --- |
| 1337 | 7.8 s | 18.2 s | 29.8 s | 0 | PASS (17/17) |
| 7 | 8.4 s | 19.4 s | 34.5 s | 0 | PASS |
| 2026 | 7.6 s | 20.4 s | 35.3 s | 0 | PASS |

The pacing numbers are identical to the pre-art-pass build, which confirms gameplay is untouched.

Harness changes:
- The live keyboard smoke test now holds W for 90 **game** frames instead of 2 s of wall time. It runs the low tier in an 800×450 viewport, because the CPU rasteriser drops below 1 fps at high and under-simulates wall-time input.
- Budget assertions moved from "draw calls ≤ 80" (greybox) to the skill's desktop budget (≤ 300 calls, ≤ 750k triangles), measured on the high tier at the 90 s state.

Visual review loop: 3 rounds of `npm run art:review`. Defects found by looking, not by any script:
- Headlights, taillights and the collector's rear details were buried inside extrusion bevels.
- Tread texture wrapped onto tyre sidewalls.
- Rims were hidden behind a dark disc.
- Vending glass was opaque.
- Trash bags had faceted normals.
- The alley drain was a bright white strip, and a solid black gully plate read as a board.
- Plaster and worn-paint textures looked like camouflage; concrete pores read as foam.
- Corrugated moiré.
- Roofs were textured as walls.
- The street ran out into empty ground.

All are fixed.

## 2026-09-23 — Realism pass (regression check)

This pass changed only rendering and dressing. Trees and the sign pole add small static colliders (0.2 m trunks), placed on the sidewalks and at the lot perimeter, away from the bot's routes.

| Seed | Tier 2 | Class 3 | Stuck | All assertions | High-tier budget at end |
| --- | --- | --- | --- | --- | --- |
| 1337 | 7.8 s | 18.2 s | 0 | PASS (17/17) | 284 calls / 659k tris |
| 7 | 8.4 s | 19.4 s | 0 | PASS (17/17) | 284 / 659k |
| 2026 | 7.6 s | 20.4 s | 0 | PASS (17/17) | 284 / 659k |

Pacing is identical to Phase 5. `npm run inspect:game` reports every budget row within limits (textures 60/60).

Defects found in review shots and fixed:
- Ground stain decals were near-opaque and made black blobs in the alley.
- Stain blotches reached their atlas cell edges, which showed quad outlines.
- Rooftops showed a pitch-black asphalt repeat.
- Shop shelving read as a saturated mosaic.
- The car's rear shut line and side skirt ran through the wheel arches.
- A first dressing build went over budget at 308 calls and 765k triangles.

## 2026-09-23 — MVP complete: full run to the warehouse climax

`npm run playtest` now plays the whole run (up to 330 s game time) and captures `07-first-vehicle`, `08-structures`, `09-warehouse-teardown` and `10-warehouse-destroyed`. The result is 24 assertions: pacing gates for vehicles, structures and the climax; tier 4 reached; the win condition; stuck events ≤ 15; and the render budget at spawn and at the end of the run.

| Seed | Vehicles | Structures | Warehouse destroyed | Stuck | Assertions | Calls / tris (spawn → end) |
| --- | --- | --- | --- | --- | --- | --- |
| 7 | 67.7 s | 158.2 s | 195.2 s | ≤ 12 | 24/24 PASS | 187 / 592k → 201 / 303k |
| 2026 | 66.9 s | 168.3 s | 205.3 s | ≤ 12 | 24/24 PASS | 187 / 592k → 199 / 298k |
| 1337 | 67.9 s | 164.0 s | 201.0 s | ≤ 12 | 24/24 PASS | 187 / 591k → 203 / 304k |

### Balance history (this phase)

1. **First full run: won at 132 s (bot).** Mass jumped from 20 t to 65 t in about 10 s in the container yard, because class 6–7 rewards were 15–20 % of the player's mass. Class 5–7 rewards were scaled to 0.6–0.7×, and more cars and containers were added.
2. **Seed 7 stalled 400 kg short of class 7.** The 8 m machine could no longer enter the 7 m alley, and the racks inside the warehouse were unreachable. Fixes:
   - Far vacuum for tiny debris.
   - More class-6 slack.
   - The bot's blacklist for unreachable targets now escalates (4 s, 12 s, 36 s…).
3. **Won at 153–168 s: the climax was too fast.**
   - Staged tear-down: back wall, gables and roof need 9.6 m.
   - Class-7 destruction phases last longer.
   - Heavier speed curve (exponent 0.45 → 0.36).

### Visual review findings (fixed)

- Roof bays hung in the air after the front wall went. A spanning member now fails when either support is removed.
- Dust puffs read as white six-point stars.
- The camera could sit inside a street-tree canopy. Canopies near the camera now dissolve.
- Container grime read as camouflage.
- Ground and roof textures showed obvious 2–3 m stain and tar repeats.
- The old warehouse barrel roof was a lopsided shell, because the cylinder arc started at the wrong angle.
- At its first integration the new content cost 600 calls and 1.41M triangles. The performance work is in `technical-architecture.md`.

## 2026-09-23 — Online arena + world cities

Method: `?mode=arena&net=solo&test=1` with `__ARENA__.autopilot` (local machine driven by the AI brain) against 3 AI rivals, 320 s max; 2-tab `?net=local` sync test; story `npm run playtest` regression.

| City | End | Time | Champion mass | Notes |
| --- | --- | --- | --- | --- |
| Shanghai | landmark destroyed | 217 s | 950 t | 2nd place 72 t: late snowball of the leader |
| New York | landmark destroyed | 274 s | 747 t | Two machines contested the lead to the end |
| Paris | landmark destroyed | 268 s | 611 t | Before the rebalance nobody reached the landmark (max 54 t) |

Fixes from these runs:
- AI chased tiny prey forever → prey must be ≥4% of own mass, and it gives up after 6 s.
- AI crossed the map for golden crates → targets scored by squared distance.
- Rivals spawned in zones without small objects → starter scrap ring at every spawn.
- Map ran dry at half-time → host refills absorbed class ≤5 props after 30 s + 6 s per class, away from machines.
- Paris stalled at class 6 → houses 6.5 m, blocks 9.5 m, landmark bases 10.5 m; more class-5/6 traffic.
- Lobby overlay stayed visible in the match (`display:grid` beat `[hidden]`) → fixed.
- Camera entered destructible buildings → standing structures are camera occluders now.

Network (2 tabs, LocalNet): both tabs agree on every grant (168/168 … 441/441), and positions agree within ~2–5 m while moving. When the host closes, the other tab becomes host within ~3 s, and the AI keeps moving under the new host. A player who leaves is marked out of the round.

Story regression: `npm run playtest` 24/24 PASS (tools now open `?mode=story`).

Budgets (high tier, in match): Shanghai 1.09 M tris at spawn / 1.43 M at a large size; New York 1.35 / 1.68 M; Paris 0.93 / 1.26 M; draw calls 182–319. The large-size view slightly exceeds the 1.5 M target in New York. Parked cabs (7.5 k tris each) are the main cost, and LOD covers distance.

## 2026-09-23 — Arena polish pass (identity, HUD, touch, network)

- **Network, 4 tabs (LocalNet):** Alice, Bob and Cara plus one AI in New York; Dave joins 30 s in as a spectator. He sees the same absorbed set as the host (304 = 304) through the beacon bitset. After 60 s all four tabs agree within one object (285–286 absorbed). The three players agree exactly on grants (287); the spectator only saw grants after joining. The largest payload was 745 B (`match` with the bitset), well under the 4 KiB room limit. The wire format now uses roster slots, and presence is sent at 20 Hz only when it changes.
- **Phone (iPhone 13 viewport, touch):** the joystick drives the machine (z 88 → 81 in 2 s). The lobby scrolls in one column, the HUD is compact (mass top-left, board top-right, minimap under it, timer bottom-centre), and the DASH button is bottom-right, hidden in the lobby.
- **Rematch:** the host's 再来一局 starts a new epoch with the same city and players. This fixed a race where the old round's clock re-ended the new round.
- **Balance:** a trailing machine gains up to +60% from objects (cube-root mass gap to the leader), and eating the leader pays a +25% bounty. In three AI rounds the gap between 1st and 2nd was 482/343 t in Shanghai and 794/324 t in New York; Paris still ran away (1668/16 t). Bot rounds vary a lot; humans will play differently.
- **Story regression:** 24/24 PASS. Warehouse climax is at 180.6 s (target 176–282 s): machines can now drive under elevated roof bays.
- **Budgets (high tier, including shadow and GTAO passes):** Shanghai 1.01 M at spawn / 1.34 M big; New York 1.34 / 1.65 M; Paris 0.94 / 1.26 M; draw calls 191–333. Vehicles use far LOD at 7 sizes.

## 2026-09-24 — Camera occlusion audit (arena)

Tool: `tools/.wip/camocc.mjs` (autopilot solo match, full 5 min, one sample every 2 s of match time, raycast from the camera to the followed machine through the whole scene). Static builds, before vs after commit `0e39aa0` (occlusion ray cast from the machine instead of the look-ahead point + fast pull-in).

| City | Before | After |
| --- | --- | --- |
| Shanghai | 4/156 (2.6%) | 5/151 (3.3%) |
| New York | 4/149 (2.7%) | 9/151 (6.0%) |
| Paris | 9/151 (6.0%) | 2/151 (1.3%) |
| **All** | **17/456 (3.7%)** | **16/453 (3.5%)** |

- The view is blocked in about 3.5% of samples, and almost always by **small props and street furniture** (`OBJ_L_*` bricks, car paint, wood, signs; `ARCH_metals` lamp posts) crossing the line of sight — not by buildings. Building occluder proxies already work.
- The camera fix makes **no measurable difference** (3.7% → 3.5% is within run-to-run noise; the per-city swings go both ways). It is kept because it is logically correct (the look-ahead point can sit inside a wall) and harmless.
- The wall-filling frame seen in the first marketing capture was not reproduced by the audit; likely a brief moment next to a large edible object. The promo clip stays unpublished until a re-capture is reviewed.
- Possible follow-up (not done): fade small props that sit between the camera and the player.

## 2026-12-10 — Touch control feel (mobile UI plan, Task 3)

Creative Director: "操作感觉有点笨" (the controls feel clumsy), judged on phones. Probe: `node tools/feel/stick.mjs [base] [--mass 3000]`. It uses real CDP touch, like a thumb: touch down, then a drag over 4–5 frames, with the sim stepped at 1/60 s. Rivals are frozen far away, and the machine is reset to the spawn for each scenario. Keyboard regression: `node tools/feel/measure.mjs`. Paris, solo, `?test=1`. Collisions with street props add some noise, about ±0.02 s on times and ±5 % on speed.

| Metric (start mass ≈ 10 kg) | Before | After | Change |
| --- | --- | --- | --- |
| Time to 90 % speed, 45 px thumb throw | never (caps at 80 %) | **0.15 s** | reaches full speed |
| Time to 90 % speed, 80 px throw | 0.17 s | 0.17 s | = (acceleration is a vehicle stat) |
| Heading settle, 90° thumb swing | 0.17 s, 0° overshoot, 0 reversals | 0.15 s, 0.5° overshoot, 0 reversals | −12 % |
| Heading settle, 180° thumb pull | 0.37 s | 0.37 s | = (turn-rate cap) |
| **Re-aim**: hold right 1.5 s, swing back up → settles on screen-up | **never** (22.6° off after 1.5 s) | **0.10 s** after the swing starts (the swing itself takes 0.08 s; 1.3° off after 1.5 s) | fixed |
| Camera within 10° of heading after a 90° turn | 1.60 s (max 80° off) | **0.92 s** | −43 % |
| Same after a 180° turn | 2.27 s (max 159° off) | **1.25 s** (max 145°) | −45 % |
| Re-press swerve (lift 0.15 s mid-turn, push up) | 36.8° | **16.5°** | −55 % |
| Resting thumb (3 px wiggle) at rest | turns 18.4° | **0°** | dead zone |

| Metric (heavy, 3 t) | Before | After |
| --- | --- | --- |
| Time to 90 % speed, 45 px / 80 px | never (80 %) / 0.45 s | **0.45 s** / 0.45 s |
| Heading settle 90° / 180° | 0.40 / 0.85 s | 0.40 / 0.87 s |
| Re-aim settle (from the start of the 0.08 s swing) | 1.03 s (old timing: from the end of the swing) | **0.12 s** |
| Camera within 10°, 90° / 180° turn | never (within 2.5 s) / 2.65 s | **1.07 / 1.58 s** |
| Re-press swerve | 51.9° | **33.0°** |
| Resting-thumb turn | 14.4° | **0°** |

### Hypotheses (from the code, tested with the probe)

1. **Confirmed: a comfortable thumb throw never reached top speed.** The stick was linear to 56 px, so a 45 px throw gave 80 % speed. Now the stick has a 60 px radius, a 0.12 dead zone, and saturates at 0.7 × radius (42 px) with a 1.3 curve, so small throws give a fine crawl. A thumb sliding past the rim drags the base with it, so reversing never needs a long trip back across the old centre.
2. **Confirmed: a resting thumb twitched the machine.** With no dead zone, 3 px of jitter at rest swung the heading 18° at the full turn rate. Now the dead zone stops that, and a light touch turns proportionally slower: turn rate × clamp(output / 0.35, 0.3, 1). This applies to the human stick only.
3. **Confirmed, and the main cause: the camera lagged and the stick frame went stale.** The camera swung behind the heading 1.2 s late, at 1.8 × speed-ratio per second: 1.6–2.3 s to settle, and up to 159° off, so you drove towards the camera after a U-turn. Worse, the held direction stayed latched to the old camera. After holding right while the camera came round, swinging the thumb "up" turned the machine towards where up *had been*, so it never settled on screen-up. Two fixes:
   - In touch play the camera now follows the heading on a closed-form critically damped spring (ω 4.5 rad/s, `cameraConfig.touchAlignOmega`). It runs fully while the stick is held and scales with speed when the stick is released. It waits 0.8 s after a camera drag and never overshoots.
   - A deliberate thumb swing (faster than 2 rad/s) re-latches the stick frame to the current camera, in proportion to the angle swept (a full re-latch every 0.6 rad). A held or slowly drifting thumb keeps the frame latched, so holding a direction still never orbits (0 heading-rate reversals while holding right for 2.5 s).
4. **Refuted: turning was not wobbly or slow at the source.** The old steering is rate-capped and lands exactly on the target, which is already time-optimal and critically damped in effect: 0 overshoot, 0 reversals. The pure 90°/180° settle times are bounded by the turn-rate cap, which is shared with the AI rivals and scaled by the vehicle's `turn` stat and the mass drag. The plan forbids stat changes, so these stay the same, and the **≥ 25 % heading-settle target is not met for a pure turn from a lined-up camera, for that reason**. The settle time a player actually feels when re-aiming after the camera has moved improved from never / 1.03 s to 0.00 / 0.12 s.

### Other changes

- **Floating joystick.** It appears where the thumb lands on the left 45 % of the canvas, never under HUD buttons (those are separate elements, so a touch that starts on one never reaches the stick). The ring is kept inside the safe area. A faint pulsing hint ring shows the stick area until the first stick touch of the session, only while a round is live.
- **DASH.** The button is 96 px at the same bottom-right spot. A cooldown ring sweeps round it, driven from the game each step, and it pops when the dash is ready again. Pressing it scales the button down. It has its own pointer capture, so the stick and DASH work at the same time.
- **Releases.** `pointerup`, `pointercancel`, `lostpointercapture`, window `blur` and `visibilitychange` (hidden) now release the stick, the camera drag, keys and the pressed state of DASH.
- **Haptic on DASH press is not done.** `portal` is not reachable from `Input.ts` (it is created inside `arenaMain`), and `HapticMoment` has no light "dash" moment. The lead could map `e.kind === 'dash'` to a light impact in `arenaMain` `onEvent`, after adding a `'dash'` moment in `Platform.ts` and `NativePlatform.ts`.
- **Keyboard.** `driveActor`, the chase camera and the autopilot path are unchanged. `measure.mjs` shows the same arcs within noise. Before vs after: W+D 156 vs 143°/s and D-only 139 vs 136°/s (the turn rate depends on the mass collected so far), a 0.1 s tap gives −12° vs −11°, and W/S reverse behaves the same. The run-to-run differences in end speed come from the random round seed (bots and props), not from code: two runs of the same build differ as much as before vs after.

### Review fixes (same day)

- **A trembling light touch made the machine orbit, and the fix to stop it.** A thumb resting 8–15 px out (just past the dead zone) with a 1–2 px tremble swings the stick angle 0.1–0.2 rad a frame. That read as a "deliberate swing", so the stick frame re-latched to the camera every frame, while the camera spring chased the heading: a slow orbit. Now only a clearly deflected stick (output > 0.5, `movementConfig.stickFlickMinOutput`) can count as a swing. A light touch also ignores heading errors below `stick.fineTolerance` (0.18 rad, fading to 0 at the `fineTurn` output), so it does not chase the tremble. The new probe case `tremble` holds a 12 px touch at 45° off-axis with ±1.5 px seeded noise for 2.5 s, measured after the turn has finished. "Rotation over the hold" is the mean heading of the last second minus the first.

  | `tremble` | Rotation over the hold, before fix (99b7077) | Heading band | After fix | Heading band |
  | --- | --- | --- | --- | --- |
  | 10 kg | −17° (spinning: 358° band, 37 reversals) | 358° | **−2.0°** | **9.9°** (8 small reversals) |
  | 3 t | **−89° (−59°/s orbit)** | 150° | **−2.4°** | **9.7°** (7 small reversals) |

  The remaining reversals are 2–3° corrections when the noise steps past the tolerance band: the machine holds its direction, it does not orbit. Every other probe number is unchanged by the fix (launch 0.15/0.45 s, turn90 0.17/0.40 s, turn180 0.38/0.87 s, camera 0.92/1.07 s, re-aim 0.10/0.12 s).
- **Stale DASH ring fixed.** `Input.setActive(false)` (local death, round end, spectating, game dispose) now resets the cooldown ring to ready. Checked: ring at 0.17 while cooling → 1.0 and "ready" after the local machine dies.
- **Re-aim timing.** The probe now searches from the start of the thumb swing, as `turn` does. The rows above give those times.

