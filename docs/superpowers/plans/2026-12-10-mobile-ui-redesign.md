# Mobile UI Redesign + Control Feel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make GROW EVERYTHING read like a clean mobile game (App Store / Google Play standard): one-thing-per-screen home, an uncluttered in-round HUD, a simple results card, and touch controls that feel responsive.

**Architecture:** Same three.js + TypeScript + DOM-overlay UI. Three independent workstreams own disjoint files so they can run in parallel; all share the design tokens in `game/src/arena/uiTokens.ts` (read-only for Tasks 1–2; Task 1 may add tokens, appending only).

**Tech Stack:** TypeScript, three.js, Vite, DOM/CSS overlays, Playwright QA (`tools/qa-native.mjs`, `tools/qa-crazygames-*.mjs`, `tools/feel/*.mjs`).

**Spec:** the approved mockup `renders/review/mobile/redesign-mockup.png` (home / round / results, landscape phone 844×390) and the Creative Director's direction (2026-12-08/10): "操作顺畅（之前感觉笨）、以手机 App 为标准、页面干净不要那么多按钮、整体美感升级".

## Global Constraints

- Mobile-first: landscape phones 844×390 and 800×360 with safe-area insets 47/47/21 are the acceptance viewports; desktop 1280×720 must still work (keyboard + mouse).
- Every tap target ≥ 44 CSS px; nothing inside the notch / home-indicator area (`--ge-sl/--ge-sr/--ge-sb`).
- All player-facing text through `L(zh, en)`; Chinese and English both fit (check the longer one).
- One accent `#ffb347` (`--ge-accent`) over dark glass panels (`rgba(14,16,20,.55)` + 1px `rgba(255,255,255,.12)` border + backdrop blur). No new colours except status colours already in `GE_TOKENS`.
- Keep every test hook working: `window.__ARENA__` (session, game(), step, render, autopilot, back), the `?test=1` flow, and `tools/qa-native.mjs`, `tools/qa-crazygames-instant.mjs`, `tools/qa-crazygames-invite.mjs` must still pass (update selectors in those tools if the DOM they query changes — never weaken an assertion).
- Portal / website builds share this UI; CrazyGames rules still apply there (no external links, invite via SDK).
- Gameplay rules, balance and networking are unchanged by Tasks 1–2. Task 3 changes only control feel parameters/logic, never stats.
- Commit only your own files (`git add <paths>`), on branch `claude/gifted-goldberg-mz9n2p`, push with `git push -u origin claude/gifted-goldberg-mz9n2p`. Trailer:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HrJej4mSimdcKNoWz6TE82`.

## Review Focus

1. A first-time player on a phone lands on the home screen and can start a round with one tap, no typing (nickname is auto-generated; editing it is optional, inside settings).
2. Friends flow still works: create room / join by code / invite link (`?room=`) / instant multiplayer on CrazyGames all reach a room.
3. In a round nothing covers the centre third of the screen except transient event text; HUD values never shift layout as they change (tabular numerals, fixed widths).
4. A touch that starts on a HUD button never also moves the joystick; lifting a finger off-screen / `pointercancel` never leaves the stick or dash stuck.
5. Halloween mode, results, rematch and back-button flows still reach the right screens.

---

### Task 1: Home screen (replaces the room browser as the first screen)

**Files:** Modify `game/src/arena/HubUi.ts`, `game/src/arena/arenaMain.ts` (only `showHub` and the hub→lobby flow), `game/src/arena/hubDemo.ts` if needed; may append tokens to `game/src/arena/uiTokens.ts`. Do NOT edit `ArenaUi.ts`, `Hud.ts`, `Input.ts`, `ArenaGame.ts`.

- [ ] Layout per mockup ①: logo top-left; top-right chips (coins, shop 🛒, settings ⚙, language); the player's selected machine + skin rendered **in 3D** in the hub's flyover scene, centre-left, slowly turning on a glowing pad, with ‹ › to change vehicle and its name + one-line blurb under it; right column: city card (opens a compact city picker: locked cities show the lock reason), a big **PLAY** button (Quick play vs AI, same choice the old "Quick play" made), and a secondary **Play with friends** button that opens a bottom sheet holding: Create room (public/private toggle), Join by code, the public-room list. Live "N online" as a small chip, not a panel.
- [ ] Nickname: auto-generated (adjective + noun, zh/en lists, through `nameFilter.ts`); editable only from settings. Remove the name field from the first screen.
- [ ] Vehicle/city/skin choices made on home carry into the round exactly as the lobby picks did (same session setters).
- [ ] Verify: 844×390 + 800×360 screenshots (`renders/review/mobile/home-*.jpg`), 1280×720 desktop screenshot; one tap on PLAY starts a round; friends sheet create/join reach a room; all buttons ≥ 44 px, inside safe area, no overlap/clipping (reuse `qa-native.mjs` checks).

### Task 2: In-round HUD, lobby (waiting room) and results

**Files:** Modify `game/src/arena/ArenaUi.ts`, `game/src/ui/Hud.ts`, `game/src/arena/ArenaPanels.ts` (only for visual consistency of panels). Do NOT edit `HubUi.ts`, `arenaMain.ts` showHub, `Input.ts`, `ArenaGame.ts` logic.

- [ ] HUD per mockup ②: top-left tier ring (fills toward the next tier) + mass number (tabular) + "next: <class>" in small text; top-centre timer only (landmark status becomes a small chip shown only when it changes / is near); top-right rank chip "#n / N" with a compact top-3 list (my row highlighted when I'm in it, else appended). Remove the minimap on touch devices (keep on desktop, smaller). Offscreen indicators: only the nearest 2 rivals, as small coloured pills at the screen edge.
- [ ] Warm-up banner → a small tappable pill under the timer ("热身中 · 邀请好友"); Leave moves into the pause/back menu.
- [ ] Emotes: one 😀 button next to DASH that expands a 6-emote fan; tapping one sends it and collapses.
- [ ] Combo / catch-up / feed lines: transient, centre-top, max one line at a time, auto-fade; never stacked.
- [ ] Lobby (waiting room when in a room): one panel — room code + invite, player list, Start/Ready; vehicle/city choices already made on home (show them as read-only chips with a "change" link back to home).
- [ ] Results per mockup ③: big rank, three stat tiles (best mass, rivals eaten, coins), primary **Play again**, secondary Share and Home.
- [ ] Halloween HUD states (shrink, hunt timer, caught) restyled to the same system.
- [ ] Verify: screenshots at 844×390 / 800×360 / 1280×720 for round start, mid-round (mass > 1 t), warm-up, Halloween hunt, results (`renders/review/mobile/hud-*.jpg`); fixed-width numerals (no layout shift between 9.9 kg and 10.0 t); qa-native passes.

### Task 3: Touch control feel

**Files:** Modify `game/src/core/Input.ts`, `game/src/arena/ArenaGame.ts` (driving/steering only), `game/src/config/growth.ts` (movementConfig/cameraConfig only), `game/src/systems/CameraRig.ts` if needed; `tools/feel/*.mjs`. Do NOT edit UI files of Tasks 1–2 (the DASH/stick DOM lives in Input.ts and is yours; keep its class names `ge-stick`, `ge-dash` or update qa-native selectors).

- [ ] Measure first: run `tools/feel/stick.mjs` (and `measure.mjs` for keyboard) to record baseline numbers — time to reach 90 % speed, heading error after a 90° stick turn, overshoot, camera lag — save to `docs/playtest-notes.md`.
- [ ] Floating joystick: appears exactly where the thumb lands anywhere on the left 45 % of the screen (excluding HUD buttons), radius ~60 px, dead zone ~0.12, response curve that gives fine control near centre; a faint idle hint ring shows the stick area until the first touch of a session.
- [ ] Steering: the machine turns toward the stick direction quickly with no wobble (critically damped), never orbits; camera re-centres behind the heading smoothly while driving with the stick.
- [ ] DASH: 96 px button, bottom-right in the safe area, cooldown ring drawn on the button; haptic on press (via `portal.haptic?.()` if available — read-only use of the Platform hook), press feedback (scale).
- [ ] Multi-touch: stick + dash at the same time; `pointercancel`/`lostpointercapture`/blur/visibility change release both.
- [ ] Measure after with the same probes; target: time-to-90 %-speed and heading settle time each improve ≥ 25 % or come with a reason; no regression on keyboard probe.
- [ ] Verify: qa-native passes (joystick moves the machine, DASH fires), feel numbers before/after in `docs/playtest-notes.md`.

### Task 4 (lead, after 1–3): integration review

- [ ] Fresh reviewer subagent reviews the whole diff against this plan and the mockup (superpowers:requesting-code-review).
- [ ] Rebuild `dist-native`, run qa-native at both phone sizes, qa-crazygames instant + invite on a crazygames build, `npx tsc --noEmit`.
- [ ] Lead looks at every screenshot; fix what reads cluttered; send before/after to the Creative Director.
