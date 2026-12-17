# Christmas Village Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new seasonal arena map, **Christmas Village / 圣诞小镇**, live before 2026-12-25, more fun than a reskin: Santa's sleigh air-drops gift boxes that everyone races for, a giant Christmas tree is the climax, and every machine wears a Santa hat on this map.

**Architecture:** Follows the Halloween Town pattern: a self-contained city module (`game/src/world/cities/christmas.ts`) with its own prop builders (`christmasProps.ts`), an atmosphere layer (`christmasFx.ts`: snowfall, fairy lights, warm windows), a config file (`game/src/config/christmas.ts`), an audio theme, and one gameplay system (`game/src/arena/sleigh.ts`) wired into `ArenaGame` the way `hunt.ts` is. Host-authoritative over the existing net layer.

**Tech Stack:** three.js procedural models (no external assets), TypeScript, Web Audio synth themes, Playwright QA.

**Spec:** Creative Director, 2026-12-15: "趁着圣诞节快到了再开发一个新的圣诞节地图，然后做的更加有趣一点，加多一些圣诞节的元素。然后游戏人物带上圣诞帽。" Twist chosen by the lead (question unanswered): Santa's gift airdrop (positive, all-ages; avoids repeating Halloween's chase).

## Global Constraints

- Mobile is landscape-only; UI must read cleanly in the redesigned HUD (no new always-on panels; event text through the existing single ticker / banner, status through the existing chip).
- Art direction: premium stylized realism (game/CLAUDE.md §25–28): snow with realistic roughness, warm window light, believable scale; no childish low-poly.
- Performance: phones at 30 fps minimum; instancing for repeated props; snowfall as one GPU particle system; respect `quality` tiers.
- Same reward budget as other maps (follow how `cityRewardScale` and the Halloween balance were tuned; run `tools/arena-balance.mjs` style check: rounds finish with a champion in 3.5–5 min with bots).
- Everything zh + en via `L()`; event map listed like Halloween (level 0, event badge), reachable from the home city picker and the in-room picker.
- Website, portals and native share the map; CrazyGames QA (`qa-crazygames-instant/invite`) and `qa-native` (both phone sizes) must still pass; native bundle check must pass (no banned words).
- Commit only your files; branch `claude/gifted-goldberg-mz9n2p`; push `git push -u origin claude/gifted-goldberg-mz9n2p`; trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` / `Claude-Session: https://claude.ai/code/session_01HrJej4mSimdcKNoWz6TE82`.

## Review Focus

1. A gift drop never lands inside a building, off the map, or under a giant machine where it is instantly and invisibly eaten; players can see where it will land (shadow/beacon) before it lands.
2. Drops are identical on every client in an online room (host decides; late joiners see existing gifts).
3. Santa hats sit right on every machine at every tier, alongside a player's own shop hat (rule below), and never float or clip through body kits.
4. The map is readable on a phone: snow does not white-out the screen; machines and gifts stand out from the ground.
5. A full round with bots ends normally (champion / tree toppled) on all quality tiers without frame drops below target.

---

### Task 1: The map (world, props, atmosphere, audio)

**Files:** Create `game/src/world/cities/christmas.ts`, `game/src/world/christmasProps.ts`, `game/src/world/christmasFx.ts`; modify `game/src/world/cities/index.ts` (register after Halloween), `game/src/world/props.ts` (builder registry like HALLOWEEN_BUILDERS), `game/src/config/objects.ts` (new object types with class/mass/reward), `game/src/config/arena.ts` (reward scale), `game/src/audio/themes.ts` (+ AudioEngine wiring if needed). Do NOT edit `ArenaGame.ts`, `Hat.ts`, `ArenaUi.ts`.

- [ ] Layout: a snowy village around a central plaza with the **Giant Christmas Tree** landmark (climax object, toppled at the end like other landmarks); cobbled lanes with snow banks, a frozen pond, a Christmas market (wooden stalls with lights), cottages with warm windows and snowy roofs, Santa's workshop, a candy-cane forest at the edge, pine perimeter.
- [ ] Size classes 0–8 all filled with Christmas objects: 0–1 candy canes, ornaments, gingerbread men, mittens, jingle bells, cookies; 2 stockings, small gifts, snowballs, nutcrackers (small), lanterns; 3 snowmen, sleds, wreath stands, presents stacks; 4 reindeer statues, toy trains, market stalls; 5 big snowmen, ice sculptures, carousel horses, gingerbread house; 6 Santa's sleigh (parked), Christmas carousel, ice-rink kiosk; 7 cottages; 8 workshop, clock tower; landmark: giant tree. Starter ring like Halloween's (same total reward).
- [ ] Atmosphere: gentle snowfall (one particle system, density by quality, never obscures the play area), snow-dusted ground material, fairy-light strings (instanced emissive), evening palette (soft blue snow + warm lights), breath of fog. Music: a festive theme in the existing synth style (sleigh-bell percussion, jingle-like melody — original composition, not a copyrighted carol melody).
- [ ] Verify: review renders of the map (plaza, market, workshop, tree) on desktop and phone landscape, a bot round finishes with the tree toppled, frame budget check (`tools/perf-measure.mjs` style), qa-native + CrazyGames QA; look at every render.

### Task 2: Santa hats and the gift airdrop

**Files:** Create `game/src/config/christmas.ts`, `game/src/arena/sleigh.ts` (+ a `SleighModel` in `game/src/entities/`); modify `game/src/entities/Hat.ts` (santa hat), `game/src/config/cosmetics.ts` (santa hat entry), `game/src/arena/ArenaGame.ts` (wire the system like `hunt`), `game/src/arena/ArenaUi.ts` (ticker/chip text only), `game/src/arena/ArenaSession.ts` / net messages if needed for drop sync. Do NOT edit Task 1's files.

- [ ] Santa hat: procedural (red cone with soft fold, white fur band, pom-pom), cosmetic only. On the Christmas map every machine (players and AI) wears it; a player's own shop hat replaces it only if they picked one other than "none"? Rule: on this map the Santa hat is forced for everyone for the festive look (shop hats return on other maps). Also add "Santa Hat" to the shop free during the season (gift for everyone) so players can wear it elsewhere.
- [ ] Sleigh airdrop: every ~35–45 s Santa's sleigh with reindeer flies across the sky on a random line, bells jingle (audio cue), and drops 4–6 gift boxes along its path; each shows a landing marker/shadow ~2 s before touchdown; one in three passes also drops a **Golden Gift** (big mass bonus, e.g. like the existing golden crate — reuse that mechanic if present) with a beacon. Gifts are edible by anyone whose class allows; eating a gift pops confetti. Host-authoritative: host picks lines/landing spots (seeded), broadcasts, clients spawn identically; late joiners get current gifts.
- [ ] Landing rules: only on open ground (raycast vs buildings / static blocks, inside bounds), not within N m of a machine bigger than the gift's class (no invisible instant eat).
- [ ] UI: ticker "🎅 圣诞老人来送礼物了！/ Santa's dropping gifts!" when a pass starts; existing chip shows "金色礼物 ↗ 42 m" pointing to the golden gift while it exists.
- [ ] Verify: deterministic drop test across two LocalNet tabs; a bot round on the map shows drops and golden gift being eaten; hats correct at tiers 1–4 with and without body kits (screenshots); qa-native, qa-touch, CrazyGames QA; tsc.

### Task 3 (lead): integration

- [ ] Review each task (fresh reviewer), integrate, play a full round on phone landscape, render review images and a short teaser frame set, update `docs/design-decisions.md` and the Shorts plan.
