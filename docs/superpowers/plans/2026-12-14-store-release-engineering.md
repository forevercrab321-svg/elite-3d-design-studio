# Store Release Engineering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the remaining App Store / Google Play blockers so the iOS and Android builds can go to review: in-app data deletion + public deletion page, no user-typed names in the mobile app, privacy policy mobile section, and the store screenshots / graphics.

**Architecture:** Native-only behaviour is gated on `NATIVE_BUILD` (`game/src/platform/Platform.ts`); website and portal builds keep today's behaviour. Server deletion is a new Supabase Edge Function next to `supabase/functions/submit-match`. Store art is rendered from the real game with Playwright (landscape only — locked 2026-12-11).

**Tech Stack:** TypeScript, three.js, Vite, Supabase (Postgres, Edge Functions on Deno, anonymous auth), Playwright, ffmpeg.

**Spec:** `docs/superpowers/specs/2026-11-05-dual-store-launch-design.md` §5 (E5, E6, E7, E12, privacy policy) and `docs/mobile/store-checklist.md`; store rules in `docs/business/sales/platforms/app-store.md` (§3–§5) and `google-play.md` (§4–§7).

## Global Constraints

- Mobile = landscape only (`docs/design-decisions.md` Locked elements). Screenshots are landscape.
- Changes visible only in the native build unless stated; `npm run build:web` and portal builds behave as before (CrazyGames QA `tools/qa-crazygames-instant.mjs`, `qa-crazygames-invite.mjs` must still pass).
- All player-facing text through `L(zh, en)`; ≥ 44 px tap targets; safe-area aware; matches the new glass UI (`uiTokens.ts`).
- No secrets in the repo or client. The Edge Function uses the service role from the Supabase runtime environment only.
- `npx tsc --noEmit -p tsconfig.json`, `node tools/build-portal.mjs native` (its bundle check must pass) and `node tools/qa-native.mjs` at 844×390 and `--w 800 --h 360` must pass.
- Commit only your own files on `claude/gifted-goldberg-mz9n2p`, push with `git push -u origin claude/gifted-goldberg-mz9n2p`; trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` / `Claude-Session: https://claude.ai/code/session_01HrJej4mSimdcKNoWz6TE82`.

## Review Focus

1. A player who deletes their data and keeps playing gets a fresh anonymous identity; nothing of the old one (coins, cosmetics, name, local progress) survives, and the app does not crash or hang when offline (Supabase unreachable) — it says deletion needs a connection and leaves data intact.
2. The delete button cannot be triggered by one stray tap (two-step confirm).
3. In the native app no text a person typed is ever shown: own nickname, other players' names in lobby, room browser host names, board, name tags, kill feed, results.
4. Same player keeps the same generated name across clients (deterministic from their id), so friends can recognise each other in a room.
5. Store screenshots show the new UI, a body-kit skin, no debug overlays, no real villain names, correct pixel sizes, no alpha channel.

---

### Task A: Data deletion (E5, E6) + privacy policy, then mobile names (E7)

**Files:** Create `supabase/functions/delete-account/index.ts`, `public/legal/delete-data.html`; modify `public/legal/privacy.html`, `game/src/backend/supabase.ts` (client call + local reset helper), the settings UIs `game/src/arena/HubUi.ts` (home settings sheet) and `game/src/arena/ArenaPanels.ts` (in-room settings), `game/src/arena/autoName.ts`, and the name display path (`game/src/arena/ArenaSession.ts` roster names, HubUi public-room host names, anything else that renders a remote name). Docs: `docs/mobile/README.md` (deploy command).

- [ ] Edge Function `delete-account`: POST with the caller's JWT; verifies the user with `auth.getUser`, deletes `auth.users` row via the admin API (cascades to players, sessions, events, match_submissions, purchases, telemetry_rate; match_players.player_id set null — confirm against `supabase/migrations`), returns `{ ok: true }`; CORS like submit-match; rejects anonymous-less / invalid tokens with 401. Type-check with Deno if available, else `tsc` with a minimal shim; document `supabase functions deploy delete-account`.
- [ ] Client `deleteMyData()`: calls the function, then clears local progress/name/vehicle/city keys (list them from the code: `grow-arena-*` and the progress store), signs out, signs in anonymously again, reloads to home. Offline / non-OK → error message, nothing cleared.
- [ ] Settings (native build; also fine on website): "删除我的数据 / Delete my data" row at the bottom of both settings UIs → confirm dialog (`game/src/ui/confirm.ts`) stating what is deleted → second confirm → progress state → result.
- [ ] `public/legal/delete-data.html` zh+en: app name GROW EVERYTHING, developer ZHULE LI, in-app path (Settings → Delete my data), email request alternative (use the support address already in privacy.html / terms.html; if none, `support@` placeholder must NOT be invented — reuse what exists and note it for the lead), what is deleted, completed within 30 days; matches the legal page styling. Link it from privacy.html.
- [ ] `privacy.html`: add a "Mobile apps (iOS / Android)" section: anonymous ID, generated nickname, gameplay & diagnostics, no tracking, no ads, no selling, Supabase as processor, deletion path, not directed at children under 13.
- [ ] Mobile names (E7), native build only: nickname is always generated — settings shows it read-only with the 🎲 re-roll (no text input); any stored typed name is replaced by a generated one on first native launch. Every remote player's displayed name is `autoName(seed = their player id)` (deterministic, same language as the viewer), never their presence `nk` text; AI rival names unchanged. Room browser host names likewise.
- [ ] Verify: qa-native both sizes (update/extend: settings has no text input in native; delete row present with two-step confirm), a scripted check that remote presence names are replaced (use LocalNet `?net=local` two tabs or hubDemo), screenshots of settings + confirm cards (zh/en), CrazyGames QA still passes, website build still shows typed names.

### Task B: Store screenshots and graphics (E12)

**Files:** Create `tools/store-shots.mjs`; output `release/store/ios/{6.9,6.5,ipad13}/*.png`, `release/store/android/{phone,tablet}/*.png`, `release/store/android/feature-1024x500.png`, `release/store/README.md`. Do not edit game source (ask the lead if a test hook is missing).

- [ ] Script renders from a native build (`dist-native`, served statically like qa-native) at the exact device sizes, landscape, DPR chosen so the PNG pixel size is exact: iPhone 6.9″ 2868×1320 (or 2796×1290), iPhone 6.5″ 2778×1284 (or 2688×1242), iPad 13″ 2752×2064 (or 2732×2048); Play phone 16:9 e.g. 1920×1080, tablet 2560×1600 or 1920×1200; feature graphic 1024×500. Check current accepted sizes in docs/business/sales/platforms/app-store.md §6 / google-play.md §7.
- [ ] 5 shots per device class, zh and en sets: (1) home with a body-kit skin, (2) early round eating small things, (3) mid/late round big machine wrecking a street / landmark, (4) Halloween hunt (gentle native names), (5) results card. Use test hooks (`window.__ARENA__` session/game/step/render/autopilot, `?test=1`), equip skins via session.setCosmetics; hide nothing the real UI shows, but no debug overlays.
- [ ] Optional caption band is NOT added (raw gameplay; captions can come later).
- [ ] Strip alpha (RGB PNG), verify each file's pixel size with a script; look at every image; README lists files and which store slot they go to.
- [ ] Note: names visible in shots come from Task A's generated names once it lands — the lead will re-run the script after Task A; make the script re-runnable in one command.
