import { L, lang, otherLangLabel, setLang, toggleLang } from '../i18n';
import { track } from '../backend/telemetry';
import { CITIES, cityById } from '../world/cities';
import type { CityDef } from '../world/city';
import { newRoomCode, normalizeCode, type HubLike, type HubRoom } from '../net/Hub';
import { arenaConfig as A, roundSecondsFor } from '../config/arena';
import { HALLOWEEN as HW, isHalloween } from '../config/halloween';
import { isChristmas, pickerOrder } from '../config/christmas';
import { VEHICLES, VEHICLE_ORDER, type VehicleLook } from '../config/vehicles';
import { skinById } from '../config/cosmetics';
import { loadSettings, saveSettings } from '../settings';
import { mountSteerSlider } from '../ui/steerSlider';
import { progress } from './progress';
import { ArenaPanels, type PanelHooks } from './ArenaPanels';
import { GE_TOKENS } from './uiTokens';
import { shownName } from './autoName';

/**
 * The home screen (主页): one screen, one thing. The player's machine stands big in 3D in the
 * middle (HomeGarage, drawn in the hub's preview scene; ‹ › change the vehicle), and the right-hand
 * column holds only the level card and two buttons:
 *   PLAY               → your own public room, the round vs AI starts at once ("Quick play"); it is
 *                        listed as "warm-up vs AI" and anyone who joins restarts it as a real match
 *   Play with friends  → a bottom sheet: create a room (public / private), join by code, and the
 *                        public room list with a live "N online" count
 * The top bar carries the logo, a small live-count chip, coins, shop, settings and language. The
 * nickname is generated (autoName.ts) and is edited only in settings — nothing to type before a round.
 * Room states in the list: waiting (green, Join) · warm-up vs AI (amber, Join — the host restarts
 * with you) · playing (Watch, or Drop in on an AI seat; "ends in ~N s") · results (Join — next
 * round soon) · full (disabled). Names and cities are other people's input: textContent only.
 */
export type HubChoice = { kind: 'room'; code: string; from: 'quick' | 'list' | 'code' | 'create'; create: boolean; pub: boolean; warmup: boolean };

const CSS = `
#ge-hub { ${GE_TOKENS} position: fixed; inset: 0; z-index: 6; font-family: 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif; color: var(--ge-ink); -webkit-font-smoothing: antialiased;
  --pad-t: calc(var(--ge-s3) + var(--ge-st)); --pad-r: calc(max(16px, 2.6vw) + var(--ge-sr)); --pad-b: calc(var(--ge-s3) + var(--ge-sb)); --pad-l: calc(max(16px, 2.6vw) + var(--ge-sl));
  --side: clamp(260px, 30vw, 380px);
  display: grid; grid-template-columns: minmax(0, 1fr) var(--side); grid-template-rows: auto minmax(0, 1fr); column-gap: var(--ge-s4);
  padding: var(--pad-t) var(--pad-r) var(--pad-b) var(--pad-l);
  /* Vignette: the machine stays bright in the middle; the bar and the column get a dark backing. */
  background: linear-gradient(180deg, rgba(10,11,13,.62), rgba(10,11,13,0) 26%, rgba(10,11,13,0) 74%, rgba(10,11,13,.55)), linear-gradient(90deg, rgba(10,11,13,.28), rgba(10,11,13,0) 24%, rgba(10,11,13,0) 56%, rgba(10,11,13,.62)); }
#ge-hub [hidden] { display: none !important; }
/* The home owns the screen: no touch DASH / fullscreen corner / story HUD over it. */
body:has(#ge-hub) .ge-dash, body:has(#ge-hub) .ge-full, body:has(#ge-hub) #hud { display: none !important; }
#ge-hub button, #ge-hub input { font: inherit; color: inherit; }
#ge-hub button { cursor: pointer; -webkit-tap-highlight-color: transparent; }
#ge-hub button:focus-visible, #ge-hub input:focus-visible { outline: 2px solid var(--ge-accent); outline-offset: 2px; }
#ge-hub .glass { background: var(--ge-glass); border: 1px solid var(--ge-glass-line); backdrop-filter: var(--ge-glass-blur); -webkit-backdrop-filter: var(--ge-glass-blur); }
/* ── Top bar ── */
#ge-hub .top { grid-column: 1 / -1; display: flex; align-items: flex-start; justify-content: space-between; gap: var(--ge-s3); min-width: 0; }
#ge-hub .logo { line-height: 1; user-select: none; padding-top: 2px; }
#ge-hub .logo .g { display: block; font-size: 11px; font-weight: 800; letter-spacing: .42em; color: var(--ge-accent); }
#ge-hub .logo .e { display: block; font-size: clamp(22px, 2.6vw, 34px); font-weight: 900; letter-spacing: .06em; margin-top: 3px; text-shadow: 0 2px 14px rgba(0,0,0,.45); }
#ge-hub .tools { display: flex; gap: var(--ge-s2); align-items: center; flex-shrink: 0; }
#ge-hub .chip { display: inline-flex; align-items: center; gap: 7px; min-height: var(--ge-tap); box-sizing: border-box; padding: 0 14px; border-radius: 999px; font-size: var(--ge-fs-md); font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }
#ge-hub .chip.coins b { color: #ffd35a; font-weight: 900; }
#ge-hub .chip.live { font-size: var(--ge-fs-sm); font-weight: 700; color: var(--ge-muted); padding: 0 12px; }
#ge-hub .chip.live b { color: var(--ge-ink); }
#ge-hub .chip.live i, #ge-hub .sh-live i { width: 8px; height: 8px; flex-shrink: 0; border-radius: 50%; background: var(--ge-ok); animation: ge-pulse 2s ease-out infinite; }
@keyframes ge-pulse { 0% { box-shadow: 0 0 0 0 rgba(123,224,138,.55); } 70%, 100% { box-shadow: 0 0 0 6px rgba(123,224,138,0); } }
#ge-hub .ib { display: inline-grid; place-items: center; width: var(--ge-tap); height: var(--ge-tap); padding: 0; border-radius: 50%; font-size: 18px; font-weight: 800; line-height: 1; }
#ge-hub .ib.txt { width: auto; min-width: var(--ge-tap); padding: 0 12px; border-radius: 999px; font-size: var(--ge-fs-md); }
#ge-hub .ib:hover, #ge-hub .citycard:hover, #ge-hub .friends:hover { background: rgba(30,33,38,.7); }
/* ── Stage: the 3D machine is drawn under this transparent area; drag spins it ── */
#ge-hub .stage { grid-column: 1; grid-row: 2; position: relative; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; min-height: 0; touch-action: none; cursor: grab; }
#ge-hub .veh { display: grid; grid-template-columns: var(--ge-tap) minmax(0, 1fr) var(--ge-tap); align-items: center; gap: var(--ge-s3); width: min(420px, 100%); }
#ge-hub .arrow { width: var(--ge-tap); height: var(--ge-tap); border-radius: 50%; padding: 0 0 3px; font-size: 26px; font-weight: 700; line-height: 1; }
#ge-hub .arrow:active, #ge-hub .ib:active, #ge-hub .friends:active, #ge-hub .citycard:active { transform: scale(.95); }
#ge-hub .vname { text-align: center; min-width: 0; text-shadow: 0 2px 10px rgba(0,0,0,.6); }
#ge-hub .vname .n { font-size: var(--ge-fs-xl); font-weight: 900; letter-spacing: .04em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#ge-hub .vname .b { font-size: var(--ge-fs-sm); font-weight: 600; color: var(--ge-muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#ge-hub .dots { display: flex; gap: 6px; justify-content: center; margin-top: 6px; }
#ge-hub .dots i { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,.28); transition: background .2s, width .2s; }
#ge-hub .dots i.on { width: 16px; border-radius: 3px; background: var(--ge-accent); }
/* ── Right column: level card · PLAY · friends ── */
#ge-hub .side { grid-column: 2; grid-row: 2; display: flex; flex-direction: column; justify-content: center; gap: var(--ge-s2); min-height: 0; }
#ge-hub .citycard { display: grid; grid-template-columns: 40px minmax(0, 1fr) 14px; align-items: center; gap: var(--ge-s3); min-height: 60px; padding: 8px 14px 8px 10px; border-radius: var(--ge-r3); text-align: left; }
#ge-hub .lv { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 11px; background: rgba(255,179,71,.14); color: var(--ge-accent); font-size: 20px; font-weight: 900; box-shadow: 0 0 0 1px rgba(255,179,71,.35) inset; }
#ge-hub .citycard .nm, #ge-hub .crow .nm { font-size: var(--ge-fs-lg); font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#ge-hub .citycard .tg, #ge-hub .crow .tg { font-size: var(--ge-fs-sm); color: var(--ge-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px; }
#ge-hub .citycard .chev { font-size: 20px; color: var(--ge-dim); }
#ge-hub .quick { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: clamp(84px, 24vh, 132px); padding: 10px 14px 14px; border: 0; border-radius: var(--ge-r4);
  background: linear-gradient(180deg, #ffc25e, #ffa53a); color: var(--ge-accent-ink); box-shadow: 0 6px 0 #d97b1c, 0 14px 30px rgba(255,150,40,.32); animation: ge-cta 2.4s ease-in-out infinite; transition: transform .08s, box-shadow .08s; }
#ge-hub .quick .big { font-size: clamp(26px, 3.4vw, 40px); font-weight: 900; letter-spacing: .14em; line-height: 1; padding-left: .14em; }
#ge-hub .quick small { font-size: var(--ge-fs-xs); font-weight: 800; letter-spacing: .01em; opacity: .78; text-align: center; line-height: 1.3; }
#ge-hub .quick:hover { background: linear-gradient(180deg, #ffcb73, #ffad48); }
#ge-hub .quick:active { transform: translateY(4px); box-shadow: 0 2px 0 #d97b1c, 0 8px 20px rgba(255,150,40,.3); }
@keyframes ge-cta { 0%, 100% { filter: brightness(1); } 50% { filter: brightness(1.07); } }
#ge-hub .friends { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; border-radius: var(--ge-r3); font-size: var(--ge-fs-lg); font-weight: 900; letter-spacing: .04em; white-space: nowrap; }
#ge-hub .friends .n { font-size: var(--ge-fs-xs); font-weight: 800; color: var(--ge-ok); font-variant-numeric: tabular-nums; }
/* ── Sheets (friends, level picker, settings) ── */
#ge-hub .scrim { position: fixed; inset: 0; z-index: 9; background: var(--ge-scrim); opacity: 0; pointer-events: none; transition: opacity .18s; }
#ge-hub.sheet-open .scrim { opacity: 1; pointer-events: auto; }
#ge-hub .sheet { position: fixed; z-index: 10; left: var(--pad-l); right: var(--pad-r); bottom: 0; max-height: calc(100% - var(--ge-st) - 10px); display: flex; flex-direction: column; box-sizing: border-box;
  padding: var(--ge-s3) var(--ge-s4) calc(var(--ge-s3) + var(--ge-sb)); border-radius: var(--ge-r4) var(--ge-r4) 0 0; background: rgba(16,18,21,.94); border: 1px solid var(--ge-glass-line); border-bottom: 0; box-shadow: 0 -20px 60px rgba(0,0,0,.45);
  animation: ge-up .22s cubic-bezier(.2,.9,.25,1); }
#ge-hub .sheet.narrow, #ge-hub .sheet.wide { left: 50%; right: auto; width: min(520px, calc(100% - var(--pad-l) - var(--pad-r))); transform: translateX(-50%); animation-name: ge-up-c; }
#ge-hub .sheet.wide { width: min(980px, calc(100% - var(--pad-l) - var(--pad-r))); }
@keyframes ge-up { from { transform: translateY(40px); opacity: 0; } }
@keyframes ge-up-c { from { transform: translate(-50%, 40px); opacity: 0; } }
#ge-hub .sh-h { display: flex; align-items: center; gap: var(--ge-s3); margin-bottom: var(--ge-s3); min-width: 0; }
#ge-hub .sh-h h2 { margin: 0; font-size: var(--ge-fs-xl); font-weight: 900; letter-spacing: .04em; white-space: nowrap; }
#ge-hub .sh-live { display: inline-flex; align-items: center; gap: 7px; font-size: var(--ge-fs-sm); font-weight: 700; color: var(--ge-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; font-variant-numeric: tabular-nums; }
#ge-hub .sh-live b { color: var(--ge-ok); }
#ge-hub .sh-live.wait i { background: var(--ge-warn); animation: none; }
#ge-hub .sh-h .x { margin-left: auto; flex-shrink: 0; width: var(--ge-tap); height: var(--ge-tap); border: 0; border-radius: 50%; background: rgba(255,255,255,.08); font-size: 17px; }
#ge-hub .sh-b { min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.2) transparent; }
#ge-hub .fr-b { display: grid; grid-template-columns: minmax(250px, 300px) minmax(0, 1fr); gap: var(--ge-s4); min-height: 0; flex: 1; }
#ge-hub .fr-act { display: flex; flex-direction: column; gap: var(--ge-s2); min-height: 0; overflow-y: auto; }
#ge-hub .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: var(--ge-tap); box-sizing: border-box; border: 0; border-radius: var(--ge-r2); padding: 10px 16px; font-weight: 800; letter-spacing: .04em; background: rgba(255,255,255,.1); color: var(--ge-ink); white-space: nowrap; }
#ge-hub .btn:hover:not(:disabled) { background: rgba(255,255,255,.16); }
#ge-hub .btn:active:not(:disabled) { transform: translateY(1px); }
#ge-hub .btn:disabled { opacity: .45; cursor: default; }
#ge-hub .btn.primary { background: var(--ge-accent); color: var(--ge-accent-ink); }
#ge-hub .btn.primary:hover:not(:disabled) { background: #ffc46e; }
#ge-hub .lbl { font-size: var(--ge-fs-xs); font-weight: 800; letter-spacing: .14em; color: var(--ge-dim); margin-top: 2px; }
#ge-hub .row { display: flex; gap: var(--ge-s2); align-items: stretch; min-width: 0; }
#ge-hub .row > .grow { flex: 1 1 auto; min-width: 0; }
#ge-hub .seg { display: grid; grid-template-columns: 1fr 1fr; padding: 3px; gap: 3px; border-radius: var(--ge-r2); background: rgba(0,0,0,.32); border: 1px solid var(--ge-line); }
#ge-hub .seg button { min-height: var(--ge-tap); padding: 4px 8px; border: 0; border-radius: 9px; background: transparent; color: var(--ge-muted); font-size: var(--ge-fs-sm); font-weight: 800; white-space: nowrap; }
#ge-hub .seg button[aria-checked="true"] { background: rgba(255,255,255,.14); color: var(--ge-ink); box-shadow: 0 0 0 1px rgba(255,255,255,.18) inset; }
#ge-hub .hint { font-size: var(--ge-fs-xs); color: var(--ge-dim); line-height: 1.45; }
#ge-hub input.code, #ge-hub input.nick { min-width: 0; min-height: var(--ge-tap); box-sizing: border-box; padding: 8px 12px; border-radius: var(--ge-r2); border: 1px solid rgba(255,255,255,.18); background: rgba(0,0,0,.32); color: var(--ge-ink); font-size: var(--ge-fs-lg); }
#ge-hub input.code { letter-spacing: .22em; font-weight: 800; text-transform: uppercase; }
#ge-hub input.code::placeholder { letter-spacing: .06em; font-weight: 600; text-transform: none; color: var(--ge-dim); }
#ge-hub input.code[aria-invalid="true"] { border-color: var(--ge-bad); }
#ge-hub .err { font-size: var(--ge-fs-xs); color: var(--ge-bad); font-weight: 700; }
/* Room list */
#ge-hub .rooms { display: flex; flex-direction: column; min-height: 0; }
#ge-hub .rooms-h { font-size: var(--ge-fs-xs); font-weight: 800; letter-spacing: .14em; color: var(--ge-dim); margin: 2px 2px var(--ge-s2); }
#ge-hub .rooms-h b { color: var(--ge-ink); margin-left: 4px; }
#ge-hub .list { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: grid; align-content: start; gap: var(--ge-s2); scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.2) transparent; padding-right: 2px; }
#ge-hub .card { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: var(--ge-s3); padding: 8px 10px; border-radius: var(--ge-r2); background: var(--ge-card); border: 1px solid var(--ge-line); border-left: 3px solid var(--ge-line); }
#ge-hub .card.waiting { border-left-color: var(--ge-ok); }
#ge-hub .card.warmup { border-left-color: var(--ge-accent); }
#ge-hub .card.playing, #ge-hub .card.results { border-left-color: rgba(200,204,210,.45); }
#ge-hub .card.full { opacity: .62; }
#ge-hub .card .l1 { display: flex; align-items: center; gap: var(--ge-s2); min-width: 0; }
#ge-hub .card .nm { font-size: var(--ge-fs-md); font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
#ge-hub .card .l2 { display: flex; flex-wrap: wrap; gap: 2px 10px; margin-top: 3px; font-size: var(--ge-fs-xs); color: var(--ge-muted); }
#ge-hub .card .l2 .seats { font-weight: 800; color: var(--ge-ink); }
#ge-hub .card .l2 .why { color: var(--ge-dim); }
#ge-hub .card .l2 .eta { color: var(--ge-warn); font-variant-numeric: tabular-nums; }
#ge-hub .st { flex: 0 0 auto; font-size: var(--ge-fs-xs); font-weight: 800; letter-spacing: .04em; padding: 3px 8px; border-radius: 999px; white-space: nowrap; }
#ge-hub .st.waiting { color: #0b2a12; background: var(--ge-ok); }
#ge-hub .st.warmup { color: var(--ge-accent-ink); background: var(--ge-accent); }
#ge-hub .st.playing, #ge-hub .st.results { color: var(--ge-ink); background: rgba(200,204,210,.22); }
#ge-hub .st.full { color: var(--ge-muted); background: rgba(255,255,255,.08); border: 1px solid var(--ge-line); }
#ge-hub .st b { font-variant-numeric: tabular-nums; margin-left: 4px; }
#ge-hub .card .btn { min-width: 84px; padding: 8px 12px; }
#ge-hub .card .btn.join { background: var(--ge-ok); color: #0b2a12; }
#ge-hub .card .btn.warm { background: var(--ge-accent); color: var(--ge-accent-ink); }
#ge-hub .list:has(> .empty) { align-content: stretch; }
#ge-hub .empty { display: grid; place-items: center; align-content: center; gap: var(--ge-s3); min-height: 140px; padding: var(--ge-s4); text-align: center; color: var(--ge-muted); font-size: var(--ge-fs-sm); line-height: 1.6; border: 1px dashed rgba(255,255,255,.14); border-radius: var(--ge-r2); }
#ge-hub .empty .ic { font-size: 26px; line-height: 1; }
#ge-hub .empty b { color: var(--ge-ink); }
#ge-hub .skel { height: 56px; border-radius: var(--ge-r2); background: linear-gradient(90deg, rgba(255,255,255,.04), rgba(255,255,255,.09), rgba(255,255,255,.04)); background-size: 200% 100%; animation: ge-skel 1.4s linear infinite; }
@keyframes ge-skel { from { background-position: 200% 0; } to { background-position: 0 0; } }
/* Level picker rows */
#ge-hub .crow { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; align-items: center; gap: var(--ge-s3); width: 100%; min-height: 56px; padding: 7px 12px 7px 8px; margin-bottom: var(--ge-s2); text-align: left; border-radius: var(--ge-r2); border: 1px solid var(--ge-line); background: var(--ge-card); }
#ge-hub .crow[aria-pressed="true"] { border-color: var(--ge-accent); background: rgba(255,179,71,.12); box-shadow: 0 0 0 1px var(--ge-accent) inset; }
#ge-hub .crow:disabled { cursor: default; }
#ge-hub .crow:disabled .lv { background: rgba(255,255,255,.06); color: var(--ge-dim); box-shadow: none; }
#ge-hub .crow:disabled .nm { color: var(--ge-muted); }
#ge-hub .crow .ck { font-size: var(--ge-fs-lg); color: var(--ge-accent); font-weight: 900; }
#ge-hub .crow .lk { font-size: var(--ge-fs-xs); font-weight: 800; color: var(--ge-dim); white-space: nowrap; }
/* Settings */
#ge-hub .set { display: grid; grid-template-columns: 92px minmax(0, 1fr); align-items: center; gap: var(--ge-s3); margin-bottom: var(--ge-s3); font-size: var(--ge-fs-sm); font-weight: 800; color: var(--ge-muted); }
#ge-hub .set .row input.nick { flex: 1; }
#ge-hub output.nick { display: flex; align-items: center; flex: 1; min-width: 0; min-height: var(--ge-tap); box-sizing: border-box; padding: 8px 12px; border-radius: var(--ge-r2); background: rgba(255,255,255,.06); color: var(--ge-ink); font-size: var(--ge-fs-lg); font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#ge-hub .set.del { margin-top: var(--ge-s3); padding-top: var(--ge-s3); border-top: 1px solid var(--ge-line); }
#ge-hub .btn.danger { background: rgba(229,72,59,.16); color: #ff9a8d; box-shadow: inset 0 0 0 1px rgba(255,138,122,.35); }
#ge-hub .btn.danger:hover:not(:disabled) { background: rgba(229,72,59,.26); }
#ge-hub .set .vol { display: grid; grid-template-columns: minmax(0, 1fr) 44px; align-items: center; gap: var(--ge-s2); min-height: var(--ge-tap); }
#ge-hub .set .vol span { text-align: right; font-variant-numeric: tabular-nums; color: var(--ge-ink); }
#ge-hub .set input[type=range] { width: 100%; height: var(--ge-tap); margin: 0; accent-color: var(--ge-accent); }
#ge-hub .set .seg { max-width: 260px; }
@media (pointer: coarse) { #ge-hub .hint.keys { display: none; } }
#ge-hub .links { display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: var(--ge-s2); font-size: var(--ge-fs-sm); }
#ge-hub .links a { display: inline-flex; align-items: center; justify-content: center; min-height: var(--ge-tap); min-width: var(--ge-tap); padding: 0 4px; color: var(--ge-accent); }
/* "Starting…" */
#ge-hub .starting { display: none; }
#ge-hub.busy > :not(.starting) { pointer-events: none; }
#ge-hub.busy .top, #ge-hub.busy .side, #ge-hub.busy .veh { opacity: .25; transition: opacity .2s; }
#ge-hub.busy .starting { display: flex; position: fixed; inset: 0; z-index: 20; background: rgba(16,18,20,.6); backdrop-filter: blur(3px); align-items: center; justify-content: center; flex-direction: column; gap: 14px; font-size: 22px; font-weight: 800; letter-spacing: .08em; color: var(--ge-accent); text-shadow: 0 2px 12px rgba(0,0,0,.6); pointer-events: none; }
#ge-hub .starting i { width: 34px; height: 34px; border-radius: 50%; border: 4px solid rgba(255,179,71,.25); border-top-color: var(--ge-accent); animation: ge-spin .8s linear infinite; }
@keyframes ge-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { #ge-hub .quick, #ge-hub .chip.live i, #ge-hub .sh-live i, #ge-hub .skel, #ge-hub .sheet { animation: none !important; } #ge-hub .starting i { animation-duration: 2.4s; } }
/* Phones in landscape / short windows */
@media (max-height: 520px) and (min-width: 561px) {
  #ge-hub { --pad-t: calc(8px + var(--ge-st)); --pad-r: calc(10px + var(--ge-sr)); --pad-b: calc(6px + var(--ge-sb)); --pad-l: calc(10px + var(--ge-sl)); --side: clamp(240px, 34vw, 300px); column-gap: var(--ge-s3); }
  #ge-hub .logo .e { font-size: 21px; } #ge-hub .logo .g { font-size: 9.5px; }
  #ge-hub .chip { padding: 0 12px; } #ge-hub .chip.live { padding: 0 10px; }
  #ge-hub .vname .n { font-size: 18px; } #ge-hub .vname .b { font-size: var(--ge-fs-xs); }
  #ge-hub .dots { margin-top: 4px; }
  #ge-hub .citycard { min-height: 56px; } #ge-hub .citycard .nm { font-size: 15px; } #ge-hub .citycard .tg { font-size: var(--ge-fs-xs); }
  #ge-hub .quick { min-height: 86px; } #ge-hub .quick .big { font-size: 28px; }
  #ge-hub .friends { min-height: 48px; font-size: 15px; }
  #ge-hub .sheet { padding: 8px 12px calc(8px + var(--ge-sb)); }
  #ge-hub .sh-h { margin-bottom: 8px; } #ge-hub .sh-h h2 { font-size: 17px; }
  #ge-hub .fr-b { grid-template-columns: minmax(230px, 270px) minmax(0, 1fr); gap: var(--ge-s3); }
  #ge-hub .fr-act .hint { display: none; }
  #ge-hub .crow { min-height: 50px; margin-bottom: 6px; }
  #ge-hub .set { margin-bottom: 6px; }
}
/* Narrow portrait: machine on top, the column under it; sheets go full width. */
@media (max-width: 700px) and (min-height: 521px) {
  #ge-hub { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; row-gap: var(--ge-s3); }
  #ge-hub .stage { grid-column: 1; grid-row: 2; } #ge-hub .side { grid-column: 1; grid-row: 3; }
  #ge-hub .tools .chip.live { display: none; }
  #ge-hub .sheet, #ge-hub .sheet.narrow, #ge-hub .sheet.wide { left: 0; right: 0; width: auto; transform: none; animation-name: ge-up; padding-inline: calc(12px + var(--ge-sl)) calc(12px + var(--ge-sr)); }
  #ge-hub .fr-b { grid-template-columns: minmax(0, 1fr); overflow-y: auto; } #ge-hub .list { overflow: visible; }
}
/* Home shop: the lobby's shop panel (ArenaPanels, styled under #arena) hosted over the home. */
#arena.ge-home-panels { ${GE_TOKENS} position: fixed; inset: 0; z-index: 12; pointer-events: none; font-family: 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif; color: var(--ge-ink); -webkit-font-smoothing: antialiased; }
#arena.ge-home-panels[hidden], #arena.ge-home-panels [hidden] { display: none !important; }
#arena.ge-home-panels button { font: inherit; color: inherit; cursor: pointer; }
#arena.ge-home-panels .h { font-size: var(--ge-fs-sm); font-weight: 800; letter-spacing: .14em; color: var(--ge-muted); margin: 2px 2px var(--ge-s3); }
#arena.ge-home-panels .chip { display: inline-flex; align-items: center; font-size: var(--ge-fs-sm); font-weight: 800; padding: 6px 12px; border-radius: 999px; background: rgba(255,255,255,.08); white-space: nowrap; margin-left: auto; }
#arena.ge-home-panels .coins { color: #ffd35a; }
#arena.ge-home-panels .btn { display: inline-flex; align-items: center; justify-content: center; min-height: var(--ge-tap); box-sizing: border-box; border: 0; border-radius: var(--ge-r2); padding: 10px 16px; font-weight: 800; background: rgba(255,255,255,.12); color: var(--ge-ink); }
#arena.ge-home-panels .btn.primary { background: var(--ge-accent); color: var(--ge-accent-ink); }
`;

export interface HubUiHooks {
  /** Current nickname; `setName` cleans and saves a typed one; `rerollName` picks a new generated one. */
  name(): string;
  setName(n: string): string;
  rerollName(): string;
  /** Native apps: the name is always generated — shown read-only with 🎲, no text field. */
  nameLocked?: boolean;
  /** Settings → "Delete my data" (absent: no such row, e.g. on portals). */
  deleteData?: () => void;
  vehicle(): VehicleLook;
  setVehicle(v: VehicleLook): void;
  city(): string;
  setCity(id: string): void;
  /** Horizontal drag on the stage (px): spins the 3D machine. */
  spin?(px: number): void;
  /** The drag ended (the machine eases back to its pose). */
  spinEnd?(): void;
  /** Music / SFX volumes changed in settings. */
  volumes?(music: number, sfx: number): void;
  /** Shop panel hooks (the shop is the lobby's own panel, hosted on the home). */
  panels?: PanelHooks;
  onStory?: () => void;
}

/** "about N s" / "about N min" until a round ends. */
function etaText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return L('即将结束', 'ending now');
  if (s >= 120) {
    const m = Math.round(s / 60);
    return L(`约 ${m} 分钟后结束`, `ends in ~${m} min`);
  }
  const r = Math.max(5, Math.round(s / 5) * 5);
  return L(`约 ${r} 秒后结束`, `ends in ~${r} s`);
}

/** Level card subtitle: "Level 1 · Oriental Pearl Tower" / event / bonus map. */
function citySub(c: CityDef): string {
  const landmark = L(c.climaxNameZh, c.climaxName.replace(/^the /, '').replace(/^./, (m) => m.toUpperCase()));
  if (isHalloween(c.id)) return L(`限时活动 · ${HW.maxPlayers} 人 · ${roundSecondsFor(c.id) / 60} 分钟`, `Event · ${HW.maxPlayers} players · ${roundSecondsFor(c.id) / 60} min`);
  if (isChristmas(c.id)) return L(`限时活动 · ${landmark}`, `Event · ${landmark}`);
  return c.level ? L(`第 ${c.level} 关 · ${landmark}`, `Level ${c.level} · ${landmark}`) : L(`加分关 · ${landmark}`, `Bonus map · ${landmark}`);
}
const cityBadge = (c: CityDef): string => (isHalloween(c.id) ? '🎃' : isChristmas(c.id) ? '🎄' : c.level ? String(c.level) : '★');
const unlocked = (c: CityDef): boolean => c.level <= progress().unlocked;

type SheetId = 'friends' | 'cities' | 'settings';

export class HubUi {
  private readonly el = document.createElement('div');
  private readonly style = document.createElement('style');
  private pub = true;
  private resolve: ((c: HubChoice) => void) | null = null;
  private readonly clock: number;
  private sheet: SheetId | null = null;
  private returnFocus: HTMLElement | null = null;
  private panelHost: HTMLElement | null = null;
  private panels: ArenaPanels | null = null;
  private readonly onKey = (e: KeyboardEvent) => this.key(e);
  private readonly offHub: () => void;

  constructor(
    private readonly hub: HubLike,
    private readonly hooks: HubUiHooks,
  ) {
    this.style.textContent = CSS;
    document.head.appendChild(this.style);
    this.el.id = 'ge-hub';
    this.el.setAttribute('role', 'main');
    this.el.innerHTML = `
      <div class="top">
        <div class="logo" aria-label="GROW EVERYTHING"><span class="g">GROW</span><span class="e">EVERYTHING</span></div>
        <div class="tools">
          <span class="chip live glass" role="status" aria-live="polite" hidden><i></i><span class="txt"></span></span>
          <span class="chip coins glass" title="${L('金币', 'Coins')}">◎ <b class="cv"></b></span>
          ${hooks.panels ? `<button class="ib glass" data-a="shop" aria-label="${L('商店', 'Shop')}">🛒</button>` : ''}
          <button class="ib glass" data-a="settings" aria-label="${L('设置', 'Settings')}">⚙</button>
          <button class="ib txt glass" data-a="lang" aria-label="${L('Switch to English', '切换到中文')}">${otherLangLabel()}</button>
        </div>
      </div>
      <section class="stage" aria-label="${L('你的车', 'Your machine')}">
        <div class="veh">
          <button class="arrow glass" data-a="prev" aria-label="${L('上一辆车', 'Previous vehicle')}">‹</button>
          <div class="vname" aria-live="polite"><div class="n"></div><div class="b"></div><div class="dots" aria-hidden="true">${VEHICLE_ORDER.map(() => '<i></i>').join('')}</div></div>
          <button class="arrow glass" data-a="next" aria-label="${L('下一辆车', 'Next vehicle')}">›</button>
        </div>
      </section>
      <section class="side" aria-label="${L('开始游戏', 'Play')}">
        <button class="citycard glass" data-a="city" aria-haspopup="dialog"><span class="lv"></span><span><div class="nm"></div><div class="tg"></div></span><span class="chev">›</span></button>
        <button class="quick" data-a="quick"><span class="big">${L('开 始', 'PLAY')}</span><small>${L('和 AI 马上开局 · 好友进房自动变真人局', 'Starts now vs AI · friends can join in')}</small></button>
        <button class="friends glass" data-a="friends" aria-haspopup="dialog">👥 ${L('和好友一起玩', 'Play with friends')}<span class="n"></span></button>
      </section>
      <div class="scrim" data-a="close"></div>
      <section class="sheet wide" data-sheet="friends" role="dialog" aria-modal="true" aria-label="${L('和好友一起玩', 'Play with friends')}" hidden>
        <div class="sh-h"><h2>👥 ${L('和好友一起玩', 'Play with friends')}</h2><span class="sh-live wait" role="status" aria-live="polite"><i></i><span class="txt">${L('正在连接大厅…', 'Connecting…')}</span></span><button class="x" data-a="close" aria-label="${L('关闭', 'Close')}">✕</button></div>
        <div class="fr-b">
          <div class="fr-act">
            <div class="lbl">${L('创建房间', 'CREATE A ROOM')}</div>
            <div class="seg" role="radiogroup" aria-label="${L('谁可以加入', 'Who can join')}"><button role="radio" data-pub="1">🌐 ${L('公开', 'Public')}</button><button role="radio" data-pub="0">🔒 ${L('私密', 'Private')}</button></div>
            <button class="btn primary" data-a="create">➕ ${L('创建房间', 'Create room')}</button>
            <div class="hint pubhint"></div>
            <div class="lbl">${L('输入房间号', 'JOIN BY CODE')}</div>
            <form class="row codeform" novalidate>
              <input class="code grow" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="${L('房间号', 'Room code')}" aria-label="${L('房间号', 'Room code')}">
              <button class="btn" type="submit">${L('加入', 'Join')}</button>
            </form>
            <div class="err" role="alert" hidden></div>
          </div>
          <div class="rooms"><div class="rooms-h">${L('公开房间', 'PUBLIC ROOMS')}<b class="rn"></b></div><div class="list" role="list"></div></div>
        </div>
      </section>
      <section class="sheet narrow" data-sheet="cities" role="dialog" aria-modal="true" aria-label="${L('选关卡', 'Pick a level')}" hidden>
        <div class="sh-h"><h2>${L('选关卡', 'Pick a level')}</h2><button class="x" data-a="close" aria-label="${L('关闭', 'Close')}">✕</button></div>
        <div class="sh-b clist"></div>
      </section>
      <section class="sheet narrow" data-sheet="settings" role="dialog" aria-modal="true" aria-label="${L('设置', 'Settings')}" hidden>
        <div class="sh-h"><h2>⚙ ${L('设置', 'Settings')}</h2><button class="x" data-a="close" aria-label="${L('关闭', 'Close')}">✕</button></div>
        <div class="sh-b setb"></div>
      </section>
      <div class="starting" role="status" aria-live="polite"><i></i><span>${L('正在开局…', 'Starting…')}</span></div>`;
    document.body.appendChild(this.el);
    if (hooks.panels) {
      // The shop is the lobby's panel (ArenaPanels styles itself under #arena): host it in a small
      // #arena layer of our own while the home is up; it is removed before the lobby builds its own.
      this.panelHost = document.createElement('div');
      this.panelHost.id = 'arena';
      this.panelHost.className = 'ge-home-panels';
      document.body.appendChild(this.panelHost);
      const ph = hooks.panels;
      this.panels = new ArenaPanels(this.panelHost, {
        ...ph,
        changed: () => (ph.changed(), this.renderCoins()),
        equipped: (skin, horn, hat) => (ph.equipped(skin, horn, hat), this.renderVehicle()),
      });
    }
    this.wire();
    this.renderPub();
    this.renderVehicle();
    this.renderCity();
    this.renderCoins();
    this.render();
    this.offHub = hub.onChange(() => this.render());
    addEventListener('keydown', this.onKey);
    // "ends in ~N s" counts down between announcements.
    this.clock = window.setInterval(() => this.tickEta(), 1000);
  }

  /** Wait for the player's choice. */
  show(): Promise<HubChoice> {
    return new Promise((resolve) => {
      this.resolve = resolve;
      if (matchMedia('(pointer: fine)').matches) (this.el.querySelector('.quick') as HTMLElement).focus({ preventScroll: true });
    });
  }

  dispose(): void {
    this.resolve = null;
    window.clearInterval(this.clock);
    this.offHub();
    removeEventListener('keydown', this.onKey);
    this.releasePanels();
    this.el.remove();
    this.style.remove();
  }

  /** The choice is made: show "Starting…" (the room connects next, which can take a few seconds). */
  busy(): void {
    this.close();
    this.releasePanels();
    this.el.classList.add('busy');
  }

  /** Android back / Escape: close the shop or the open sheet. False when nothing was open. */
  back(): boolean {
    if (this.panels?.open) {
      this.panels.close();
      return true;
    }
    if (this.sheet) {
      this.close();
      return true;
    }
    return false;
  }

  /** Where the machine should stand on screen (0–1 of the viewport): the middle of the stage, a bit above its name. */
  focus(): { x: number; y: number } {
    const st = (this.el.querySelector('.stage') as HTMLElement).getBoundingClientRect();
    const veh = (this.el.querySelector('.veh') as HTMLElement).getBoundingClientRect();
    const w = Math.max(1, innerWidth);
    const h = Math.max(1, innerHeight);
    if (st.width < 2) return { x: 0.5, y: 0.45 };
    // Centre of the free area between the top of the stage and the vehicle name.
    return { x: (st.left + st.width / 2) / w, y: (st.top + (veh.top - st.top) * 0.62) / h };
  }

  /** Coins / looks changed elsewhere (shop): refresh the chip. */
  renderCoins(): void {
    (this.el.querySelector('.coins .cv') as HTMLElement).textContent = progress().coins.toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US');
  }

  private releasePanels(): void {
    this.panels?.close();
    this.panelHost?.remove();
    this.panelHost = null;
    this.panels = null;
  }

  private done(c: HubChoice): void {
    if (!this.resolve) return; // a second click while starting
    this.busy();
    const r = this.resolve;
    this.resolve = null;
    // Let "Starting…" paint before the room is built (that work blocks the page for a moment).
    // rAF can be paused in a throttled cross-origin iframe: a timer makes sure the click always goes through.
    let sent = false;
    const go = () => {
      if (sent) return;
      sent = true;
      r(c);
    };
    requestAnimationFrame(() => requestAnimationFrame(go));
    setTimeout(go, 150);
  }

  private create(pub: boolean): void {
    track('room_create', { public: pub });
    this.done({ kind: 'room', code: newRoomCode(), from: 'create', create: true, pub, warmup: false });
  }

  // ── Sheets ──────────────────────────────────────────────────────────────
  private open(id: SheetId): void {
    if (this.sheet === id) return;
    if (!this.sheet) this.returnFocus = document.activeElement as HTMLElement | null;
    this.el.querySelectorAll<HTMLElement>('.sheet').forEach((s) => (s.hidden = s.dataset.sheet !== id));
    this.sheet = id;
    this.el.classList.add('sheet-open');
    if (id === 'cities') this.renderCities();
    if (id === 'settings') this.renderSettings();
    if (id === 'friends') track('friends_sheet', {});
    const first = this.el.querySelector<HTMLElement>(`.sheet[data-sheet="${id}"] ${id === 'cities' ? '.crow[aria-pressed="true"]' : '.x'}`);
    first?.focus({ preventScroll: true });
  }

  private close(): void {
    if (!this.sheet) return;
    this.el.querySelectorAll<HTMLElement>('.sheet').forEach((s) => (s.hidden = true));
    this.sheet = null;
    this.el.classList.remove('sheet-open');
    this.returnFocus?.focus({ preventScroll: true });
    this.returnFocus = null;
  }

  private key(e: KeyboardEvent): void {
    if (this.el.classList.contains('busy')) return;
    if (e.code === 'Escape') {
      if (this.back()) e.preventDefault();
      return;
    }
    if (this.sheet || this.panels?.open || e.target instanceof HTMLInputElement) return;
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
      this.stepVehicle(e.code === 'ArrowLeft' ? -1 : 1);
    }
  }

  private stepVehicle(dir: number): void {
    const i = VEHICLE_ORDER.indexOf(this.hooks.vehicle());
    const v = VEHICLE_ORDER[(i + dir + VEHICLE_ORDER.length) % VEHICLE_ORDER.length];
    this.hooks.setVehicle(v);
    this.renderVehicle();
  }

  private wire(): void {
    const q = <T extends HTMLElement>(s: string) => this.el.querySelector(s) as T;
    this.el.querySelectorAll<HTMLElement>('[data-a]').forEach((b) => {
      const a = b.dataset.a;
      b.onclick = (e) => {
        if (a === 'quick') {
          // Your own public room with the warm-up vs AI started at once (strangers see it, may join).
          track('quick_play_ai', { vehicle: this.hooks.vehicle(), city: this.hooks.city() });
          this.done({ kind: 'room', code: newRoomCode(), from: 'quick', create: true, pub: true, warmup: true });
        } else if (a === 'friends') this.open('friends');
        else if (a === 'city') this.open('cities');
        else if (a === 'settings') this.open('settings');
        else if (a === 'shop') this.panels?.showShop();
        else if (a === 'lang') toggleLang();
        else if (a === 'prev') this.stepVehicle(-1);
        else if (a === 'next') this.stepVehicle(1);
        else if (a === 'create') this.create(this.pub);
        else if (a === 'close' && (e.target === b || b.classList.contains('x'))) this.close();
      };
    });
    this.el.querySelectorAll<HTMLButtonElement>('.seg button').forEach((b) => {
      b.onclick = () => {
        this.pub = b.dataset.pub === '1';
        this.renderPub();
      };
    });
    // Drag across the stage spins the machine (a tap does nothing; buttons keep their own taps).
    const stage = q<HTMLElement>('.stage');
    let lastX: number | null = null;
    stage.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      lastX = e.clientX;
      stage.setPointerCapture?.(e.pointerId);
    });
    stage.addEventListener('pointermove', (e) => {
      if (lastX === null) return;
      this.hooks.spin?.(e.clientX - lastX);
      lastX = e.clientX;
    });
    const end = () => {
      if (lastX !== null) this.hooks.spinEnd?.();
      lastX = null;
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('lostpointercapture', end);
    const form = q<HTMLFormElement>('.codeform');
    const input = q<HTMLInputElement>('input.code');
    const err = q<HTMLElement>('.err');
    input.oninput = () => {
      input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      input.removeAttribute('aria-invalid');
      err.hidden = true;
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const code = normalizeCode(input.value);
      if (!code) {
        input.setAttribute('aria-invalid', 'true');
        err.textContent = L('房间号是 4–8 位字母或数字', 'A room code is 4–8 letters or digits');
        err.hidden = false;
        input.focus();
        return;
      }
      track('room_join', { source: 'code' });
      const listed = this.hub.view().rooms.some((r) => r.code === code);
      this.done({ kind: 'room', code, from: 'code', create: false, pub: listed, warmup: false });
    };
  }

  // ── Home content ───────────────────────────────────────────────────────
  private renderVehicle(): void {
    const id = this.hooks.vehicle();
    const v = VEHICLES[id];
    const skin = skinById(progress().skin);
    (this.el.querySelector('.vname .n') as HTMLElement).textContent = L(v.nameZh, v.name);
    // Blurb; with a body kit or paint job equipped, its name leads (the machine on the pad wears it).
    const look = skin.id !== 'stock' ? `${L(skin.nameZh, skin.name)} · ` : '';
    (this.el.querySelector('.vname .b') as HTMLElement).textContent = `${look}${L(v.blurbZh, v.blurb)}`;
    this.el.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('on', VEHICLE_ORDER[i] === id));
  }

  private renderCity(): void {
    const c = cityById(this.hooks.city()) ?? CITIES[0];
    (this.el.querySelector('.citycard .lv') as HTMLElement).textContent = cityBadge(c);
    (this.el.querySelector('.citycard .nm') as HTMLElement).textContent = L(c.nameZh, c.name);
    (this.el.querySelector('.citycard .tg') as HTMLElement).textContent = citySub(c);
    (this.el.querySelector('.citycard') as HTMLElement).setAttribute('aria-label', `${L('关卡', 'Level')}: ${L(c.nameZh, c.name)} · ${citySub(c)}`);
  }

  private renderCities(): void {
    const list = this.el.querySelector('.clist') as HTMLElement;
    list.textContent = '';
    const cur = this.hooks.city();
    for (const c of pickerOrder(CITIES)) {
      const open = unlocked(c);
      const b = document.createElement('button');
      b.className = 'crow';
      b.disabled = !open;
      b.setAttribute('aria-pressed', String(c.id === cur));
      b.innerHTML = `<span class="lv"></span><span><div class="nm"></div><div class="tg"></div></span><span class="${open ? 'ck' : 'lk'}"></span>`;
      (b.querySelector('.lv') as HTMLElement).textContent = open ? cityBadge(c) : '🔒';
      (b.querySelector('.nm') as HTMLElement).textContent = L(c.nameZh, c.name);
      (b.querySelector('.tg') as HTMLElement).textContent = open ? L(c.taglineZh ?? c.tagline, c.tagline) : L(`赢下第 ${c.level - 1} 关解锁`, `Win level ${c.level - 1} to unlock`);
      (b.querySelector('.ck, .lk') as HTMLElement).textContent = open ? (c.id === cur ? '✓' : '') : L(`第 ${c.level} 关`, `Level ${c.level}`);
      b.onclick = () => {
        if (!open) return;
        if (c.id !== cur) {
          track('home_city', { city: c.id });
          this.hooks.setCity(c.id);
          this.renderCity();
        }
        this.close();
      };
      list.appendChild(b);
    }
  }

  private renderSettings(): void {
    const s = loadSettings();
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const body = this.el.querySelector('.setb') as HTMLElement;
    body.innerHTML = `
      ${
        this.hooks.nameLocked
          ? `<div class="set">${L('昵称', 'Name')}<span class="row"><output class="nick grow" aria-live="polite"></output><button class="btn" data-n="roll" aria-label="${L('随机换一个昵称', 'Random name')}">🎲</button></span></div>`
          : `<label class="set">${L('昵称', 'Name')}<span class="row"><input class="nick grow" maxlength="16" autocomplete="off" enterkeyhint="done" aria-label="${L('昵称', 'Name')}"><button class="btn" data-n="roll" aria-label="${L('随机换一个昵称', 'Random name')}">🎲</button></span></label>`
      }
      <label class="set">${L('音乐', 'Music')}<span class="vol"><input type="range" min="0" max="100" step="5" data-k="music" value="${Math.round(s.music * 100)}"><span>${pct(s.music)}</span></span></label>
      <label class="set">${L('音效', 'Sound FX')}<span class="vol"><input type="range" min="0" max="100" step="5" data-k="sfx" value="${Math.round(s.sfx * 100)}"><span>${pct(s.sfx)}</span></span></label>
      <div class="set">${L('转向灵敏度', 'Steering')}<span class="vol steer"></span></div>
      <div class="set">${L('语言', 'Language')}<div class="seg" role="radiogroup" aria-label="${L('语言', 'Language')}"><button role="radio" data-lang="zh" aria-checked="${lang === 'zh'}">中文</button><button role="radio" data-lang="en" aria-checked="${lang === 'en'}">English</button></div></div>
      ${this.hooks.onStory ? `<div class="set">${L('更多', 'More')}<span><button class="btn" data-n="story">📖 ${L('剧情模式', 'Story mode')}</button></span></div>` : ''}
      <div class="hint keys">${L('键盘：W/S 前进倒车 · A/D 转向 · 空格冲刺 · 1–6 表情 · H 喇叭 · V 视角', 'Keys: W/S drive · A/D steer · SPACE dash · 1–6 emotes · H horn · V camera')}</div>
      <div class="links"><a href="${import.meta.env.BASE_URL}legal/privacy.html" target="_blank" rel="noopener">${L('隐私政策', 'Privacy')}</a><a href="${import.meta.env.BASE_URL}legal/terms.html" target="_blank" rel="noopener">${L('用户协议', 'Terms')}</a><a href="${import.meta.env.BASE_URL}legal/credits.html" target="_blank" rel="noopener">${L('致谢', 'Credits')}</a></div>
      ${this.hooks.deleteData ? `<div class="set del">${L('数据', 'Data')}<span><button class="btn danger" data-n="delete">${L('删除我的数据', 'Delete my data')}</button></span></div>` : ''}`;
    const nick = body.querySelector('.nick') as HTMLInputElement | HTMLOutputElement;
    nick.value = this.hooks.name();
    if (nick instanceof HTMLInputElement) {
      nick.onchange = () => (nick.value = this.hooks.setName(nick.value));
      nick.onkeydown = (e) => e.key === 'Enter' && nick.blur();
    }
    (body.querySelector('[data-n="roll"]') as HTMLButtonElement).onclick = () => (nick.value = this.hooks.rerollName());
    const del = body.querySelector('[data-n="delete"]') as HTMLButtonElement | null;
    if (del) del.onclick = () => this.hooks.deleteData?.();
    const story = body.querySelector('[data-n="story"]') as HTMLButtonElement | null;
    if (story) story.onclick = () => this.hooks.onStory?.();
    body.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((r) => {
      r.oninput = () => {
        const v = Number(r.value) / 100;
        if (r.dataset.k === 'music') s.music = v;
        else s.sfx = v;
        (r.nextElementSibling as HTMLElement).textContent = pct(v);
        saveSettings({ music: s.music, sfx: s.sfx });
        this.hooks.volumes?.(s.music, s.sfx);
      };
    });
    mountSteerSlider(body.querySelector('.steer') as HTMLElement);
    body.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.lang !== lang) setLang(b.dataset.lang as 'zh' | 'en');
      };
    });
  }

  private renderPub(): void {
    this.el.querySelectorAll<HTMLButtonElement>('.fr-act .seg button').forEach((b) => b.setAttribute('aria-checked', String((b.dataset.pub === '1') === this.pub)));
    (this.el.querySelector('.pubhint') as HTMLElement).textContent = this.pub
      ? L('公开：出现在右边的列表里，好友和路人都能加入', 'Public: listed on the right, friends and strangers can join')
      : L('私密：不出现在列表里，只有拿到邀请链接或房间号的人能进', 'Private: not listed, only people with the invite link or code can join');
  }

  // ── Directory (live count + public rooms) ──────────────────────────────
  private render(): void {
    const v = this.hub.view();
    const n = v.capped ? `${v.online}+` : String(v.online);
    // Home chip: only a real number, never 0 / 1 standing in for "unknown"; nothing while connecting or offline.
    const chip = this.el.querySelector('.chip.live') as HTMLElement;
    chip.hidden = !v.available;
    if (v.available) (chip.querySelector('.txt') as HTMLElement).innerHTML = L(`<b>${n}</b> 在线`, `<b>${n}</b> online`);
    const fn = this.el.querySelector('.friends .n') as HTMLElement;
    fn.textContent = v.available && v.rooms.length ? `· ${v.rooms.length}` : '';
    fn.setAttribute('aria-label', v.available && v.rooms.length ? L(`${v.rooms.length} 个公开房间`, `${v.rooms.length} public rooms`) : '');
    // Sheet header: the full line.
    const live = this.el.querySelector('.sh-live') as HTMLElement;
    const txt = live.querySelector('.txt') as HTMLElement;
    live.classList.toggle('wait', !v.available);
    const rooms = v.rooms.length + v.privateRooms;
    if (v.available) txt.innerHTML = L(`<b>${n}</b> 人在线 · ${rooms} 个房间`, `<b>${n}</b> online · ${rooms} ${rooms === 1 ? 'room' : 'rooms'}`);
    else txt.textContent = v.status === 'error' ? L('大厅暂时连不上', 'Lobby unreachable') : L('正在连接大厅…', 'Connecting…');
    live.hidden = v.status === 'off';
    (this.el.querySelector('.rooms-h .rn') as HTMLElement).textContent = v.available && v.rooms.length ? String(v.rooms.length) : '';
    const list = this.el.querySelector('.list') as HTMLElement;
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.join ?? null;
    const scroll = list.scrollTop;
    list.textContent = '';
    if (v.status === 'error') {
      list.appendChild(this.emptyState('📡', L('暂时连不上在线大厅 — 可以先创建房间，把链接发给好友', 'Can’t reach the online lobby right now — create a room and send friends the link')));
      return;
    }
    if (!v.ready) {
      for (let i = 0; i < 3; i++) list.appendChild(Object.assign(document.createElement('div'), { className: 'skel' }));
      return;
    }
    if (!v.rooms.length) {
      list.appendChild(this.emptyState('🛰', L('还没有公开房间 — <b>创建一个</b>，好友和路人都能加入', 'No public rooms yet — <b>create one</b> and friends and strangers can join')));
      return;
    }
    for (const r of v.rooms) list.appendChild(this.card(r));
    list.scrollTop = scroll;
    if (focusKey) (list.querySelector(`[data-join="${focusKey}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private tickEta(): void {
    const now = Date.now();
    this.el.querySelectorAll<HTMLElement>('.eta[data-ends]').forEach((e) => (e.textContent = etaText(Number(e.dataset.ends) - now)));
  }

  private emptyState(icon: string, html: string): HTMLElement {
    const d = document.createElement('div');
    d.className = 'empty';
    d.setAttribute('role', 'listitem');
    d.innerHTML = `<div class="ic">${icon}</div><div>${html}</div>`;
    return d;
  }

  private card(r: HubRoom): HTMLElement {
    const kind = r.full ? 'full' : r.phase;
    const now = Date.now();
    const left = r.endsAt ? r.endsAt - now : null;
    // Mid-round drop-in: a newcomer takes over an AI rival until the last seconds of the round.
    const dropIn = r.phase === 'playing' && !r.full && r.bots && left !== null && left > A.dropInCutoffSeconds * 1000;
    const d = document.createElement('div');
    d.className = `card ${kind}`;
    d.setAttribute('role', 'listitem');
    d.innerHTML = `<div><div class="l1"><span class="st ${kind}"></span><span class="nm"></span></div><div class="l2"><span class="city"></span><span class="seats"></span><span class="why"></span></div></div><button class="btn"></button>`;
    const chip = d.querySelector('.st') as HTMLElement;
    const btn = d.querySelector('.btn') as HTMLButtonElement;
    const label: Record<string, [string, string, string]> = {
      waiting: [L('等待中', 'Waiting'), L('加入', 'Join'), 'join'],
      warmup: [L('和 AI 热身', 'Warm-up vs AI'), L('加入', 'Join'), 'warm'],
      playing: [L('游戏中', 'Playing'), dropIn ? L('中途加入', 'Drop in') : L('观战', 'Watch'), ''],
      results: [L('结算中', 'Results'), L('加入', 'Join'), ''],
      full: [L('已满', 'Full'), L('已满', 'Full'), ''],
    };
    const [chipText, btnText, btnCls] = label[kind];
    chip.textContent = chipText;
    chip.appendChild(Object.assign(document.createElement('b'), { textContent: `${r.humans}/${r.max}` }));
    btn.textContent = btnText;
    if (btnCls) btn.classList.add(btnCls);
    btn.disabled = r.full;
    btn.dataset.join = r.code;
    // Native apps never show a typed host name: shownName seeds the generated one with the room code.
    const name = shownName(r.host || L('玩家', 'Player'), r.code);
    (d.querySelector('.nm') as HTMLElement).textContent = L(`${name}的房间`, `${name}'s room`);
    const city = cityById(r.city);
    (d.querySelector('.city') as HTMLElement).textContent = city ? `📍 ${L(city.nameZh, city.name)}` : '';
    (d.querySelector('.seats') as HTMLElement).textContent = r.bots ? L('含 AI 对手', 'with AI rivals') : L('仅真人', 'humans only');
    const why = d.querySelector('.why') as HTMLElement;
    if (left !== null && (r.phase === 'playing' || (r.full && r.phase !== 'waiting'))) {
      why.className = 'eta';
      why.dataset.ends = String(r.endsAt);
      why.textContent = etaText(left);
    } else
      why.textContent =
        kind === 'warmup' ? L('你一进来就重开真人局', 'restarts as a real match when you join') : kind === 'results' ? L('下一局马上开始', 'next round soon') : kind === 'waiting' ? L('等人中，进来就能开', 'waiting for players') : '';
    btn.setAttribute('aria-label', `${btnText} · ${L(`${name}的房间`, `${name}'s room`)}`);
    btn.onclick = () => {
      if (r.full) return;
      track('room_join', { source: 'list', phase: r.phase });
      this.done({ kind: 'room', code: r.code, from: 'list', create: false, pub: true, warmup: false });
    };
    return d;
  }
}
