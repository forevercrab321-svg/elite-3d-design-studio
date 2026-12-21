import * as THREE from 'three';
import { arenaConfig as A, roundSecondsFor } from '../config/arena';
import { HALLOWEEN as HW, HUNTERS, hunterName, isHalloween } from '../config/halloween';
import { isChristmas, pickerOrder } from '../config/christmas';
import { SLOT_COLORS, VEHICLES, VEHICLE_ORDER, type VehicleLook } from '../config/vehicles';
import { CITIES, cityById } from '../world/cities';
import type { ArenaGame, Standing } from './ArenaGame';
import { EMOTES } from './comedy';
import { L, otherLangLabel, toggleLang } from '../i18n';
import type { ArenaSession } from './ArenaSession';
import { progress } from './progress';
import { ArenaPanels, type PanelHooks } from './ArenaPanels';
import { GE_TOKENS } from './uiTokens';
import { autoName, GENERATED_NAMES_ONLY, reroll, shownName } from './autoName';
import type { HubLike } from '../net/Hub';
import type { WorldObject } from '../world/World';

/**
 * Arena UI (DOM over the canvas): the waiting-room lobby, the in-round overlay and the results card.
 * Mobile-first (landscape phone), one accent over dark glass:
 *  - round: top-left ⏸ menu + growth cluster (Hud.ts) · top-centre timer (+ warm-up pill, one status
 *    chip, one transient event line) · top-right rank chip with a compact top 3 · bottom-right one 😀
 *    button (left of DASH) that opens the emote fan. The centre stays clear except transient text.
 *  - lobby: one panel — room code + invite, city / vehicle chips (tap to change), the players, Start/Ready.
 *  - results: big rank, three stat tiles, Play again; Share and Home secondary.
 * Player names are other people's input: always set with textContent.
 */
const CSS = `
#arena { ${GE_TOKENS} --ge-glass: rgba(14,16,20,.55); --ge-glass-line: rgba(255,255,255,.12); }
/* The side padding only carries the safe-area insets for JS (absolute children use the padding box). */
#arena { position: fixed; inset: 0; box-sizing: border-box; padding: 0 var(--ge-sr) var(--ge-sb) var(--ge-sl); pointer-events: none; font-family: 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif; color: var(--ge-ink); -webkit-font-smoothing: antialiased; z-index: 5; }
#arena .hex { font-variant-numeric: tabular-nums; }
#arena [hidden] { display: none !important; }
#hud .hint { display: none; } /* story onboarding prompt: not used in the arena */
#arena button { font: inherit; cursor: pointer; pointer-events: auto; -webkit-tap-highlight-color: transparent; }
#arena button:focus-visible, #arena summary:focus-visible, #arena input:focus-visible { outline: 2px solid var(--ge-accent); outline-offset: 2px; }
#arena .glass { background: var(--ge-glass); border: 1px solid var(--ge-glass-line); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
/* ── Shared controls ── */
#arena .chip { display: inline-flex; align-items: center; gap: 6px; font-size: var(--ge-fs-sm); font-weight: 700; padding: 6px 12px; border-radius: 999px; background: rgba(255,255,255,.08); letter-spacing: .04em; white-space: nowrap; }
#arena .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: var(--ge-tap); box-sizing: border-box; border: 1px solid transparent; border-radius: var(--ge-r2); padding: 10px 16px; font-weight: 800; letter-spacing: .04em; background: rgba(255,255,255,.1); color: var(--ge-ink); white-space: nowrap; transition: transform .08s ease-out, background-color .15s; }
#arena .btn:hover:not(:disabled) { background: rgba(255,255,255,.16); }
#arena .btn.primary { background: var(--ge-accent); color: var(--ge-accent-ink); }
#arena .btn.primary:hover:not(:disabled) { background: #ffc46e; }
#arena .btn.outline { background: rgba(255,179,71,.12); color: var(--ge-accent); border-color: var(--ge-accent); }
#arena .btn.icon { min-width: var(--ge-tap); padding-inline: 12px; }
#arena .btn:disabled { opacity: .45; cursor: default; }
#arena .btn:active:not(:disabled) { transform: translateY(1px) scale(.98); }
#arena .btn.cta { min-height: 52px; padding: 6px 26px; font-size: 18px; letter-spacing: .06em; flex-direction: column; gap: 0; line-height: 1.15; box-shadow: 0 5px 0 #c9731c, 0 10px 24px rgba(255,160,60,.28); }
#arena .btn.cta:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 2px 0 #c9731c, 0 6px 16px rgba(255,160,60,.25); }
#arena .btn.cta small, #arena .btn.is-ready small { display: block; font-size: var(--ge-fs-xs); font-weight: 700; letter-spacing: .02em; opacity: .8; }
#arena .btn.is-ready { background: #5fe08a; color: #0b2a12; font-weight: 900; flex-direction: column; gap: 0; line-height: 1.15; }
#arena label.tog { display: inline-flex; align-items: center; gap: 8px; min-height: var(--ge-tap); padding: 0 12px; border-radius: 999px; font-size: var(--ge-fs-sm); font-weight: 700; color: var(--ge-ink); pointer-events: auto; cursor: pointer; white-space: nowrap; box-sizing: border-box; }
#arena label.tog input { width: 18px; height: 18px; accent-color: var(--ge-accent); margin: 0; }
#arena .coins { color: #ffd35a; font-weight: 800; }
@keyframes ge-pop { 0% { opacity: 0; transform: scale(.6); } 70% { opacity: 1; transform: scale(1.08); } 100% { opacity: 1; transform: scale(1); } }
@keyframes ge-rise { 0% { opacity: 0; transform: translateY(10px); } 100% { opacity: 1; transform: none; } }
@keyframes ge-open { 0% { transform: scale(1); } 40% { transform: scale(1.12); } 100% { transform: scale(1); } }

/* ── Lobby (waiting room): top bar · one panel · action bar ── */
#arena .lobby { position: absolute; inset: 0; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: var(--ge-s3); pointer-events: auto;
  padding: calc(var(--ge-s4) + var(--ge-st)) calc(max(16px, 3vw) + var(--ge-sr)) calc(var(--ge-s4) + var(--ge-sb)) calc(max(16px, 3vw) + var(--ge-sl));
  background: linear-gradient(180deg, rgba(12,13,15,.7), rgba(12,13,15,.32) 30%, rgba(12,13,15,.32) 70%, rgba(12,13,15,.8)); }
#arena .top { display: flex; align-items: center; justify-content: space-between; gap: var(--ge-s3); min-width: 0; }
#arena .lead { display: flex; align-items: center; gap: var(--ge-s3); min-width: 0; }
#arena .brand { font-size: var(--ge-fs-xs); font-weight: 800; letter-spacing: .3em; color: var(--ge-accent); white-space: nowrap; }
#arena .title { font-size: clamp(22px, 2.6vw, 32px); font-weight: 900; letter-spacing: .06em; line-height: 1.05; white-space: nowrap; }
#arena .tools { display: flex; gap: var(--ge-s2); align-items: center; flex-shrink: 0; }
#arena .btn.back { padding-inline: 14px; border-radius: 999px; }
#arena .hubcount { gap: 7px; color: var(--ge-ink); background: rgba(16,18,20,.62); box-shadow: 0 0 0 1px rgba(123,224,138,.32) inset; font-variant-numeric: tabular-nums; }
#arena .hubcount i { width: 8px; height: 8px; border-radius: 50%; background: var(--ge-ok); flex-shrink: 0; }
#arena .roomcard { justify-self: center; align-self: start; width: min(760px, 100%); max-height: 100%; min-height: 0; box-sizing: border-box; display: grid; grid-template-rows: auto auto minmax(0, 1fr); gap: var(--ge-s3); padding: 14px; border-radius: var(--ge-r3); background: rgba(14,16,20,.66); }
#arena .rc-head { display: flex; align-items: center; justify-content: space-between; gap: var(--ge-s3); min-width: 0; }
#arena .rc-id { min-width: 0; display: grid; gap: 2px; }
#arena .rc-id .code-row { display: flex; align-items: baseline; gap: var(--ge-s2); font-size: var(--ge-fs-sm); font-weight: 700; color: var(--ge-muted); white-space: nowrap; }
#arena .rc-id .code { font-size: 22px; font-weight: 900; letter-spacing: .16em; color: var(--ge-ink); font-variant-numeric: tabular-nums; }
#arena .rc-id .sub { font-size: var(--ge-fs-xs); font-weight: 700; color: var(--ge-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#arena .net { font-weight: 800; } #arena .net.ok { color: var(--ge-ok); } #arena .net.bad { color: var(--ge-bad); } #arena .net.wait { color: var(--ge-warn); }
#arena .picks { display: flex; flex-wrap: wrap; gap: var(--ge-s2); align-items: center; min-width: 0; }
#arena .pick { display: inline-flex; align-items: center; gap: 8px; min-height: var(--ge-tap); max-width: 100%; box-sizing: border-box; padding: 0 14px; border-radius: 999px; border: 1px solid var(--ge-glass-line); background: rgba(255,255,255,.06); color: var(--ge-ink); font-weight: 800; font-size: var(--ge-fs-md); white-space: nowrap; }
#arena .pick > span { overflow: hidden; text-overflow: ellipsis; }
#arena .pick small { font-size: var(--ge-fs-xs); font-weight: 700; color: var(--ge-dim); }
#arena .pick .chg { font-size: var(--ge-fs-sm); font-weight: 800; color: var(--ge-accent); flex-shrink: 0; }
#arena .pick i { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }
#arena .pick:disabled { cursor: default; opacity: 1; }
#arena .pick:not(:disabled):hover { background: rgba(255,255,255,.1); }
#arena .slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ge-s2); min-height: 0; overflow-y: auto; overscroll-behavior: contain; align-content: start; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.2) transparent; }
#arena .slot { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 6px 10px; border-radius: var(--ge-r2); background: var(--ge-card); min-height: var(--ge-tap); box-sizing: border-box; }
#arena .slot > i { width: 10px; height: 10px; border-radius: 50%; }
#arena .slot .n { font-weight: 800; font-size: var(--ge-fs-md); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#arena .slot .n em { font-style: normal; font-size: 10px; font-weight: 800; letter-spacing: .1em; color: var(--ge-accent-ink); background: var(--ge-accent); border-radius: 3px; padding: 1px 5px; margin-left: 6px; }
#arena .slot .v { font-size: var(--ge-fs-xs); color: var(--ge-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#arena .slot .st { font-size: var(--ge-fs-xs); font-weight: 800; padding: 3px 9px; border-radius: 999px; white-space: nowrap; }
#arena .slot .st:empty { display: none; }
#arena .slot .st.host { color: #ffd479; background: rgba(255,196,64,.14); }
#arena .slot .st.ok { color: #0b2a12; background: #5fe08a; }
#arena .slot .st.no { color: #ffd9c2; background: rgba(255,120,60,.22); }
#arena .slot.empty { background: transparent; border: 1px dashed rgba(255,255,255,.14); }
#arena .slot.empty .n { font-weight: 700; color: var(--ge-muted); }
#arena .foot { position: relative; display: flex; align-items: center; justify-content: space-between; gap: var(--ge-s3); min-width: 0; }
#arena .rules { min-width: 0; flex: 1 1 auto; font-size: var(--ge-fs-sm); color: var(--ge-muted); }
#arena .rules summary { display: flex; align-items: center; gap: var(--ge-s2); flex-wrap: wrap; list-style: none; cursor: pointer; pointer-events: auto; min-height: var(--ge-tap); }
#arena .rules summary::-webkit-details-marker { display: none; }
#arena .rules .rk { font-weight: 800; color: var(--ge-ink); padding: 6px 12px; border-radius: 999px; background: rgba(255,255,255,.1); white-space: nowrap; }
#arena .rules .rc { white-space: nowrap; padding: 6px 10px; border-radius: 999px; background: rgba(16,18,20,.55); border: 1px solid var(--ge-line); }
#arena .rules .rc b { color: var(--ge-accent); }
#arena .rules .full { position: absolute; left: 0; bottom: calc(100% + var(--ge-s2)); z-index: 2; width: min(62ch, 100%); box-sizing: border-box; padding: var(--ge-s3) var(--ge-s4); border-radius: var(--ge-r2); background: rgba(20,21,23,.96); border: 1px solid var(--ge-line); box-shadow: 0 16px 40px rgba(0,0,0,.45); color: var(--ge-ink); line-height: 1.7; max-height: 50vh; overflow-y: auto; }
#arena .actions { display: flex; gap: var(--ge-s2); align-items: center; flex-wrap: wrap; justify-content: flex-end; }
#arena .foot .actions { flex: 0 0 auto; flex-wrap: nowrap; }
/* Change-city / change-vehicle sheet (in place: leaving the room to change would drop it). */
#arena .sheet { position: absolute; inset: 0; z-index: 3; display: grid; place-items: center; padding: calc(12px + var(--ge-st)) calc(16px + var(--ge-sr)) calc(12px + var(--ge-sb)) calc(16px + var(--ge-sl)); background: rgba(8,9,10,.62); }
#arena .sheet .card { width: min(680px, 100%); max-height: 100%; min-height: 0; box-sizing: border-box; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: var(--ge-s3); padding: 14px; border-radius: var(--ge-r3); background: rgba(20,21,23,.96); border: 1px solid var(--ge-glass-line); box-shadow: 0 30px 80px rgba(0,0,0,.5); animation: ge-rise .18s ease-out; }
#arena .sheet .hd { display: flex; align-items: center; justify-content: space-between; gap: var(--ge-s3); }
#arena .sheet h3 { margin: 0; font-size: 18px; font-weight: 900; letter-spacing: .06em; }
#arena .sheet .list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ge-s2); min-height: 0; overflow-y: auto; overscroll-behavior: contain; align-content: start; }
#arena .city, #arena .veh { display: grid; gap: 2px; width: 100%; min-height: var(--ge-tap); text-align: left; border: 1px solid var(--ge-line); background: var(--ge-card); color: inherit; border-radius: var(--ge-r2); padding: 8px 12px; box-sizing: border-box; }
#arena .city[aria-pressed="true"], #arena .veh[aria-pressed="true"] { border-color: var(--ge-accent); background: rgba(255,179,71,.14); box-shadow: 0 0 0 1px var(--ge-accent) inset; }
#arena .city:disabled { opacity: .5; cursor: default; }
#arena .city .nm, #arena .veh .nm { font-size: 15px; font-weight: 800; display: flex; align-items: center; gap: 8px; }
#arena .city .nm b { color: var(--ge-accent); font-weight: 900; min-width: 1.2em; }
#arena .veh .nm i { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }
#arena .city .tg, #arena .veh .bl { font-size: var(--ge-fs-xs); color: var(--ge-muted); line-height: 1.4; }

/* ── In round ── */
#arena .menu { position: absolute; left: calc(12px + var(--ge-sl)); top: calc(15px + var(--ge-st)); width: var(--ge-tap); height: var(--ge-tap); border-radius: 50%; color: var(--ge-ink); font-size: 15px; font-weight: 900; letter-spacing: .1em; display: grid; place-items: center; padding: 0; }
#arena .topc { position: absolute; left: 50%; top: calc(12px + var(--ge-st)); transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 6px; width: max-content; max-width: 46vw; }
#arena .timer { padding: 2px 16px 3px; border-radius: 999px; text-shadow: 0 1px 4px rgba(0,0,0,.5); transition: background-color .3s, box-shadow .3s; }
#arena .timer b { display: block; min-width: 4.2ch; text-align: center; font-size: 30px; font-weight: 900; line-height: 1.15; letter-spacing: .02em; font-variant-numeric: tabular-nums; }
#arena .timer.low b { color: #ffb0a0; }
#arena .timer.hunt { background: rgba(90,0,20,.66); border-color: rgba(255,45,85,.6); box-shadow: 0 0 18px rgba(255,45,85,.35); }
#arena .warm button { display: inline-flex; align-items: center; gap: 6px; min-height: var(--ge-tap); padding: 0 16px; border-radius: 999px; background: rgba(40,28,10,.8); border: 1px solid var(--ge-accent); color: var(--ge-ink); font-size: 13px; font-weight: 800; white-space: nowrap; }
#arena .warm button b { color: var(--ge-accent); }
#arena .lm { display: inline-block; padding: 3px 12px; border-radius: 999px; font-size: var(--ge-fs-sm); font-weight: 800; color: var(--ge-ink); white-space: nowrap; font-variant-numeric: tabular-nums; }
#arena .lm.open { background: var(--ge-accent); color: var(--ge-accent-ink); border-color: transparent; animation: ge-open .6s ease-out 3; }
#arena .lm.hunt { background: rgba(90,0,20,.66); border-color: rgba(255,45,85,.5); }
#arena .lm.gift { background: rgba(70,46,0,.66); border-color: rgba(255,210,90,.65); color: #ffe08a; box-shadow: 0 0 14px rgba(255,200,60,.3); }
#arena .ticker { position: absolute; left: 50%; top: calc(64px + var(--ge-st)); transform: translateX(-50%); max-width: 46vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; font-size: 15px; line-height: 1.3; font-weight: 900; letter-spacing: .02em; text-shadow: 0 1px 2px rgba(0,0,0,.9), 0 2px 10px rgba(0,0,0,.6); opacity: 0; }
#arena .ticker.kill { color: #ffc2b8; } #arena .ticker.bonus, #arena .ticker.combo { color: #ffd35a; } #arena .ticker.bad { color: #ffb3c6; } #arena .ticker.up { color: #a8f0b2; }
#arena .board { position: absolute; right: calc(16px + var(--ge-sr)); top: calc(12px + var(--ge-st)); width: 214px; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
#arena .board .rank { display: inline-flex; align-items: baseline; gap: 5px; padding: 3px 16px 4px; border-radius: 999px; font-variant-numeric: tabular-nums; white-space: nowrap; }
#arena .board .rank b { font-size: 26px; font-weight: 900; line-height: 1.1; }
#arena .board .rank span { font-size: 14px; font-weight: 800; color: var(--ge-dim); }
#arena .board .rank.first b { color: var(--ge-accent); }
#arena .board .top3 { width: 100%; box-sizing: border-box; padding: 4px 10px; border-radius: var(--ge-r2); background: rgba(14,16,20,.4); }
#arena .row { display: grid; grid-template-columns: 12px 8px minmax(0, 1fr) 8.2ch; gap: 6px; align-items: center; font-size: 12.5px; line-height: 19px; text-shadow: 0 1px 2px rgba(0,0,0,.6); }
#arena .row .rk { font-weight: 900; color: var(--ge-dim); text-align: right; font-variant-numeric: tabular-nums; }
#arena .row i { width: 8px; height: 8px; border-radius: 50%; }
#arena .row .nm { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#arena .row .ms { font-weight: 800; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
#arena .row .ms small { font-size: .78em; font-weight: 700; color: var(--ge-dim); margin-left: 2px; }
#arena .row.me .nm, #arena .row.me .ms, #arena .row.me .rk { color: var(--ge-accent); }
#arena .row.out { opacity: .45; }
#arena .row.gap { margin-top: 2px; padding-top: 2px; border-top: 1px dashed rgba(255,255,255,.16); }
#arena .map { position: absolute; right: calc(16px + var(--ge-sr)); top: calc(156px + var(--ge-st)); width: 150px; height: 150px; border-radius: var(--ge-r3); }
#arena .pw { position: absolute; left: calc(66px + var(--ge-sl)); top: calc(76px + var(--ge-st)); display: flex; gap: 6px; }
#arena .pw span { padding: 2px 9px; border-radius: 999px; font-size: var(--ge-fs-xs); font-weight: 800; color: #9fd8ff; font-variant-numeric: tabular-nums; white-space: nowrap; }
#arena .center { position: absolute; top: 42%; left: 50%; transform: translate(-50%, -50%); text-align: center; text-shadow: 0 3px 14px rgba(0,0,0,.6); }
#arena .center b { display: block; font-size: 96px; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; }
#arena .center > span { font-size: 15px; font-weight: 800; letter-spacing: .24em; }
#arena .center .msg { display: inline-block; padding: 8px 18px; border-radius: 999px; font-size: var(--ge-fs-md); font-weight: 800; letter-spacing: .03em; white-space: nowrap; text-shadow: none; }
#arena .center .msg.bad { background: rgba(90,0,20,.66); border-color: rgba(255,45,85,.5); }
#arena .revive { position: absolute; top: calc(42% + 72px); left: 50%; transform: translateX(-50%); white-space: nowrap; border-radius: 999px; }
/* Name tags: on screen over the machine; off screen only the 2 nearest rivals, as coloured pills on the side edges. */
#arena .tag { position: absolute; transform: translate(-50%, -100%); font-size: var(--ge-fs-xs); font-weight: 800; letter-spacing: .03em; padding: 2px 8px; border-radius: 999px; background: rgba(14,16,20,.6); white-space: nowrap; font-variant-numeric: tabular-nums; }
#arena .tag.me { background: none; border: 0 !important; }
#arena .tag { transition: opacity .15s; } #arena .tag.under { opacity: 0; }
#arena .tag .say { display: block; font-size: 26px; line-height: 1.1; text-align: center; margin: -34px 0 4px; filter: drop-shadow(0 2px 4px rgba(0,0,0,.5)); }
#arena .tag.edge { display: flex; align-items: center; gap: 4px; max-width: 180px; box-sizing: border-box; transform: translateY(-50%); padding: 3px 11px; font-size: var(--ge-fs-sm); color: #16181a; border: 0 !important; box-shadow: 0 2px 10px rgba(0,0,0,.35); }
#arena .tag.edge .t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#arena .tag.edge .say { display: none; }
#arena .tag.edge.l::before { content: '‹'; flex-shrink: 0; } #arena .tag.edge.r::after { content: '›'; flex-shrink: 0; }
#arena .tag.edge.l { left: calc(10px + var(--ge-sl)) !important; right: auto; }
#arena .tag.edge.r { left: auto !important; right: calc(10px + var(--ge-sr)); }
#arena .tag.hunter { background: rgba(120,0,24,.85); color: #fff; border: 1px solid #ff2d55 !important; font-size: var(--ge-fs-sm); }
#arena .tag.hunter.edge { color: #fff; }
/* Emotes: one 😀 button left of DASH; it opens a fan of the 6 emotes + camera. 📯 comes out on its own in the Halloween hunt (honking wakes Egg Valley). */
#arena .emotes { position: absolute; right: calc(20px + var(--ge-sr)); bottom: calc(20px + var(--ge-sb)); width: 52px; height: 52px; }
#arena .emotes .emo { position: absolute; inset: 0; width: 52px; height: 52px; padding: 0; border-radius: 50%; font-size: 25px; line-height: 1; display: grid; place-items: center; transition: transform .1s ease-out, background-color .15s; }
#arena .emotes .emo[aria-expanded="true"] { background: rgba(255,179,71,.24); border-color: var(--ge-accent); }
#arena .emotes .emo:active { transform: scale(.92); }
#arena .emotes .fan { position: absolute; right: -8px; bottom: calc(100% + 10px); display: grid; grid-template-columns: repeat(4, 44px); gap: 6px; padding: 8px; border-radius: var(--ge-r3); background: rgba(14,16,20,.78); }
#arena .emotes .fan button { width: 44px; height: 44px; padding: 0; border: 0; border-radius: var(--ge-r2); background: rgba(255,255,255,.08); font-size: 22px; line-height: 1; animation: ge-pop .24s cubic-bezier(.3,1.5,.5,1) both; animation-delay: calc(var(--i) * 18ms); }
#arena .emotes .fan button:hover { background: rgba(255,255,255,.16); }
#arena .emotes .horn { position: absolute; right: 0; bottom: calc(100% + 10px); width: 52px; height: 52px; padding: 0; border-radius: 50%; border: 1px solid #ff2d55; background: rgba(90,0,20,.72); font-size: 24px; line-height: 1; animation: ge-pop .3s cubic-bezier(.3,1.5,.5,1) both; }
@media (pointer: coarse) { #arena .emotes { right: calc(132px + var(--ge-sr)); bottom: calc(42px + var(--ge-sb)); } }
body:has(.ge-dash) #arena .emotes { right: calc(132px + var(--ge-sr)); bottom: calc(42px + var(--ge-sb)); }
@media (prefers-reduced-motion: reduce) { #arena .emotes .fan button, #arena .emotes .horn, #arena .lm.open, #arena .res .card > * { animation: none !important; } }
#arena .notice { position: absolute; bottom: 12%; left: 50%; transform: translateX(-50%); z-index: 4; padding: 9px 16px; border-radius: 999px; background: rgba(40,16,30,.92); border: 1px solid #ff7eb6; font-size: var(--ge-fs-md); font-weight: 800; letter-spacing: .03em; white-space: nowrap; animation: ge-notice 4.2s forwards; }
@keyframes ge-notice { 0% { opacity: 0; transform: translate(-50%, 8px); } 6% { opacity: 1; transform: translate(-50%, 0); } 85% { opacity: 1; } 100% { opacity: 0; } }

/* ── Results: big rank · three tiles · Play again ── */
#arena .res { position: absolute; inset: 0; display: grid; place-items: center; padding: calc(16px + var(--ge-st)) calc(16px + var(--ge-sr)) calc(16px + var(--ge-sb)) calc(16px + var(--ge-sl)); background: rgba(10,11,13,.5); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); pointer-events: auto; }
#arena .res .card { display: grid; justify-items: center; gap: 18px; width: min(760px, 100%); max-height: 100%; overflow-y: auto; }
#arena .res .hero { display: flex; align-items: center; justify-content: center; gap: 36px; flex-wrap: wrap; animation: ge-rise .3s ease-out both; }
#arena .res .rankbig { display: grid; justify-items: center; min-width: 150px; }
#arena .res .rankbig b { font-size: 112px; font-weight: 900; line-height: .92; color: var(--ge-accent); font-variant-numeric: tabular-nums; text-shadow: 0 6px 30px rgba(255,160,60,.35); animation: ge-pop .45s cubic-bezier(.3,1.5,.5,1) both; }
#arena .res .rankbig span { margin-top: 6px; font-size: 18px; font-weight: 800; letter-spacing: .24em; color: var(--ge-muted); white-space: nowrap; }
#arena .res .tiles { display: grid; grid-template-columns: repeat(3, 130px); gap: 10px; }
#arena .res .tile { display: grid; gap: 4px; justify-items: center; padding: 14px 8px; border-radius: var(--ge-r3); animation: ge-rise .3s ease-out both; animation-delay: calc(120ms + var(--i) * 70ms); }
#arena .res .tile b { font-size: 26px; font-weight: 900; line-height: 1.1; white-space: nowrap; font-variant-numeric: tabular-nums; }
#arena .res .tile b.coins { color: #ffd35a; }
#arena .res .tile span { font-size: var(--ge-fs-sm); font-weight: 700; color: var(--ge-muted); white-space: nowrap; }
#arena .res .line { font-size: var(--ge-fs-sm); font-weight: 700; color: var(--ge-muted); text-align: center; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#arena .res .line b { color: var(--ge-ink); }
#arena .res .acts { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; animation: ge-rise .3s ease-out .3s both; }
#arena .res .acts .btn { min-height: 54px; min-width: 128px; font-size: 17px; border-radius: var(--ge-r3); }
#arena .res .acts .btn.primary { min-width: 240px; font-size: 19px; box-shadow: 0 5px 0 #c9731c, 0 10px 24px rgba(255,160,60,.28); }
#arena .res .acts .btn.primary:active { transform: translateY(3px); box-shadow: 0 2px 0 #c9731c; }
#arena .res .acts .chip { min-height: 54px; box-sizing: border-box; padding: 0 20px; }

/* ?clip=1 — clean frame for marketing captures: mass HUD, banners and name tags only. */
body.ge-clip #arena .board, body.ge-clip #arena .map, body.ge-clip #arena .emotes, body.ge-clip #arena .menu, body.ge-clip #arena .ticker, body.ge-clip #arena .lm, body.ge-clip #arena .warm, body.ge-clip #hud .legend, body.ge-clip .ge-full, body.ge-clip .ge-dash { display: none !important; }
body.ge-clip #arena .topc { top: auto; bottom: 28px; }
#arena:has(.res:not([hidden])) .overlay :is(.emotes, .menu, .warm, .tags, .pw) { display: none; }
body:has(#arena .lobby:not([hidden])) :is(.ge-dash, .ge-stick, .ge-hint), body:has(#arena .res:not([hidden])) :is(.ge-dash, .ge-stick, .ge-hint), body:has(#arena .lobby:not([hidden])) #hud, body:has(#arena .res:not([hidden])) #hud { display: none; }
/* The first touch already asks for fullscreen; in the lobby the corner belongs to the tools. */
body:has(#arena .lobby:not([hidden])) .ge-full { display: none; }
@media (max-width: 1100px) { #arena .tools .lbl { display: none; } }
/* Narrow windows (half-screen desktop, portrait): one column, the action bar stays pinned. */
@media (max-width: 760px) {
  #arena .lobby { padding-inline: calc(12px + var(--ge-sl)) calc(12px + var(--ge-sr)); }
  #arena .rc-head { flex-wrap: wrap; }
  #arena .foot { flex-direction: column; align-items: stretch; gap: var(--ge-s2); }
  #arena .rules .rc { display: none; }
  #arena .rules .full { width: 100%; }
  #arena .foot .actions { justify-content: space-between; }
  #arena .foot .actions .cta { flex: 1 1 auto; }
  #arena .res .tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; }
}
@media (max-width: 560px) { #arena .slots, #arena .sheet .list { grid-template-columns: minmax(0, 1fr); } }
/* Phones (landscape) and short windows: everything hugs the corners, thumbs own the bottom corners. */
@media (pointer: coarse), (max-height: 520px) {
  #arena .map { display: none; }
  #arena .menu { left: calc(8px + var(--ge-sl)); top: calc(7px + var(--ge-st)); }
  #arena .topc { top: calc(6px + var(--ge-st)); gap: 4px; }
  #arena .timer { padding: 1px 14px 2px; } #arena .timer b { font-size: 22px; }
  #arena .warm button { font-size: 12px; padding: 0 14px; }
  #arena .lm { font-size: var(--ge-fs-xs); padding: 2px 10px; }
  #arena .ticker { font-size: 13px; }
  #arena .board { top: calc(6px + var(--ge-st)); right: calc(8px + var(--ge-sr)); width: 176px; gap: 4px; }
  #arena .board .rank { padding: 2px 14px 3px; } #arena .board .rank b { font-size: 21px; } #arena .board .rank span { font-size: 12px; }
  #arena .board .top3 { padding: 3px 8px; }
  #arena .row { font-size: 11px; line-height: 16px; gap: 5px; grid-template-columns: 10px 7px minmax(0, 1fr) 8.2ch; } #arena .row i { width: 7px; height: 7px; }
  #arena .pw { left: calc(60px + var(--ge-sl)); top: calc(56px + var(--ge-st)); }
  #arena .center b { font-size: 56px; } #arena .center > span { font-size: 12px; } #arena .center .msg { font-size: var(--ge-fs-sm); padding: 6px 14px; }
  #arena .revive { top: calc(42% + 48px); }
  #arena .tag { font-size: 10px; } #arena .tag.edge { font-size: var(--ge-fs-xs); padding: 2px 9px; max-width: 120px; }
  #arena .notice { bottom: auto; top: 30%; font-size: var(--ge-fs-sm); padding: 7px 14px; }
  #arena .res .card { gap: 12px; } #arena .res .hero { gap: 24px; }
  #arena .res .rankbig { min-width: 120px; } #arena .res .rankbig b { font-size: 84px; } #arena .res .rankbig span { font-size: 14px; }
  #arena .res .tiles { grid-template-columns: repeat(3, 116px); gap: 8px; } #arena .res .tile { padding: 10px 6px; } #arena .res .tile b { font-size: 22px; }
  #arena .res .acts .btn { min-height: 48px; min-width: 112px; font-size: 15px; } #arena .res .acts .btn.primary { min-width: 200px; font-size: 17px; } #arena .res .acts .chip { min-height: 48px; }
}
/* Landscape phones / short windows: compact lobby (top bar, one panel, pinned action bar). */
@media (pointer: coarse) and (orientation: landscape) and (min-width: 561px), (max-height: 520px) and (min-width: 561px) {
  #arena .lobby { gap: var(--ge-s2); padding: calc(6px + var(--ge-st)) calc(10px + var(--ge-sr)) calc(6px + var(--ge-sb)) calc(10px + var(--ge-sl)); }
  #arena .title { font-size: 19px; } #arena .brand { font-size: 9.5px; letter-spacing: .2em; }
  #arena .tools .lbl { display: none; } #arena .tools .chip { padding: 4px 10px; }
  #arena .btn { padding: 8px 12px; }
  #arena .roomcard { gap: var(--ge-s2); padding: 8px 10px; border-radius: var(--ge-r2); }
  #arena .rc-id .code { font-size: 18px; }
  #arena .pick { font-size: 13px; padding: 0 12px; }
  #arena .slots { gap: 6px; } #arena .slot { padding: 4px 10px; } #arena .slot .n { font-size: 13px; }
  #arena .foot { flex-direction: row; align-items: center; gap: var(--ge-s2); }
  #arena .rules .rc { display: none; } #arena .rules .full { font-size: 12px; max-height: 60vh; }
  #arena .foot .actions { flex: 0 1 auto; justify-content: flex-end; }
  #arena .btn.cta { min-height: 48px; font-size: 16px; padding: 4px 18px; }
  #arena .sheet .card { padding: 10px 12px; gap: var(--ge-s2); } #arena .sheet .list { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
}
@media (max-height: 520px) and (max-width: 700px) { #arena .btn.cta small { display: none; } #arena .foot label.tog { padding: 0 6px; } }
`;

/** Emote fan order: the six emotes (1–6, same as the keys) then the camera toggle. */
const FAN = [1, 2, 3, 4, 5, 6] as const;
const hexColor = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const slotColor = (slot: number) => hexColor(SLOT_COLORS[slot % SLOT_COLORS.length]);
const ORD_ZH = ['冠军', '第二名', '第三名', '第四名', '第五名', '第六名'];
const ORD_EN = ['Champion', '2nd place', '3rd place', '4th place', '5th place', '6th place'];
/** Ticker priority: a more important line is never replaced by a lesser one while fresh. */
const TONE_RANK: Record<string, number> = { info: 0, up: 1, combo: 1, bonus: 2, bad: 2, kill: 2 };

export class ArenaUi {
  readonly el = document.createElement('div');
  private readonly lobby: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly results: HTMLElement;
  private readonly tags = new Map<string, HTMLElement>();
  private lastFeedAt = 0;
  private mapAt = 0;
  /** Epoch whose "friend joined, new round" notice was already shown. */
  private joinedNoticeEp = -1;
  /** Lobby picker sheet that is open ('city' / 'veh'), kept across presence re-renders. */
  private sheet: 'city' | 'veh' | null = null;
  // In-round transient state (reset each round).
  private tickerRank = -1;
  private tickerAt = 0;
  private tickerAnim: Animation | null = null;
  /** performance.now() until which a HUD banner owns the event text, and the line waiting for it. */
  private bannerUntil = 0;
  /** Rects of the banner / event line while they show (measured when they appear): name tags fade under them. */
  private bannerRect: DOMRect | null = null;
  private tickRect: DOMRect | null = null;
  private tickUntil = 0;
  private pending: { text: string; tone: string; at: number } | null = null;
  private lastCombo = 0;
  private cuBracket = 0;
  private cuAt = -1e9;
  private boardKey = '';
  private boardRows = 0;
  private lmKey = '';
  private lmLeft = -1;
  private lmChangedAt = -1e9;
  private lmNear = false;
  private lmNearAt = -1e9;
  private lmParts: WorldObject[] | null = null;
  private lmFor: ArenaGame | null = null;
  private pwKey = '';
  private centerKey = '';
  private peak = 0;
  private fanTimer = 0;
  onStory: (() => void) | null = null;
  onEmote: ((id: number) => void) | null = null;
  onShare: (() => void) | null = null;
  /** Toggle follow / first-person camera (🎥 in the emote fan; V on a keyboard). */
  onCamera: (() => void) | null = null;
  /** ⏸ in a round: the pause / leave card (the same one the Android back button opens). Null hides ⏸. */
  onMenu: (() => void) | null = null;
  /** Runs before a Start click starts the round (portal ad break tied to the click); never rejects. */
  onBeforeStart: (() => Promise<void>) | null = null;
  /** Rewarded ads (platform SDK): null / false hides the ad buttons. */
  adsAvailable = false;
  onRevive: (() => void) | null = null;
  onDoubleCoins: ((coins: number) => Promise<boolean>) | null = null;
  /** Share URL for this room (portal SDKs build their own invite links). */
  inviteUrl: () => Promise<string> = async () => location.href;
  /** Shop and settings modals (hooks set by the arena entry). */
  panels!: ArenaPanels;
  /** Site directory (live count); null without a backend. */
  hub: HubLike | null = null;
  /** Leave for the home screen (null where there is none: claude.ai rooms, local tabs, tests). */
  onHub: (() => void) | null = null;

  constructor(
    private readonly session: ArenaSession,
    private readonly modeLabel: string,
  ) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.el.id = 'arena';
    this.el.innerHTML = `<div class="lobby"></div><div class="overlay" hidden></div><div class="res" hidden></div>`;
    document.body.appendChild(this.el);
    if (new URLSearchParams(location.search).get('clip') === '1') document.body.classList.add('ge-clip');
    this.lobby = this.el.querySelector('.lobby') as HTMLElement;
    this.overlay = this.el.querySelector('.overlay') as HTMLElement;
    this.results = this.el.querySelector('.res') as HTMLElement;
    // A tap anywhere outside the emote fan closes it.
    document.addEventListener('pointerdown', (e) => {
      const fan = this.overlay.querySelector('.emotes');
      if (fan && !fan.contains(e.target as Node)) this.setFan(false);
    }, true);
    addEventListener('resize', () => (this.lay.dirty = true));
    this.renderLobby();
  }

  installPanels(hooks: PanelHooks): void {
    // The nickname moved from the lobby into settings (auto-generated names; editing is optional).
    const s = this.session;
    this.panels = new ArenaPanels(this.el, {
      ...hooks,
      nickname: hooks.nickname ?? {
        get: () => s.name,
        set: (n) => {
          s.setNickname(n);
          try {
            localStorage.setItem('grow-arena-name', s.name);
          } catch {
            /* private mode */
          }
          this.renderLobby();
          return s.name;
        },
        // Native apps: the name is always generated (read-only, 🎲 for another one).
        locked: GENERATED_NAMES_ONLY,
        reroll: () => {
          s.setNickname(autoName(reroll()));
          try {
            localStorage.removeItem('grow-arena-name');
          } catch {
            /* private mode */
          }
          this.renderLobby();
          return s.name;
        },
      },
    });
  }

  // ── Lobby (waiting room) ──────────────────────────────────────────────────
  renderLobby(): void {
    const s = this.session;
    const inLobby = s.match.ph === 'lobby';
    this.lobby.hidden = !inLobby;
    this.overlay.hidden = inLobby;
    if (!inLobby) {
      this.sheet = null;
      return;
    }
    const host = s.isHost();
    const players = s.lobbyPlayers();
    const me = players.find((p) => p.isMe);
    const specs = s.spectators().length;
    const prog = progress();
    const peersN = s.net.peers().length;
    const online = s.net.kind === 'online';
    const halloween = isHalloween(s.city);
    // Online rooms: say whether the realtime link is up, so "only me online" is never a mystery.
    const link = s.net as { status?: string; statusDetail?: string };
    const linkLine =
      link.status === 'connected'
        ? `<span class="net ok">● ${L('联机已连接', 'Online')}</span>`
        : link.status === 'error'
          ? `<span class="net bad">● ${L('联机服务连接失败，正在重试 · 现在只能和 AI 玩', 'Online service unreachable, retrying · AI only for now')}</span>`
          : `<span class="net wait">● ${L('正在连接联机服务…', 'Connecting…')}</span>`;
    const seatsLine = halloween ? L(`最多 ${HW.maxPlayers} 人 · 万圣节大逃杀`, `Up to ${HW.maxPlayers} players · Halloween hunt`) : L('最多 4 人 · 吞下整座城市', 'Up to 4 players · eat the city');
    const sub = online
      ? `${linkLine} · <b>${peersN}</b> ${L('人在房间', 'in room')}${specs ? ` · ${specs} ${L('人观战', 'watching')}` : ''}`
      : s.net.kind === 'room'
        ? L('点页面右上角 Share 邀请好友（可互动权限）', 'Invite: Share (top right) → “can interact”')
        : s.net.kind === 'local'
          ? L('本地多开：同一浏览器再开一个标签页即可加入', 'Local test: open another tab to join')
          : `${this.modeLabel} · ${seatsLine}`;
    const city = cityById(s.city) ?? CITIES[0];
    const veh = VEHICLES[s.vehicle];
    const waiting = players.filter((p) => !p.isMe && p.id !== s.hostId() && !p.ready).length;
    const startLabel = s.warmupReady() ? `${L('先和 AI 热身', 'Warm up vs AI')}<small>${L('好友来了自动重开', 'restarts when a friend joins')}</small>` : L('开始比赛', 'Start');
    const cityLabel = isHalloween(city.id) ? `🎃 ${L(city.nameZh, city.name)}` : isChristmas(city.id) ? `🎄 ${L(city.nameZh, city.name)}` : `${city.level ? `${city.level} · ` : '★ '}${L(city.nameZh, city.name)}`;
    // Re-renders (presence updates) must not close the rules or jump the scroll position.
    const rulesOpen = (this.lobby.querySelector('details.rules') as HTMLDetailsElement | null)?.open ?? false;
    const scrolls = [...this.lobby.querySelectorAll<HTMLElement>('.slots, .sheet .list')].map((e) => e.scrollTop);
    const hadFocus = this.lobby.contains(document.activeElement);
    this.lobby.innerHTML = `
      <div class="top">
        <div class="lead">${this.onHub ? `<button class="btn back glass" data-a="hub" aria-label="${L('返回主页', 'Back to home')}">← ${L('主页', 'Home')}</button>` : ''}<div class="bt"><div class="brand">GROW EVERYTHING</div><div class="title">${online || s.net.kind === 'room' ? L('房间', 'Room') : L('竞技场', 'Arena')}</div></div></div>
        <div class="tools"><span class="chip hubcount" hidden><i></i><span></span></span><span class="chip coins" title="${L('金币', 'Coins')}">◎ ${prog.coins.toLocaleString('en-US')}</span><button class="btn icon" data-a="shop" aria-label="${L('商店', 'Shop')}">🛒<span class="lbl">${L('商店', 'Shop')}</span></button><button class="btn icon" data-a="lang" aria-label="${L('Switch to English', '切换到中文')}">${otherLangLabel()}</button><button class="btn icon" data-a="settings" aria-label="${L('设置', 'Settings')}">⚙</button>${this.onHub ? '' : `<button class="btn icon" data-a="story" aria-label="${L('剧情模式', 'Story')}">📖</button>`}</div>
      </div>
      <div class="roomcard glass">
        <div class="rc-head">
          <div class="rc-id">${online ? `<div class="code-row">${L('房间号', 'Room')} <b class="code"></b></div>` : ''}<div class="sub" title="${(link.statusDetail ?? '').replace(/[<>&"]/g, '')}">${sub}</div></div>
          ${s.net.kind === 'room' || s.net.kind === 'local' ? '' : `<button class="btn outline" data-a="copy">📣 ${online ? L('邀请好友', 'Invite friends') : L('分享给好友', 'Share')}</button>`}
        </div>
        <div class="picks">
          <button class="pick" data-a="pick-city" ${host ? '' : 'disabled'} aria-label="${L('关卡', 'Level')}"><span>${cityLabel}</span>${host ? `<span class="chg">${L('更换', 'Change')} ›</span>` : `<small>${L('房主选择', 'host picks')}</small>`}</button>
          <button class="pick" data-a="pick-veh" aria-label="${L('车辆', 'Vehicle')}"><i style="background:${hexColor(veh.shell)}"></i><span>${L(veh.nameZh, veh.name)}</span><span class="chg">${L('更换', 'Change')} ›</span></button>
          ${this.pubControl()}
        </div>
        <div class="slots"></div>
      </div>
      <div class="foot">
        <details class="rules"><summary><span class="rk">📖 ${L('规则', 'Rules')}</span><span class="rc">🦷 ${L('大 <b>25%</b> 就能吞掉对手', '<b>25%</b> bigger eats')}</span><span class="rc">♥ ${L('每人 <b>3</b> 条命', '<b>3</b> lives')}</span><span class="rc">⏱ <b>${roundSecondsFor(s.city) / 60}</b> ${L('分钟一局', 'min')}</span>${halloween ? `<span class="rc">👻 ${L('下半场被抓 = <b>0 分</b>', 'Caught in the 2nd half = <b>0</b>')}</span>` : ''}${isChristmas(s.city) ? `<span class="rc">🎅 ${L('圣诞老人空投礼物', 'Santa drops gifts')}</span>` : ''}</summary><div class="full">${L(
          `${halloween ? `万圣节小镇：一局 ${roundSecondsFor(s.city) / 60} 分钟，最多 ${HW.maxPlayers} 人。上半场（${HW.huntAt / 60} 分钟）照常吃东西长大，结束时你的质量就是你的分数。下半场所有车变回小车，${HUNTERS.map((h) => hunterName(h)[0]).join('、')} 三个最恐怖的 BOSS 从中央广场爬出来追人：被抓到分数清零并出局。BOSS 吃不掉也打不过。下半场地图某个角落藏着隐身的蛋之谷，每局位置不同：找到她、在她身边按喇叭 📯 叫醒她，拿到煎蛋背包——隐身 10 秒（BOSS 看不见你）并且分数 +1/3。地图上其他所有万圣节东西（南瓜、墓碑、骷髅、吸血鬼、狼人、女巫……）上半场都能被你的车吃掉。最后按分数排名——上半场落后的人，只要活到最后，就可能反超。<br>` : ''}规则：比对手大 25% 就能把它整个吞掉（得到它 60% 的质量）。每人 3 条命，被吞后留 45% 质量重生。${A.roundSeconds / 60} 分钟结束，或只剩一人，或地标被拆完。金色箱子、连击、第一滴血、吞掉第一名（悬赏）、拆掉地标最后一块都有奖励；落后的人吃东西有追赶加成；道具箱：⚡加速、🧲强磁、🛡护盾（不会被吃）；冲刺撞上吃不动的东西会被眩晕并掉质量。`,
          `${halloween ? `Halloween Town: a ${roundSecondsFor(s.city) / 60}-minute round for up to ${HW.maxPlayers} players. First half (${HW.huntAt / 60} min): eat and grow as usual — your mass at half time is your score. Second half: every machine shrinks back to small and the three bosses — ${HUNTERS.map((h) => hunterName(h)[1]).join(', ')} — crawl out of the central plaza to hunt you. Caught = score 0 and you're out. Bosses can't be eaten or beaten. Somewhere in the second half an invisible girl, Egg Valley, hides in a different corner every round: find her and HONK 📯 next to her to get her fried-egg backpack — 10 s of invisibility (the bosses can't see you) and +1/3 score. Everything else on the map (pumpkins, tombstones, skeletons, vampires, werewolves, witches…) is food for your machine in the first half. Final ranking is by score, so whoever is behind can still win by surviving.<br>` : ''}Rules: be 25% bigger than a rival to swallow it whole (you get 60% of its mass). 3 lives each; when eaten you respawn with 45% of your mass. The round ends after ${A.roundSeconds / 60} minutes, when one machine is left, or when the landmark is torn down. Golden crates, combos, first blood, the leader's bounty and the last landmark piece all pay extra; machines behind the leader get a catch-up bonus. Power-ups: ⚡ speed, 🧲 magnet, 🛡 shield (can't be eaten). Dashing into something you can't eat stuns you and costs mass.`,
        )}</div></details>
        <div class="actions">
          ${s.net.kind === 'solo' && me ? '' : `<button class="btn${me || host ? '' : ' primary cta'}" data-a="join">${me ? L('观战', 'Spectate') : L('加入比赛', 'Join')}</button>`}
          ${me && !host ? `<button class="btn ${s.ready ? 'is-ready' : 'primary cta'}" data-a="ready" aria-pressed="${s.ready}">${s.ready ? `✓ ${L('已准备', 'Ready')}<small>${L('点击取消', 'tap to undo')}</small>` : `${L('点我准备', 'Tap when ready')}<small>${L('房主等你准备好才能开始', 'the host starts once you are ready')}</small>`}</button>` : ''}
          ${host ? `<label class="tog"><input type="checkbox" id="arena-bots" ${s.bots ? 'checked' : ''}> ${L('AI 补位', 'Fill with AI')}</label><button class="btn primary cta" data-a="start" ${s.canStart() ? '' : 'disabled'}>${s.canStart() ? startLabel : `${L('等待准备', 'Waiting')}<small>${L(`${waiting} 人还没准备`, `${waiting} not ready yet`)}</small>`}</button>` : `<span class="chip wait-host">${s.ready ? L('✓ 已准备 · 等待房主开始', '✓ Ready · waiting for the host') : L('准备好后房主才能开始', 'Get ready so the host can start')}</span>`}
        </div>
      </div>
      ${this.sheet ? this.sheetHtml() : ''}`;
    // Players.
    const slots = this.lobby.querySelector('.slots') as HTMLElement;
    for (let i = 0; i < s.seats(); i++) {
      const p = players[i];
      const d = document.createElement('div');
      d.className = `slot${p ? '' : ' empty'}`;
      d.innerHTML = `<i style="background:${slotColor(i)}"></i><div style="min-width:0"><div class="n"></div><div class="v"></div></div><div class="st"></div>`;
      const n = d.querySelector('.n') as HTMLElement;
      if (p) {
        n.textContent = shownName(p.name, p.id);
        if (p.isMe) n.insertAdjacentHTML('beforeend', `<em>${L('你', 'you')}</em>`);
        (d.querySelector('.v') as HTMLElement).textContent = `${L(VEHICLES[p.vehicle].nameZh, VEHICLES[p.vehicle].name)}${p.guest ? L(' · 访客', ' · guest') : ''}`;
        const st = d.querySelector('.st') as HTMLElement;
        const isHostSlot = p.id === s.hostId();
        // Solo: no host / ready badges (there is nobody to wait for).
        if (s.net.kind !== 'solo') {
          st.textContent = isHostSlot ? `👑 ${L('房主', 'Host')}` : p.ready ? `✓ ${L('已准备', 'Ready')}` : L('未准备', 'Not ready');
          st.classList.add(isHostSlot ? 'host' : p.ready ? 'ok' : 'no');
        }
      } else {
        n.textContent = s.bots ? L('AI 对手', 'AI rival') : L('等待玩家…', 'Waiting for a player…');
        (d.querySelector('.v') as HTMLElement).textContent = s.bots ? L('开局时自动补位', 'Joins when the round starts') : L('空位', 'Open slot');
      }
      slots.appendChild(d);
    }
    if (this.sheet) this.fillSheet();
    const code = this.lobby.querySelector('.rc-id .code');
    if (code) code.textContent = new URL(location.href).searchParams.get('room') ?? '';
    this.lobby.querySelectorAll('[data-a]').forEach((el) => {
      (el as HTMLButtonElement).onclick = () => {
        const a = (el as HTMLElement).dataset.a;
        if (a === 'join') s.setJoined(!me);
        else if (a === 'ready') s.setReady(!s.ready);
        else if (a === 'start') void (this.onBeforeStart?.() ?? Promise.resolve()).catch(() => undefined).then(() => s.start());
        else if (a === 'story') this.onStory?.();
        else if (a === 'hub') return this.onHub?.();
        else if (a === 'shop') return this.panels?.showShop();
        else if (a === 'settings') return this.panels?.showSettings();
        else if (a === 'lang') return toggleLang();
        else if (a === 'pick-city') this.sheet = 'city';
        else if (a === 'pick-veh') this.sheet = 'veh';
        else if (a === 'sheet-x') this.sheet = null;
        else if (a === 'copy') {
          this.onShare?.();
          return;
        }
        this.renderLobby();
      };
    });
    const sheetEl = this.lobby.querySelector('.sheet') as HTMLElement | null;
    if (sheetEl)
      sheetEl.onclick = (e) => {
        if (e.target === sheetEl) {
          this.sheet = null;
          this.renderLobby();
        }
      };
    if (rulesOpen) (this.lobby.querySelector('details.rules') as HTMLDetailsElement).open = true;
    this.lobby.querySelectorAll<HTMLElement>('.slots, .sheet .list').forEach((e, i) => (e.scrollTop = scrolls[i] ?? 0));
    // Keyboard / gamepad players land on the one button that matters.
    if (!hadFocus && document.activeElement === document.body && matchMedia('(pointer: fine)').matches) (this.lobby.querySelector('.cta:not(:disabled)') as HTMLElement | null)?.focus({ preventScroll: true });
    const bots = this.lobby.querySelector('#arena-bots') as HTMLInputElement | null;
    if (bots)
      bots.onchange = () => {
        s.setBots(bots.checked);
        this.renderLobby();
      };
    const pub = this.lobby.querySelector('#arena-pub') as HTMLInputElement | null;
    if (pub)
      pub.onchange = () => {
        s.setPublic(pub.checked);
        this.onPublic?.(pub.checked);
        this.renderLobby();
      };
    this.updateHubCount();
  }

  private sheetHtml(): string {
    const title = this.sheet === 'city' ? L('选关卡', 'Pick a level') : L('选车辆', 'Pick a vehicle');
    return `<div class="sheet"><div class="card" role="dialog" aria-label="${title}"><div class="hd"><h3>${title}</h3><button class="btn icon" data-a="sheet-x" aria-label="${L('关闭', 'Close')}">✕</button></div><div class="list"></div></div></div>`;
  }

  /** The picker list: cities (host; locked ones say why) or vehicles (everyone). Picking closes it. */
  private fillSheet(): void {
    const s = this.session;
    const list = this.lobby.querySelector('.sheet .list') as HTMLElement;
    const prog = progress();
    const pick = () => {
      this.sheet = null;
      this.renderLobby();
    };
    if (this.sheet === 'city') {
      for (const c of pickerOrder(CITIES)) {
        const locked = c.level > prog.unlocked;
        const event = isHalloween(c.id);
        const xmas = isChristmas(c.id);
        const b = document.createElement('button');
        b.className = 'city';
        b.setAttribute('aria-pressed', String(s.city === c.id));
        b.disabled = !s.isHost() || locked;
        b.innerHTML = `<div class="nm"><b>${event ? '🎃' : xmas ? '🎄' : c.level || '★'}</b><span></span></div><div class="tg"></div>`;
        (b.querySelector('.nm span') as HTMLElement).textContent = `${L(c.nameZh, c.name)}${locked ? ' 🔒' : ''}`;
        (b.querySelector('.tg') as HTMLElement).textContent = locked ? L(`赢下第 ${c.level - 1} 关解锁`, `Win level ${c.level - 1} to unlock`) : `${L(c.taglineZh ?? c.tagline, c.tagline)}${event ? L(` · ${HW.maxPlayers} 人 · ${roundSecondsFor(c.id) / 60} 分钟`, ` · ${HW.maxPlayers} players · ${roundSecondsFor(c.id) / 60} min`) : ''}`;
        b.onclick = () => {
          s.setCity(c.id);
          pick();
        };
        list.appendChild(b);
      }
      return;
    }
    for (const id of VEHICLE_ORDER) {
      const v = VEHICLES[id];
      const b = document.createElement('button');
      b.className = 'veh';
      b.setAttribute('aria-pressed', String(s.vehicle === id));
      b.innerHTML = `<div class="nm"><i style="background:${hexColor(v.shell)}"></i><span></span></div><div class="bl"></div>`;
      (b.querySelector('.nm span') as HTMLElement).textContent = L(v.nameZh, v.name);
      (b.querySelector('.bl') as HTMLElement).textContent = L(v.blurbZh, v.blurb);
      b.onclick = () => {
        s.setVehicle(id as VehicleLook);
        pick();
      };
      list.appendChild(b);
    }
  }

  /** Telemetry hook: the host flipped public / friends-only. */
  onPublic: ((pub: boolean) => void) | null = null;

  /** Online rooms with a hub: the host picks public / friends-only; the others see which it is. */
  private pubControl(): string {
    const s = this.session;
    if (!this.hub || s.net.kind !== 'online') return '';
    if (s.isHost())
      return `<label class="tog pick" title="${s.pub ? L('房间显示在房间列表里；关掉 = 私密', 'Listed in the room list; untick = private') : L('不在房间列表里显示；勾上 = 公开', 'Not listed; tick = public')}"><input type="checkbox" id="arena-pub" ${s.pub ? 'checked' : ''}><span>${s.pub ? `🌐 ${L('公开房间', 'Public')}` : `🔒 ${L('私密房间', 'Private')}`}</span></label>`;
    return `<span class="chip">${s.pub ? `🌐 ${L('公开房间', 'Public room')}` : `🔒 ${L('私密房间', 'Private room')}`}</span>`;
  }

  /** The site-wide live count (lobby top bar); hidden unless the number is real. */
  updateHubCount(): void {
    const v = this.hub?.view();
    this.el.querySelectorAll<HTMLElement>('.hubcount').forEach((el) => {
      el.hidden = !v?.available;
      if (!v?.available) return;
      const n = v.capped ? `${v.online}+` : String(v.online);
      (el.querySelector('span') as HTMLElement).textContent = L(`${n} 人在线`, `${n} online`);
    });
  }

  // ── In round ──────────────────────────────────────────────────────────────
  renderRound(g: ArenaGame): void {
    const s = this.session;
    if (s.match.ph === 'lobby') return;
    if (!this.overlay.dataset.built) this.buildOverlay(g);
    const me = g.local;
    if (me && me.alive) this.peak = Math.max(this.peak, me.mass);
    const warm = this.overlay.querySelector('.warm') as HTMLElement;
    const warmOn = !!(s.match.wu && s.isHost() && s.match.ph !== 'results');
    if (warm.hidden === warmOn) {
      warm.hidden = !warmOn;
      this.lay.dirty = true;
    }
    if (s.match.wj && this.joinedNoticeEp !== s.match.ep) {
      this.joinedNoticeEp = s.match.ep;
      // Native: each newcomer through shownName, by the ids the host sends along (wi); an older host
      // sends only the joined string, which is split back into names and matched to the roster.
      const m = s.match;
      const byId = (id: string) => m.roster.find((r) => r.id === id);
      const wj = !GENERATED_NAMES_ONLY
        ? (m.wj ?? '')
        : (Array.isArray(m.wi) && m.wi.length
            ? m.wi.filter((id): id is string => typeof id === 'string').map((id) => shownName(byId(id)?.name ?? '', id))
            : (m.wj ?? '').split(/、|, /).map((n) => shownName(n, m.roster.find((r) => r.kind === 'player' && r.name === n)?.id ?? n))
          ).join(L('、', ', '));
      this.ticker(L(`${wj} 加入了！正式开局`, `${wj} joined! New round`), 'bonus');
    }
    (this.overlay.querySelector('.revive') as HTMLElement).hidden = !(this.adsAvailable && g.canRevive());
    // Timer (fixed-width tabular digits): red glass in the hunt, warm red digits in the last 30 s.
    const left = g.timeLeft(roundSecondsFor(g.city.id));
    const timer = this.overlay.querySelector('.timer') as HTMLElement;
    const tb = timer.firstElementChild as HTMLElement;
    const tt = `${Math.floor(left / 60)}:${Math.floor(left % 60).toString().padStart(2, '0')}`;
    if (tb.textContent !== tt) tb.textContent = tt;
    const stage = g.hunt?.stage();
    timer.classList.toggle('hunt', !!stage && stage !== 'grow');
    timer.classList.toggle('low', g.phase === 'playing' && left <= 30 && (!g.hunt || stage === 'chase'));
    // Halloween hunt: honking wakes Egg Valley, so 📯 comes out of the fan as its own button.
    const horn = this.overlay.querySelector('.emotes .horn') as HTMLElement;
    const hornOut = !!me && me.alive && (stage === 'rise' || stage === 'chase') && !!(this.overlay.querySelector('.emotes .fan') as HTMLElement).hidden;
    if (horn.hidden === hornOut) horn.hidden = !hornOut;
    this.renderStatusChip(g);
    this.renderBoard(g);
    this.renderCenter(g);
    this.renderTransient(g);
    if (this.pending && performance.now() >= this.bannerUntil) {
      const p = this.pending;
      this.pending = null;
      if (performance.now() - p.at < 4000) this.ticker(p.text, p.tone);
    }
    if (this.lay.dirty) this.measure();
    this.renderTags(g);
    // The minimap is desktop-only (hidden on touch): never draw it when it is not shown.
    const map = this.overlay.querySelector('canvas.map') as HTMLCanvasElement | null;
    // Visibility comes from measure() (layout pass only when dirty): reading offsetParent here
    // would force a reflow every frame right after renderTags' style writes.
    if (map && this.lay.map && performance.now() - this.mapAt > 90) {
      this.mapAt = performance.now();
      this.renderMap(g);
    }
  }

  private buildOverlay(g: ArenaGame): void {
    this.overlay.dataset.built = '1';
    const fan = FAN.map((id, i) => `<button data-e="${id}" style="--i:${i}" title="${id === 6 ? 'H' : id}" aria-label="${id === 6 ? L('喇叭', 'Horn') : EMOTES[id]}">${EMOTES[id]}</button>`).join('');
    this.overlay.innerHTML = `${this.onMenu ? `<button class="menu glass" aria-label="${L('暂停 / 离开', 'Pause / leave')}">❚❚</button>` : ''}
      <div class="topc"><div class="timer glass"><b class="hex">5:00</b></div><div class="warm" hidden><button>🔥 ${L('热身中 · <b>点这里邀请好友</b>', 'Warm-up · <b>tap to invite friends</b>')}</button></div><div class="lm glass" hidden></div></div><div class="ticker" aria-live="polite"></div>
      <div class="board"><div class="rank glass"><b class="hex">#1</b><span>/ 4</span></div><div class="top3"></div></div>
      <div class="pw"></div><div class="center"></div><button class="btn primary revive" hidden>📺 ${L('看广告复活 · 保留 75% 质量', 'Watch an ad: revive with 75% mass')}</button>
      <div class="tags"></div><canvas class="map glass" width="300" height="300" aria-label="minimap"></canvas>
      <div class="emotes" aria-label="${L('表情', 'Emotes')}"><button class="horn" data-e="6" title="H" aria-label="${L('喇叭', 'Horn')}" hidden>📯</button><div class="fan" hidden>${fan}<button class="cam" style="--i:6" title="V" aria-label="${L('切换视角', 'Switch camera')}">🎥</button></div><button class="emo glass" aria-expanded="false" aria-label="${L('表情', 'Emotes')}">😀</button></div>`;
    const send = (id: number) => {
      this.onEmote?.(id);
      this.setFan(false);
    };
    this.overlay.querySelectorAll<HTMLButtonElement>('.emotes button[data-e]').forEach((b) => (b.onclick = () => send(Number(b.dataset.e))));
    (this.overlay.querySelector('.emotes .cam') as HTMLButtonElement).onclick = () => {
      this.onCamera?.();
      this.setFan(false);
    };
    (this.overlay.querySelector('.emotes .emo') as HTMLButtonElement).onclick = () => this.setFan(this.overlay.querySelector('.emotes .fan')?.hasAttribute('hidden') ?? false);
    (this.overlay.querySelector('.menu') as HTMLButtonElement | null)?.addEventListener('click', () => {
      this.setFan(false);
      this.onMenu?.();
    });
    g.onFeed = (text, tone) => this.feed(text, tone);
    // Banners and the event line are mutually exclusive: a banner hides the line until it is gone.
    g.hud.onBanner = (seconds, rect) => {
      this.bannerUntil = performance.now() + seconds * 1000 * 0.85;
      this.bannerRect = rect;
      this.tickerAnim?.cancel();
      this.tickerAnim = null;
      (this.overlay.querySelector('.ticker') as HTMLElement).style.opacity = '0';
    };
    this.lay.dirty = true;
    (this.overlay.querySelector('.revive') as HTMLButtonElement).onclick = () => this.onRevive?.();
    (this.overlay.querySelector('.warm button') as HTMLButtonElement).onclick = () => this.onShare?.();
  }

  /** Back button: close the lobby's change-city / change-vehicle sheet if it is open. */
  closeSheet(): boolean {
    if (!this.sheet) return false;
    this.sheet = null;
    this.renderLobby();
    return true;
  }

  /** Back button / leave card: fold the emote fan away. */
  closeFan(): void {
    this.setFan(false);
  }

  /** Open / close the emote fan (auto-closes after a few seconds untouched). */
  private setFan(open: boolean): void {
    const fan = this.overlay.querySelector('.emotes .fan') as HTMLElement | null;
    if (!fan || fan.hidden === !open) return;
    fan.hidden = !open;
    (this.overlay.querySelector('.emotes .emo') as HTMLElement).setAttribute('aria-expanded', String(open));
    window.clearTimeout(this.fanTimer);
    if (open) this.fanTimer = window.setTimeout(() => this.setFan(false), 5000);
  }

  /**
   * One small chip under the timer, only when it matters: the Halloween stage (it explains what the
   * timer counts to); otherwise the landmark — opening soon, just opened, a piece fell, or I am near it.
   */
  private renderStatusChip(g: ArenaGame): void {
    const chip = this.overlay.querySelector('.lm') as HTMLElement;
    let text = '';
    let cls = '';
    const stage = g.hunt?.stage();
    const gold = g.phase === 'playing' ? g.sleigh?.golden() : null;
    if (gold && g.matchTime >= gold.tr && !(A.landmarkOpenSeconds - g.matchTime <= 0 && A.landmarkOpenSeconds - g.matchTime > -8)) {
      // Christmas map: point at the Golden Gift (screen-relative arrow, distance from my machine).
      const f = g.cameraTarget();
      const yaw = g.rig.yaw;
      const dx = gold.x - (f?.x ?? 0);
      const dz = gold.z - (f?.z ?? 0);
      const ahead = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
      const right = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
      const arrow = '↑↗→↘↓↙←↖'[(Math.round(Math.atan2(right, ahead) / (Math.PI / 4)) + 8) % 8];
      const d = Math.round(Math.hypot(dx, dz));
      text = d < 3 ? L('🎁 金色礼物就在这里！', '🎁 Golden Gift right here!') : L(`🎁 金色礼物 ${arrow} ${d} m`, `🎁 Golden Gift ${arrow} ${d} m`);
      cls = 'gift';
    } else if (g.hunt && g.phase === 'playing') {
      text = stage === 'grow' ? L('🎃 距下半场', '🎃 Hunt starts in') : stage === 'chase' ? L('👻 活下去！', '👻 Survive!') : L('👻 它们来了……', '👻 They are coming…');
      cls = stage === 'grow' ? '' : 'hunt';
    } else {
      const total = g.climaxTotal();
      const leftN = g.climaxLeft();
      const name = L(g.city.climaxNameZh, g.city.climaxName.replace(/^the /, ''));
      const opensIn = A.landmarkOpenSeconds - g.matchTime;
      if (leftN !== this.lmLeft) {
        if (this.lmLeft >= 0) this.lmChangedAt = g.matchTime;
        this.lmLeft = leftN;
      }
      if (total > 0 && leftN > 0 && g.phase === 'playing') {
        if (opensIn > 0 && opensIn <= 20) {
          const t = Math.ceil(opensIn);
          text = L(`🔒 ${name} ${Math.floor(t / 60)}:${(t % 60).toString().padStart(2, '0')} 后开放`, `🔒 ${name} opens in ${Math.floor(t / 60)}:${(t % 60).toString().padStart(2, '0')}`);
        } else if (opensIn <= 0 && opensIn > -8) {
          text = L(`🔓 ${name} 可以推倒了!`, `🔓 Topple ${name}!`);
          cls = 'open';
        } else if (opensIn <= 0 && (g.matchTime - this.lmChangedAt < 4 || this.nearLandmark(g))) {
          text = `🏛 ${name} ${total - leftN}/${total}`;
        }
      }
    }
    const key = `${cls}|${text}`;
    if (key === this.lmKey) return;
    // An "open" chip keeps its pulse class while only the text would change.
    this.lmKey = key;
    if (chip.hidden !== !text) this.lay.dirty = true;
    chip.hidden = !text;
    chip.textContent = text;
    chip.className = `lm glass${cls ? ` ${cls}` : ''}`;
  }

  /** Is the local machine near a standing landmark piece? (checked twice a second) */
  private nearLandmark(g: ArenaGame): boolean {
    if (g.matchTime - this.lmNearAt < 0.5) return this.lmNear;
    this.lmNearAt = g.matchTime;
    if (this.lmFor !== g) {
      this.lmFor = g;
      this.lmParts = g.world.objects.filter((o) => o.def.climax);
    }
    const me = g.local;
    this.lmNear = !!me && me.alive && (this.lmParts ?? []).some((o) => o.state !== 'absorbed' && Math.hypot(o.x - me.x, o.z - me.z) < 30 + me.diameter * 4);
    return this.lmNear;
  }

  /** Top-right: "#n / N" and the top 3 (my row highlighted, or appended when I am not in it). */
  private renderBoard(g: ArenaGame): void {
    const hunt = g.hunt && g.hunt.start !== null ? g.hunt : null;
    type R = { id: string; rank: number; name: string; slot: number; mass: number; out: boolean; icon: string };
    let rows: R[];
    if (hunt) {
      rows = [];
      for (const st of g.standings()) {
        const a = g.byId.get(st.id);
        if (!a) continue;
        const caught = hunt.caught.has(a.id);
        rows.push({ id: a.id, rank: st.rank, name: a.name, slot: a.slot, mass: st.mass, out: caught || !!a.left, icon: caught ? '👻 ' : hunt.egg.stealthed(a) ? '🍳 ' : '' });
      }
    } else {
      rows = [...g.actors]
        .sort((a, b) => (a.eliminated !== b.eliminated ? (a.eliminated ? 1 : -1) : b.mass - a.mass))
        .map((a, i) => ({ id: a.id, rank: i + 1, name: a.name, slot: a.slot, mass: a.mass, out: a.eliminated, icon: '' }));
    }
    const meId = g.local?.id ?? null;
    const shown = rows.slice(0, 3);
    const mine = rows.find((r) => r.id === meId);
    if (mine && !shown.includes(mine)) shown.push(mine);
    const key = `${rows.length}|${shown.map((r) => `${r.id}:${r.rank}:${r.icon}:${r.out ? 1 : 0}:${massText(r.mass)}`).join(',')}|${mine?.rank ?? 0}`;
    if (key === this.boardKey) return;
    if (key.split('|')[0] !== this.boardKey.split('|')[0] || shown.length !== this.boardRows) this.lay.dirty = true;
    this.boardRows = shown.length;
    this.boardKey = key;
    const rank = this.overlay.querySelector('.board .rank') as HTMLElement;
    rank.hidden = !mine;
    rank.classList.toggle('first', mine?.rank === 1);
    (rank.querySelector('b') as HTMLElement).textContent = `#${mine?.rank ?? '–'}`;
    (rank.querySelector('span') as HTMLElement).textContent = `/ ${rows.length}`;
    const list = this.overlay.querySelector('.board .top3') as HTMLElement;
    list.textContent = '';
    shown.forEach((r, i) => {
      const d = document.createElement('div');
      d.className = `row${r.id === meId ? ' me' : ''}${r.out ? ' out' : ''}${i === 3 ? ' gap' : ''}`;
      d.innerHTML = `<span class="rk">${r.rank}</span><i style="background:${slotColor(r.slot)}"></i><span class="nm"></span><span class="ms"></span>`;
      (d.querySelector('.nm') as HTMLElement).textContent = r.icon + (r.id === meId ? L('你', 'You') : r.name);
      const [num, unit] = massParts(r.mass);
      const ms = d.querySelector('.ms') as HTMLElement;
      ms.textContent = num;
      ms.appendChild(Object.assign(document.createElement('small'), { textContent: unit }));
      list.appendChild(d);
    });
  }

  /** Centre: countdown, GO, respawn timer, and the spectating / caught / out messages (glass pills). */
  private renderCenter(g: ArenaGame): void {
    const s = this.session;
    const me = g.local;
    let html = '';
    const msg = (t: string, bad = false) => `<span class="msg glass${bad ? ' bad' : ''}">${t}</span>`;
    if (g.phase === 'countdown') html = `<b>${Math.max(1, Math.ceil(g.countdown))}</b><span>${L('准备', 'GET READY')}</span>`;
    else if (g.phase === 'playing' && g.matchTime < 1.2) html = `<b>GO</b><span>${L('开吃！', 'EAT!')}</span>`;
    else if (me && g.hunt?.caught.has(me.id)) html = msg(L('👻 被抓住了 · 分数清零 · 点屏幕切换观战', '👻 Caught · score 0 · tap to switch view'), true);
    else if (me && me.eliminated) html = msg(g.hunt && g.hunt.start === null ? L('已出局 · 下半场会复活参加大逃杀', 'Out · you come back for the second-half hunt') : L('已出局 · 点屏幕切换观战', 'Eliminated · tap to switch view'));
    else if (me && !me.alive && !isFinite(me.respawnAt)) html = msg(L('广告播放中…', 'Ad playing…'));
    else if (me && !me.alive) html = `<b>${Math.max(0, me.respawnAt - g.matchTime).toFixed(1)}</b><span>${L('重生中', 'RESPAWNING')}</span>`;
    else if (!me && s.match.wu) html = msg(L('房主正在热身 · 马上为你重新开局…', 'The host is warming up · a new round starts for you now…'));
    else if (!me) html = msg(g.phase === 'playing' && !g.hunt?.locked() && (g.hunt ? HW.huntAt : A.roundSeconds) - g.matchTime > A.dropInCutoffSeconds ? L('观战中 · 有空位会自动加入', 'Spectating · you join as soon as a slot frees up') : L('观战中 · 下一局可加入', 'Spectating · join next round'));
    if (html === this.centerKey) return;
    this.centerKey = html;
    (this.overlay.querySelector('.center') as HTMLElement).innerHTML = html;
  }

  /** Power-up timers (status chips under the growth cluster) and the transient combo / catch-up lines. */
  private renderTransient(g: ArenaGame): void {
    const me = g.local;
    const chips: string[] = [];
    if (me && me.alive) {
      const t = g.matchTime;
      for (const [until, label] of [[me.speedUntil, '⚡'], [me.magnetUntil, '🧲'], [me.shieldUntil, '🛡']] as const) if (t < until) chips.push(`${label} ${Math.ceil(until - t)}s`);
    }
    const pwKey = chips.join('|');
    if (pwKey !== this.pwKey) {
      if (!pwKey !== !this.pwKey) this.lay.dirty = true;
      this.pwKey = pwKey;
      const pw = this.overlay.querySelector('.pw') as HTMLElement;
      pw.innerHTML = chips.map((c) => `<span class="glass">${c}</span>`).join('');
    }
    if (!me || !me.alive) {
      this.lastCombo = 0;
      return;
    }
    const comboOn = me.combo >= 2 && g.time <= me.comboUntil;
    if (comboOn && me.combo > this.lastCombo) this.ticker(`${L('连击', 'Combo')} ×${Math.min(A.comboMax, 1 + A.comboStep * (me.combo - 1)).toFixed(1)}`, 'combo');
    this.lastCombo = comboOn ? me.combo : 0;
    // Catch-up: announce when it first kicks in or steps up by 10 %, at most every 12 s.
    const cu = g.catchUp(me);
    const bracket = cu > 1.05 ? Math.max(1, Math.round((cu - 1) * 10)) : 0;
    if (bracket > this.cuBracket && g.matchTime - this.cuAt > 12) {
      this.cuAt = g.matchTime;
      this.ticker(`${L('追赶加成', 'Catch-up bonus')} +${Math.round((cu - 1) * 100)}%`, 'up');
    }
    if (bracket === 0 || g.matchTime - this.cuAt > 12) this.cuBracket = bracket;
  }

  /**
   * The one transient event line (centre-top): kill feed, bonuses, combo, catch-up, notices. One line
   * at a time; a fresh important line is not replaced by a lesser one. It never shows together with
   * a HUD banner (tier up, RUN!, eaten…): while a banner is up, the best new line waits for it.
   */
  private ticker(text: string, tone: string): void {
    const el = this.overlay.querySelector('.ticker') as HTMLElement | null;
    if (!el) return;
    const now = performance.now();
    const rank = TONE_RANK[tone] ?? 0;
    if (now < this.bannerUntil) {
      if (!this.pending || rank >= (TONE_RANK[this.pending.tone] ?? 0)) this.pending = { text, tone, at: now };
      return;
    }
    if (now - this.tickerAt < 1400 && rank < this.tickerRank) return;
    this.tickerAt = now;
    this.tickUntil = now + 2800;
    this.tickerRank = rank;
    el.textContent = text;
    el.className = `ticker ${tone}`;
    this.tickRect = el.getBoundingClientRect();
    this.tickerAnim?.cancel();
    this.tickerAnim = el.animate(
      [
        { opacity: 0, transform: 'translate(-50%, -6px) scale(.94)' },
        { opacity: 1, transform: 'translate(-50%, 0) scale(1.04)', offset: 0.07 },
        { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.14 },
        { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.82 },
        { opacity: 0, transform: 'translate(-50%, 0)' },
      ],
      { duration: 2800, easing: 'ease-out', fill: 'forwards' },
    );
  }

  /** North-up minimap (desktop): standing structures, landmark parts, golden crates and every machine. */
  private renderMap(g: ArenaGame): void {
    const cv = this.overlay.querySelector('canvas.map') as HTMLCanvasElement | null;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const b = g.city.bounds;
    const W = cv.width;
    const pad = 12;
    const k = (W - pad * 2) / Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
    const mx = (x: number) => pad + (x - b.minX) * k;
    const mz = (z: number) => pad + (z - b.minZ) * k;
    ctx.clearRect(0, 0, W, W);
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    ctx.fillRect(pad, pad, (b.maxX - b.minX) * k, (b.maxZ - b.minZ) * k);
    const me = g.local;
    for (const o of g.world.objects) {
      if (o.state === 'absorbed') continue;
      const cls = o.def.objectClass;
      if (o.def.bonus || o.def.power) {
        ctx.fillStyle = o.def.power === 'speed' ? '#3fa9ff' : o.def.power === 'magnet' ? '#b05cff' : o.def.power === 'shield' ? '#3fe0c0' : '#ffd35a';
        ctx.beginPath();
        ctx.arc(mx(o.x), mz(o.z), 3, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (cls < 6 && !o.def.climax) continue;
      const edible = me && g.eligible(o, me.power);
      ctx.fillStyle = o.def.climax ? (edible ? '#ffb347' : g.locked(o) ? 'rgba(170,176,186,.5)' : 'rgba(255,179,71,.55)') : edible ? 'rgba(140,224,122,.55)' : cls >= 7 ? 'rgba(210,214,220,.34)' : 'rgba(210,214,220,.18)';
      ctx.save();
      ctx.translate(mx(o.x), mz(o.z));
      ctx.rotate(-o.yaw);
      const [w, , d] = o.def.size;
      ctx.fillRect((-w / 2) * k, (-d / 2) * k, Math.max(2, w * k), Math.max(2, d * k));
      ctx.restore();
    }
    for (const a of g.actors) {
      if (!a.alive) continue;
      const x = mx(a.x);
      const z = mz(a.z);
      const r = Math.max(4, (a.diameter / 2) * k);
      ctx.fillStyle = slotColor(a.slot);
      ctx.beginPath();
      ctx.arc(x, z, r, 0, Math.PI * 2);
      ctx.fill();
      if (me && me.alive && a !== me) {
        const threat = g.canEat(a, me);
        const prey = g.canEat(me, a);
        if (threat || prey) {
          ctx.strokeStyle = threat ? '#ff4d4d' : '#8be07a';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, z, r + 4, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      if (a === me) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, z, r + 2, 0, Math.PI * 2);
        ctx.moveTo(x, z);
        ctx.lineTo(x - Math.sin(a.heading) * (r + 12), z - Math.cos(a.heading) * (r + 12));
        ctx.stroke();
      }
    }
    // Villains (Halloween hunt): red rings with a white core, always on top.
    const hs = g.hunt?.stage();
    if (g.hunt && (hs === 'rise' || hs === 'chase')) {
      for (const h of g.hunt.hunters) {
        const x = mx(h.x);
        const z = mz(h.z);
        ctx.fillStyle = '#ff2d55';
        ctx.beginPath();
        ctx.arc(x, z, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x, z, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /**
   * Measured layout (read once, refreshed only when something it depends on changes: resize, board
   * rows, status chip, warm-up pill, power-up chips): safe-area insets, the free vertical band on each
   * side for off-screen pills, and where the event line goes. Never read per frame.
   */
  private lay = { dirty: true, map: false, sl: 0, sr: 0, coarse: false, lTop: 0, lBot: 0, rTop: 0, rBot: 0, tickTop: 0, tickW: 0, hud: [] as { l: number; r: number; t: number; b: number }[] };

  private measure(): void {
    const L0 = this.lay;
    L0.dirty = false;
    const cs = getComputedStyle(this.el);
    L0.sl = parseFloat(cs.paddingLeft) || 0;
    L0.sr = parseFloat(cs.paddingRight) || 0;
    const sb = parseFloat(cs.paddingBottom) || 0;
    const H = innerHeight;
    const W = innerWidth;
    const dash = document.querySelector('.ge-dash') as HTMLElement | null;
    L0.coarse = matchMedia('(pointer: coarse)').matches || !!dash?.offsetParent;
    const bottom = (sel: string, root: ParentNode = this.overlay) => {
      const e = root.querySelector(sel) as HTMLElement | null;
      return e && e.offsetParent !== null && (e instanceof HTMLCanvasElement || e.childElementCount + (e.textContent ? 1 : 0) > 0) ? e.getBoundingClientRect().bottom : 0;
    };
    const board = bottom('.board');
    const map = bottom('canvas.map');
    L0.map = map > 0;
    const cluster = bottom('#hud .panel', document);
    const pw = bottom('.pw');
    const topc = bottom('.topc');
    // HUD boxes name tags must stay clear of: board, growth cluster, power-up chips, timer column.
    L0.hud = [];
    for (const e of [this.overlay.querySelector('.board'), document.querySelector('#hud .panel'), this.overlay.querySelector('.pw'), this.overlay.querySelector('.topc')] as (HTMLElement | null)[]) {
      if (!e || e.offsetParent === null) continue;
      const r = e.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) L0.hud.push({ l: r.left, r: r.right, t: r.top, b: r.bottom });
    }
    const half = 13; // half a pill: tops are pill centres
    // Right edge: under the board (and the desktop minimap); on touch, above DASH (96 px) and its margin.
    L0.rTop = Math.max(board, map) + 8 + half;
    L0.rBot = L0.coarse ? H - sb - 20 - 96 - 16 - half : H * 0.8;
    // Left edge: under the growth cluster / power-up chips; above the desktop key legend.
    L0.lTop = Math.max(cluster, pw) + 8 + half;
    L0.lBot = L0.coarse ? H * 0.74 : H - 100;
    // Event line: phones put it under the three top corners (the gap between them is too narrow);
    // desktop keeps it in the centre column under the timer.
    L0.tickTop = (L0.coarse ? Math.max(topc, board, cluster, pw) : topc) + 6;
    L0.tickW = L0.coarse ? Math.min(W - L0.sl - L0.sr - 32, 620) : W * 0.46;
    const tick = this.overlay.querySelector('.ticker') as HTMLElement | null;
    if (tick) {
      tick.style.top = `${L0.tickTop}px`;
      tick.style.maxWidth = `${L0.tickW}px`;
    }
  }

  /**
   * Pins an off-screen tag to the left or right edge (inside the safe area) at the target's height,
   * clamped to that side's free band (clear of the top HUD, the board and DASH). Pills never stack:
   * a later one moves down a row; with no room left it tries the other edge, else it is not shown.
   */
  private pinToEdge(tag: HTMLElement, v: THREE.Vector3): boolean {
    const behind = v.z > 1;
    const ex = behind ? -v.x : v.x;
    const ey = behind ? -v.y : v.y;
    const want = ((1 - Math.max(-1, Math.min(1, ey))) / 2) * innerHeight;
    const row = 26;
    const place = (side: 'l' | 'r'): number | null => {
      const top = side === 'l' ? this.lay.lTop : this.lay.rTop;
      const bot = side === 'l' ? this.lay.lBot : this.lay.rBot;
      if (bot < top) return null;
      let y = Math.min(bot, Math.max(top, want));
      const used = this.edgeUsed[side];
      for (let i = 0; i < 6 && used.some((u) => Math.abs(u - y) < row); i++) y += row;
      if (y > bot || used.some((u) => Math.abs(u - y) < row)) {
        // Below is full: look upwards from the wanted spot.
        y = Math.min(bot, Math.max(top, want));
        for (let i = 0; i < 6 && used.some((u) => Math.abs(u - y) < row); i++) y -= row;
        if (y < top || used.some((u) => Math.abs(u - y) < row)) return null;
      }
      used.push(y);
      return y;
    };
    const first: 'l' | 'r' = ex >= 0 ? 'r' : 'l';
    const second: 'l' | 'r' = first === 'r' ? 'l' : 'r';
    let side = first;
    let y = place(first);
    if (y === null) {
      side = second;
      y = place(second);
    }
    if (y === null) return false;
    tag.classList.add('edge');
    tag.classList.remove('under');
    tag.classList.toggle('l', side === 'l');
    tag.classList.toggle('r', side === 'r');
    tag.style.top = `${y}px`;
    return true;
  }
  private edgeUsed: { l: number[]; r: number[] } = { l: [], r: [] };

  /** A name tag: fixed children (speech bubble + label), created once; writes only what changed. */
  private tagEl(key: string, host: HTMLElement, cls: string): HTMLElement {
    let tag = this.tags.get(key);
    if (!tag) {
      tag = document.createElement('div');
      tag.className = cls;
      tag.innerHTML = '<span class="say" hidden></span><span class="t"></span>';
      host.appendChild(tag);
      this.tags.set(key, tag);
    }
    return tag;
  }

  private setTagText(tag: HTMLElement, text: string, say: string): void {
    const t = tag.lastElementChild as HTMLElement;
    if (t.textContent !== text) t.textContent = text;
    const b = tag.firstElementChild as HTMLElement;
    if (b.textContent !== say) b.textContent = say;
    if (b.hidden === !!say) b.hidden = !say;
  }

  /**
   * Places an on-screen tag over its machine, kept whole on screen; its width is re-read at most twice
   * a second. The box is queued for resolveTags() (overlaps are settled once all tags are placed).
   */
  private onScreenTag(tag: HTMLElement, x: number, y: number, pri: number): void {
    tag.classList.remove('edge', 'l', 'r');
    const now = performance.now();
    let w = Number(tag.dataset.w || 0);
    if (!w || now - Number(tag.dataset.wt || 0) > 500) {
      w = tag.offsetWidth;
      tag.dataset.w = String(w);
      tag.dataset.wt = String(now);
    }
    const half = w / 2 + 4;
    const cx = Math.min(innerWidth - half - this.lay.sr, Math.max(half + this.lay.sl, x));
    tag.style.left = `${cx}px`;
    tag.style.top = `${y}px`;
    const h = (tag.firstElementChild as HTMLElement).hidden ? 22 : 56;
    this.boxes.push({ tag, l: cx - w / 2, r: cx + w / 2, t: y - h, b: y, pri });
  }
  private boxes: { tag: HTMLElement; l: number; r: number; t: number; b: number; pri: number }[] = [];

  /**
   * On-screen labels never cover each other or the HUD: a label whose box meets the board, the growth
   * cluster, the timer column, a showing banner / event line, or a label of higher priority (boss,
   * then the machine closer to the camera) fades out. Uses cached boxes only (no layout reads).
   */
  private resolveTags(): void {
    const now = performance.now();
    type Box = { l: number; r: number; t: number; b: number };
    const pad = 4;
    const hits = (a: Box, b: Box) => a.r > b.l - pad && a.l < b.r + pad && a.b > b.t - pad && a.t < b.b + pad;
    const fromRect = (r: DOMRect): Box => ({ l: r.left, r: r.right, t: r.top, b: r.bottom });
    const blocks: Box[] = [...this.lay.hud];
    if (this.bannerRect && now < this.bannerUntil) blocks.push(fromRect(this.bannerRect));
    if (this.tickRect && now < this.tickUntil) blocks.push(fromRect(this.tickRect));
    const kept: Box[] = [];
    for (const box of this.boxes.sort((a, b) => b.pri - a.pri)) {
      const under = blocks.some((k) => hits(box, k)) || kept.some((k) => hits(box, k));
      if (!under) kept.push(box);
      if (box.tag.classList.contains('under') !== under) box.tag.classList.toggle('under', under);
    }
    this.boxes = [];
  }

  /** Halloween: each villain's name over its head; off screen, an edge pill when it is close. */
  private renderHunterTags(g: ArenaGame, host: HTMLElement, v: THREE.Vector3): void {
    const st = g.hunt?.stage();
    const on = !!g.hunt && (st === 'rise' || st === 'chase');
    const band = Math.max(96, innerHeight * 0.2);
    g.hunt?.hunters.forEach((h, i) => {
      const tag = this.tagEl(`hunter-${i}`, host, 'tag hunter');
      const me = g.local?.alive ? g.local : null;
      const dist = me ? Math.hypot(h.x - me.x, h.z - me.z) : Infinity;
      v.set(h.x, HW.hunterHeight + 0.5, h.z).project(g.camera);
      const onScreen = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
      const [zh, en] = hunterName(h.def);
      let show = on && (onScreen || dist <= 45);
      if (show && onScreen) {
        this.setTagText(tag, `☠ BOSS · ${L(zh, en)}`, '');
        // A boss is a threat: its label stays, but below the top HUD band (bosses at the horizon).
        this.onScreenTag(tag, ((v.x + 1) / 2) * innerWidth, Math.max(band + 24 + i * 22, ((1 - v.y) / 2) * innerHeight), 1000 - i);
      } else if (show) {
        this.setTagText(tag, `☠ ${L(zh, en)} · ${Math.round(dist)} m`, '');
        show = this.pinToEdge(tag, v);
      }
      if (tag.hidden === show) tag.hidden = !show;
    });
  }

  private renderTags(g: ArenaGame): void {
    const host = this.overlay.querySelector('.tags') as HTMLElement;
    const v = new THREE.Vector3();
    this.edgeUsed = { l: [], r: [] };
    this.renderHunterTags(g, host, v);
    // Machines that left the roster (drop-in replaced them) lose their tag.
    for (const [id, tag] of this.tags) if (!g.byId.has(id) && !id.startsWith('hunter-')) (tag.remove(), this.tags.delete(id));
    const me = g.local && g.local.alive ? g.local : null;
    // Off-screen indicators: only the two nearest rivals.
    const off: { id: string; d: number }[] = [];
    const proj = new Map<string, { x: number; y: number; z: number }>();
    for (const a of g.actors) {
      v.set(a.x, a.diameter * 1.25 + 0.3, a.z).project(g.camera);
      proj.set(a.id, { x: v.x, y: v.y, z: v.z });
      const onScreen = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
      if (!onScreen && me && a !== me && a.alive) off.push({ id: a.id, d: Math.hypot(a.x - me.x, a.z - me.z) });
    }
    const nearest = new Set(off.sort((p, q) => p.d - q.d).slice(0, 2).map((o) => o.id));
    const topBand = Math.max(96, innerHeight * 0.2);
    for (const a of g.actors) {
      const tag = this.tagEl(a.id, host, 'tag');
      const p = proj.get(a.id)!;
      const saying = g.time < a.sayUntil && !!a.say;
      const onScreen = p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
      // On-screen labels never sit under the top HUD band (distant rivals near the horizon).
      const clearOfHud = ((1 - p.y) / 2) * innerHeight > topBand + 20;
      let show = a.alive && (a === g.local ? saying && onScreen : (onScreen && clearOfHud) || nearest.has(a.id));
      if (show) {
        const danger = me ? (g.canEat(a, me) ? ' ⚠' : g.canEat(me, a) ? ' ✓' : '') : '';
        const color = slotColor(a.slot);
        if (onScreen) {
          if (tag.style.background) tag.style.background = '';
          if (!tag.style.borderBottom) tag.style.borderBottom = `2px solid ${color}`;
          tag.classList.toggle('me', a === g.local);
          this.setTagText(tag, a === g.local ? '' : `${a.name} · ${massText(a.mass)}${danger}`, saying ? (a.say ?? '') : '');
          // Priority: my own speech bubble, then the machine nearer the camera (NDC depth), then the bigger one.
          this.onScreenTag(tag, ((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight, a === g.local ? 2000 : (1 - p.z) * 100 + a.diameter * 0.01);
        } else {
          // Off screen: a pill in the rival's colour on the side it is on (arrow drawn by CSS).
          v.set(p.x, p.y, p.z);
          tag.classList.remove('me');
          if (!tag.style.background) tag.style.background = color;
          if (tag.style.borderBottom) tag.style.borderBottom = '';
          this.setTagText(tag, `${a.name}${danger}`, '');
          show = this.pinToEdge(tag, v);
        }
      }
      if (tag.hidden === show) tag.hidden = !show;
    }
    this.resolveTags();
  }

  private feed(text: string, tone: 'kill' | 'info' | 'bonus' | 'bad'): void {
    const now = performance.now();
    if (tone === 'info' && now - this.lastFeedAt < 400) return;
    this.lastFeedAt = now;
    this.ticker(text, tone);
  }

  // ── Results ───────────────────────────────────────────────────────────────
  showResults(standings: Standing[], localId: string | null, earned: { coins: number; unlocked: string | null }): void {
    const s = this.session;
    const champ = standings[0];
    const mine = localId ? standings.find((x) => x.id === localId) : undefined;
    const hunt = isHalloween(s.match.city ?? s.city);
    const host = s.isHost();
    // With friends in the room the host's way out is the lobby (Home would leave the room and strand
    // them); Home is for solo / AI-only rounds and for guests.
    const friends = s.match.roster.some((r) => r.kind === 'player' && r.id !== s.selfId());
    const toLobby = host && (friends || !this.onHub);
    const homeAction = toLobby ? 'lobby' : this.onHub ? 'home' : '';
    const homeLabel = toLobby ? L('大厅', 'Lobby') : L('主页', 'Home');
    this.results.hidden = false;
    const rankNo = mine?.rank ?? 0;
    const tiles = mine
      ? [
          { v: hunt ? massText(mine.mass) : massText(Math.max(this.peak, mine.mass)), k: hunt ? L('分数', 'Score') : L('最大质量', 'Best mass'), c: '' },
          { v: String(mine.kills), k: L('吞掉对手', 'Rivals eaten'), c: '' },
          { v: `+${earned.coins}`, k: L('金币', 'Coins'), c: 'coins' },
        ]
      : [];
    this.results.innerHTML = `<div class="card" role="dialog" aria-label="${L('结算', 'Results')}">
      <div class="hero">
        <div class="rankbig"><b class="hex">${mine ? `#${rankNo}` : '👑'}</b><span></span></div>
        ${tiles.length ? `<div class="tiles">${tiles.map((t, i) => `<div class="tile glass" style="--i:${i}"><b class="${t.c}">${t.v}</b><span>${t.k}</span></div>`).join('')}</div>` : ''}
      </div>
      <div class="line"></div>
      <div class="acts">${host ? `<button class="btn primary" data-a="again">${L('再来一局', 'Play again')}</button>` : `<span class="chip">${L('等待房主开下一局…', 'Waiting for the host…')}</span>`}</div>
    </div>`;
    const label = this.results.querySelector('.rankbig span') as HTMLElement;
    // Standings come from the host with its names: show them as this client does everywhere else.
    const champName = champ ? shownName(champ.name, champ.id) : '';
    label.textContent = mine ? L(ORD_ZH[rankNo - 1] ?? `第 ${rankNo} 名`, ORD_EN[rankNo - 1] ?? `#${rankNo}`) : champName;
    // One context line: who won (when it was not me), or that I am spectating; a new level unlock.
    const line = this.results.querySelector('.line') as HTMLElement;
    if (!mine) line.textContent = L('观战中', 'Spectating');
    else if (champ && champ.id !== localId) {
      line.append(`👑 ${L('冠军', 'Winner')} `, Object.assign(document.createElement('b'), { textContent: champName }), ` · ${massText(champ.mass)}`);
    }
    if (earned.unlocked) line.append(`${line.textContent ? ' · ' : ''}🔓 ${L('解锁新关卡', 'New level unlocked')}: `, Object.assign(document.createElement('b'), { textContent: earned.unlocked }));
    line.hidden = !line.textContent;
    const acts = this.results.querySelector('.acts') as HTMLElement;
    if (this.adsAvailable && earned.coins > 0 && this.onDoubleCoins) {
      const dbl = Object.assign(document.createElement('button'), { className: 'btn', textContent: `📺 ${L('金币翻倍', 'Double coins')}` });
      dbl.onclick = async () => {
        dbl.disabled = true;
        const ok = await this.onDoubleCoins!(earned.coins);
        dbl.textContent = ok ? `✓ +${earned.coins}` : L('广告暂不可用', 'No ad available');
      };
      acts.appendChild(dbl);
    }
    const share = Object.assign(document.createElement('button'), { className: 'btn glass', textContent: L('分享', 'Share') });
    share.dataset.a = 'share';
    share.onclick = () => this.onShare?.();
    acts.appendChild(share);
    if (homeAction) {
      const home = Object.assign(document.createElement('button'), { className: 'btn glass', textContent: homeLabel });
      home.dataset.a = homeAction;
      home.onclick = () => (toLobby ? this.session.toLobby() : this.onHub?.());
      acts.appendChild(home);
    }
    const again = this.results.querySelector('[data-a="again"]') as HTMLButtonElement | null;
    if (again) {
      again.onclick = () => this.session.rematch();
      if (matchMedia('(pointer: fine)').matches) again.focus({ preventScroll: true });
    }
  }

  /** A short message over whatever screen is up (gift unlocks and similar); in a round, the event line. */
  notice(text: string): void {
    if (!this.overlay.hidden && this.overlay.dataset.built && this.results.hidden) {
      this.ticker(text, 'bonus');
      return;
    }
    const n = document.createElement('div');
    n.className = 'notice';
    n.textContent = text;
    this.el.appendChild(n);
    window.setTimeout(() => n.remove(), 4200);
  }

  hideResults(): void {
    this.results.hidden = true;
  }

  resetRound(): void {
    this.overlay.dataset.built = '';
    this.overlay.innerHTML = '';
    this.tags.clear();
    window.clearTimeout(this.fanTimer);
    this.tickerAnim = null;
    this.tickerRank = -1;
    this.bannerUntil = 0;
    this.bannerRect = null;
    this.tickRect = null;
    this.tickUntil = 0;
    this.pending = null;
    this.boardRows = 0;
    this.lay.dirty = true;
    this.lastCombo = 0;
    this.cuBracket = 0;
    this.cuAt = -1e9;
    this.boardKey = '';
    this.lmKey = '';
    this.lmLeft = -1;
    this.lmChangedAt = -1e9;
    this.lmNear = false;
    this.lmNearAt = -1e9;
    this.lmParts = null;
    this.lmFor = null;
    this.pwKey = '';
    this.centerKey = '';
    this.peak = 0;
  }

  dispose(): void {
    this.el.remove();
  }
}

/** Mass as [number, unit]: kg below 10 t (1 decimal under 100 kg), tonnes above. */
function massParts(kg: number): [string, string] {
  if (kg < 100) return [kg.toFixed(1), 'kg'];
  if (kg < 10000) return [Math.round(kg).toLocaleString('en-US'), 'kg'];
  return [(kg / 1000).toFixed(kg < 100000 ? 1 : 0), 't'];
}

export function massText(kg: number): string {
  const [n, u] = massParts(kg);
  return `${n} ${u}`;
}
