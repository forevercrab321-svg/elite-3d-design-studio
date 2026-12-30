# GROW EVERYTHING — game brief

Applies to all work on the game, on top of the root `CLAUDE.md`. On a game question this file wins; the Creative Director's latest instruction wins over both. The original long-form brief is `docs/game-brief-original.md`.

## What the game is

You start as a 5 kg machine and eat the city until you can swallow its landmark. **Something that looked enormous at the beginning ends up looking tiny.** Every level, model, effect, camera and reward decision serves that change of scale, and the second thing it serves is what happens between people: eating friends, being eaten, the comeback.

It is a live product, not a prototype:

- **Arena** (the default mode): 5-minute rounds with up to 4 machines, solo with AI or online with friends, 3 lives, champion = most mass. Maps: Shanghai, New York, Paris, Scrap City, Christmas Village (Santa's gift airdrop), and Halloween Town (6 seats; villains hunt the players in the second half). The solo story run is `?mode=story`.
- **Vehicles and looks:** four vehicles with different stats; skins, hats and horns bought with coins earned in play. Cosmetics never add power. Version 1.0 sells nothing for real money.
- **Where it ships:** website (Vercel, deploys from `main`), web portals, iOS and Android (Capacitor). Everything is judged on a phone in landscape first.

## What good feels like

- A new player understands it within 10 seconds, without a tutorial, and something rewarding happens every few seconds.
- Controls answer the thumb at once, at any size. The Creative Director called the old feel heavy twice; the approved values are locked in `docs/design-decisions.md`.
- The screen stays clean: few buttons, one clear action, the world visible. "太乱" is a rejection.
- Always show the next goal before it is reachable: the car, the truck, the tower.
- Big things break apart; they do not vanish. Impact, sound and camera scale with size and stay restrained for small pickups.
- Funny and surprising beats correct. Losing should also make a good story.
- Premium stylized realism: designed silhouettes, believable materials, clear light. Not childish low-poly, not mobile-ad style. Never scale one mesh to fake a new tier.

These describe the target, not the method. Propose bolder mechanics, better visuals or a simpler design when you see them. Decide reversible things yourself; bring core gameplay, visual direction, monetization and scope changes to the Creative Director with a recommendation.

Treat feedback as a symptom and fix the cause: "not dramatic enough" can be the scale curve, camera, sound or reference objects, not only effects.

## Facts that are not obvious from the code

- **Balance lives in `game/src/config/`** and nowhere else. Gameplay code never special-cases one object.
- **`?test=1` turns off audio and the real frame loop.** Harness tests (`window.__ARENA__`) therefore cannot see audio or loop bugs. The December iPhone freeze passed every test for this reason. For those areas, also run the live loop or `tools/qa-audio-cues.mjs`.
- **An uncaught throw in the frame loop freezes the game for good.** Loop bodies go through `safeFrame`; errors reach the `client_error` telemetry event through `reportClientError`.
- **Web Audio throws** on an exponential ramp to 0 and on non-finite values, and cues pile up while the context is suspended.
- **iOS WebKit differs from Chromium:** a long press selects text, audio unlocks only on certain gestures, and app switches interrupt audio. Headless tests cannot confirm these. Say so, and ask for a check on a real iPhone.
- **Headless rendering is software.** Frame times compare before and after on one machine; they are never real FPS.
- **The host simulates online rounds.** Validate what arrives over the wire, and test with `tools/net-room-test.mjs` when session or sync code changes.
- **Villains:** marketing, portal and mobile builds use neutral villain names; only the website keeps the originals. The app also has its own original villain models (`hunterCastApp.ts`); the website's models never ship in it.
- **Music:** keep every existing track when adding one. Suno tracks are licensed through the owner's membership.
- **Portal rules:** a portal build carries only that portal's SDK, and no outside links or payments.
- The stack is Vite, TypeScript and three.js with custom collision. There is no React or physics engine; add one only if a feature truly needs it.

## Checking work

Pick the checks that could catch the mistake you might have made, and look at the screenshots yourself.

| Changed | Check |
| --- | --- |
| Anything | `npm run typecheck` |
| Arena gameplay | `npm run smoke`; `tools/halloween-test.mjs` or `tools/christmas-sleigh-test.mjs` for those maps |
| Touch, HUD, menus | `node tools/qa-touch.mjs --city <map>`; `node tools/build-portal.mjs native`, then `node tools/qa-native.mjs` |
| Steering or camera feel | `node tools/feel/stick.mjs [--mass N]`, needs a dev server on 127.0.0.1:5195 |
| Audio | `node tools/qa-audio-cues.mjs` |
| Performance, leaks | `tools/map-perf.mjs`, `tools/perf-measure.mjs`, `tools/soak.mjs` |
| Portal builds | the `tools/qa-crazygames-*`, `qa-portal-stability` and `qa-playgama-ads` scripts |
| Story mode | `npm run playtest` |

Tests rewrite files in `renders/`; restore the ones you did not mean to change.

## Where things are written down

`docs/design-decisions.md` (approvals, locks, corrections) · `docs/progression.md` · `docs/art-direction.md` · `docs/asset-guidelines.md` · `docs/halloween-mode.md` · `docs/mobile/README.md` · `docs/music/suno-prompts.md` · `release/README.md` · `docs/business/sales/`. Older design and architecture docs describe early phases; when a doc and the code disagree, trust the code and correct the doc.
