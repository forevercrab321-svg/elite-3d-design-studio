# Skill Integration — `threejs-game-skills`

| | |
| --- | --- |
| Source | https://github.com/majidmanzarpour/threejs-game-skills |
| Pinned commit | `def2d5b2525bde4cfc1a4f4be33049f7a09c60c9` (2026-12-10) |
| License | MIT — copy at `.claude/skills/THREEJS-GAME-SKILLS-LICENSE` |
| Installed to | `.claude/skills/` (project scope; Claude Code auto-discovers these in every session on this repo) |
| Install method | upstream `install.sh --claude` with `CLAUDE_SKILLS_DIR=.claude/skills` |

To update: clone upstream, re-run `CLAUDE_SKILLS_DIR=$PWD/.claude/skills ./install.sh --claude --force`, review the diff, bump the pinned commit above, then re-apply any local modifications listed below.

## How skills are used here (2026-12-22)

The rule is in `CLAUDE.md` §33: skills are references, not limits. In practice:

| Group | Skills | Loads |
| --- | --- | --- |
| Own workflow | `studio-3d-design`, `grow-sales-team`, `grow-platform-bd` | Automatically |
| Three.js production | the ten `threejs-*` skills | Automatically |
| Game craft | `game-feel`, `game-ui-ux`, `game-design-theory` | Automatically |
| Advisors | `mrbeast-perspective`, `alex-hormozi-perspective`, the three `*-framework` skills, `nuwa` | Automatically, as a second opinion |
| Generic packs for other stacks | `develop-web-game`, `game-developer`, `game-engine`, `game-ui-design`, `multiplayer-game` | Only when called by name (`disable-model-invocation: true`) |

The last group teaches Codex scripts, Unity/Unreal, Phaser or RivetKit. Loading it automatically pushed work toward stacks and rituals this game does not use. The files stay for reference.

When editing a skill: write the outcome, the constraints with their reasons, and how to check the result. Leave out what a capable model already knows, step-by-step scripts for judgment work, and capital-letter pressure. Keep facts only this project knows, and keep every approval, licence and safety rule.

## Studio entry point

**`.claude/skills/studio-3d-design/`** is the studio's own skill and the entry point for all 3D design work. It defines the repository pipeline (`model-spec.yaml` → `src/generators/` → `npm run studio:check` → review renders / QA report / GLB) and routes to the `threejs-*` specialists below only where they add value.

## Local modifications to the vendored pack

All ten skills are auto-invocable. Re-apply these after an upstream update:

| Date | File | Change |
| --- | --- | --- |
| 2026-12-30 | `threejs-aaa-graphics-builder/references/authoring-recipes.md` → Hero character | Parts list replaced by the outcome, an originality check and the winding pitfall |
| 2026-12-30 | `threejs-aaa-graphics-builder/SKILL.md` | Fixed eight-step workflow and reading order replaced by outcomes and checks; scoring only for premium claims |

History: on 2026-09-22 the four game-only skills (director, gameplay, game UI, audio) were set to `disable-model-invocation: true`, so that design requests would not be pulled into a game workflow. On 2026-09-23 the Creative Director started **GROW EVERYTHING**, a browser game, so they were re-enabled. Pure modeling work still starts at `studio-3d-design`; game work follows `game/CLAUDE.md`.

## How GROW EVERYTHING uses the pack

| Game need | Skill | Notes |
| --- | --- | --- |
| Design brief, core-loop contract, level plan, feel | `threejs-gameplay-systems` (`game-feel.md`, `physics-engine-selection.md`) | Brief is `game/CLAUDE.md`. Physics is custom collision |
| Bot playtest, screenshots, release checks | `threejs-qa-release` (`playtest-bot.md`) | Our own checks are listed in `game/CLAUDE.md`; the skill adds method, not a second harness |
| Art pass, materials, lighting, scorecard | `threejs-aaa-graphics-builder` | Used 2026-09-23 (all four references read). Scorecard and metrics are in `docs/art-direction.md` |
| Canvas pixel metrics + render budget | `threejs-qa-release/scripts/inspect-threejs-canvas.mjs` | Wrapped by `tools/inspect-game.mjs` (pre-warms the page; the inspector's 10 s readiness window is shorter than first-frame shader compile on the cloud CPU renderer). `@playwright/test@1.56.1` + `pngjs` added as dev deps for it |
| HUD polish | `threejs-game-ui-designer`, `game-ui-ux` | Phone landscape first |
| Signature effects (landmark collapse, gift drops, dash, eating) | `threejs-aaa-vfx-builder`, `game-feel` | Its "laws" are options for us: keep effects readable and cheap on a phone |
| Hero assets (collector tiers, vehicles, warehouse) | `threejs-3d-generator` + `threejs-image-generator` | Needs `TRIPO_API_KEY` / `GEMINI_API_KEY`; output validated per `docs/asset-guidelines.md` |
| Size-scaled SFX and layered music | `threejs-audio-generator` | Needs `ELEVENLABS_API_KEY`. Music comes from Suno (`docs/music/suno-prompts.md`) |
| FPS, draw calls, memory | `threejs-debug-profiler` | Headless numbers are relative; confirm on a real phone |

## What the pack is

Ten skills built for **Three.js browser games**. Our studio is a 3D design and modeling studio, so the pack is used as the **real-time / web delivery toolchain** and asset-generation layer, not as the definition of our scope. The studio prompt in `CLAUDE.md` governs; skill defaults that assume "game" (core loop, HUD, scoring) apply only when the deliverable is actually interactive.

## Agent → skill mapping

| Studio agent (CLAUDE.md §02) | Skill(s) | Used for |
| --- | --- | --- |
| A. Design Director | `threejs-aaa-graphics-builder` → `references/visual-scorecard.md` | 10-category visual scorecard as one input to design review (never a substitute for design judgment) |
| B. 3D Modeling Director | `threejs-aaa-graphics-builder` (`authoring-recipes.md`), `threejs-3d-generator` | Choosing per-surface source: procedural Three.js vs. Tripo-generated vs. image-to-3D hybrid |
| C. Architectural / Spatial | `threejs-aaa-graphics-builder` (model factories, world prop kits) | Procedural building / kit-of-parts code in `src/generators/` |
| D. Hard-Surface & Industrial | `threejs-3d-generator` (Tripo text/image→3D, `--geometry-quality detailed`) | Hero objects: vehicles, robots, equipment — then QA'd and re-scaled to real dimensions |
| E. Parametric & Computational | `threejs-aaa-graphics-builder` (`technical-art.md`: instancing/LOD) | Parameter-driven generators reading `model-spec.yaml` |
| F. Environment & Landscape | `threejs-aaa-graphics-builder`, `threejs-image-generator` (skies, ground textures) | Terrain, vegetation instancing, sky/background plates |
| G. Material & LookDev | `threejs-aaa-graphics-builder` (material library, `shader-cookbook.md`), `threejs-image-generator` (texture refs, decals) | PBR material kit in `src/materials/` |
| H. Lighting & Visualization | Studio pipeline `npm run render:review` (locked spec cameras + orthographic QA views); `threejs-aaa-graphics-builder` for tone mapping, shadows, post | Review captures into `renders/review/` |
| I. Geometry QA | Studio pipeline `npm run qa:geometry` (primary); `threejs-debug-profiler` | Topology, naming, floating / buried / coincident geometry, budgets; renderer and loading bugs |
| J. Scale & Realism | Studio pipeline: `REF_ScaleFigure_1750mm` and `REF_CalibrationCube_1m` in every review render | Visual scale check against known dimensions, plus the numbers in `model-spec.yaml` |
| K. Performance / Real-time | `threejs-debug-profiler`, `threejs-aaa-graphics-builder/references/technical-art.md` | Draw calls, triangles, textures, memory, render budgets, LOD, instancing |
| L. Technical Pipeline | `threejs-3d-generator` (`conversion` postprocess, `references/threejs-integration.md`), `threejs-gameplay-systems` (Vite + TS + Three.js scaffold) | GLB/FBX import/export, web viewer scaffold |
| M. GitHub / Version Control | — | Handled by studio rules (§27–28) |
| Interactive deliverables (GROW EVERYTHING) | `threejs-game-director`, `threejs-gameplay-systems`, `threejs-game-ui-designer`, `threejs-audio-generator` | Only when the user asks for an interactive experience, configurator, walkthrough, or game |

## Conventions adopted

1. **Output paths.** Skills default to `artifacts/` and `assets/models/<name>`. In this repo: generated/sourced models → `assets/models/<name>/`, review captures → `renders/review/`, evidence and progress notes → `docs/` (e.g. `docs/progress.md` instead of `artifacts/game-progress.md`). Job checkpoints (`*-job.json`) may live in `artifacts/`, which is git-ignored.
2. **Credentials.** External generation (Tripo / Gemini / ElevenLabs) is optional. Before assuming keys exist, run `bash .claude/skills/threejs-game-director/scripts/probe_asset_credentials.sh` (prints SET/MISSING only). Never commit keys.
3. **Generated models are raw material, not deliverables.** Every Tripo output goes through Scale & Realism and Geometry QA review, is re-scaled to real-world units, renamed per CLAUDE.md §08, and has its origin/pivot corrected before it is used.
4. **Procedural first** (CLAUDE.md §10). Repeated systems are always procedural; generation is reserved for hero surfaces where procedural code cannot reach the quality bar.
5. **Verification.** `npm run studio:check` is the studio's standard gate. Skill checks (`inspect-threejs-canvas.mjs`, `check_evidence.py`) establish artifact coverage, not design quality. Neither replaces the six-review loop in CLAUDE.md §15.
6. **Browser.** In the cloud environment Chromium is pre-installed; do not run `playwright install`.
