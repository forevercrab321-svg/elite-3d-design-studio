import { SIZE_CLASSES } from '../config/classes';
import { growthConfig } from '../config/growth';
import { massForDiameter } from '../systems/growth';
import { L } from '../i18n';
import { GE_TOKENS } from '../arena/uiTokens';

/**
 * HUD (design §43): mass, growth bar, tier, next unlock (bottom-left); the run objective
 * (top-left); transient layers: milestone banner (top centre), onboarding hint, bump toast,
 * and the end-of-run card. Nothing covers the centre of the screen during play.
 */
const CSS = `
#hud { ${GE_TOKENS} --ge-glass: rgba(14,16,20,.55); --ge-glass-line: rgba(255,255,255,.12); }
/* Above the arena overlay (name tags): banners are never drawn under a label. Nothing here takes input. */
#hud { position: fixed; inset: 0; z-index: 6; pointer-events: none; font-family: 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Inter', system-ui, sans-serif; color: var(--ge-ink); -webkit-font-smoothing: antialiased; }
/* Growth cluster: tier ring (fills toward the next size class) · mass (tabular, fixed box) · next class. */
#hud .panel { position: absolute; left: calc(24px + var(--ge-sl)); bottom: calc(22px + var(--ge-sb)); display: grid; grid-template-columns: 48px 1fr; align-items: center; gap: 10px; width: 236px; box-sizing: border-box; padding: 5px 16px 5px 5px; border-radius: 999px;
  background: var(--ge-glass); border: 1px solid var(--ge-glass-line); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
#hud .ring { position: relative; width: 48px; height: 48px; }
#hud .ring svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
#hud .ring circle { fill: none; stroke-width: 4.5; }
#hud .ring .trk { stroke: rgba(255,255,255,.16); }
#hud .ring .fill { stroke: var(--ge-accent); stroke-linecap: round; transition: stroke-dashoffset .2s ease-out; filter: drop-shadow(0 0 3px rgba(255,170,60,.55)); }
#hud .ring b { position: absolute; inset: 0; display: grid; place-items: center; font-size: 17px; font-weight: 900; font-variant-numeric: tabular-nums; }
#hud .txt { min-width: 0; }
#hud .mass { font-size: 26px; font-weight: 900; line-height: 1.05; letter-spacing: .01em; font-variant-numeric: tabular-nums; white-space: nowrap; display: inline-block; transform-origin: left center; text-shadow: 0 1px 4px rgba(0,0,0,.45); }
#hud .mass small { font-size: 14px; font-weight: 800; margin-left: 4px; color: var(--ge-muted); }
#hud .next { font-size: var(--ge-fs-xs); font-weight: 700; color: var(--ge-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px; }
#hud .next em { font-style: normal; color: var(--ge-accent); }
#hud .txt { position: relative; }
#hud .gain { position: absolute; left: 0; bottom: 0; line-height: 1.3; font-size: 12.5px; font-weight: 900; color: var(--ge-accent); opacity: 0; white-space: nowrap; font-variant-numeric: tabular-nums; text-shadow: 0 1px 4px rgba(0,0,0,.6); }
#hud .label { font-size: 10px; font-weight: 700; letter-spacing: .2em; opacity: .72; text-transform: uppercase; }
#hud .bar { position: relative; height: 5px; background: rgba(0,0,0,.4); border-radius: 4px; overflow: hidden; box-shadow: 0 0 0 1px rgba(255,255,255,.1) inset; }
#hud .bar i { position: absolute; left: 0; top: 0; bottom: 0; width: 0; transition: width .18s ease-out; }
#hud .obj { position: absolute; left: calc(24px + var(--ge-sl)); top: calc(20px + var(--ge-st)); min-width: 250px; padding: 10px 14px; border-radius: var(--ge-r2); background: var(--ge-glass); border: 1px solid var(--ge-glass-line); backdrop-filter: blur(8px); }
#hud .obj .txt { font-size: 13px; font-weight: 800; letter-spacing: .1em; margin-top: 4px; }
#hud .obj .txt em { font-style: normal; color: var(--ge-accent); }
#hud .obj .bar { margin: 8px 0 2px; }
#hud .obj .bar i { background: linear-gradient(90deg, #c8452c, #ff7a45); box-shadow: 0 0 8px rgba(255,100,60,.6); }
/* Event banner: transient, centre-top, below the timer column; never stacked (one element, re-used). */
#hud .banner { position: absolute; top: 11%; left: 50%; transform: translateX(-50%); text-align: center; opacity: 0; text-shadow: 0 2px 10px rgba(0,0,0,.55); white-space: nowrap; }
#hud .banner .big { font-size: 38px; font-weight: 900; line-height: 1.05; letter-spacing: .08em; }
#hud .banner .rule { width: 60%; height: 2px; margin: 8px auto 6px; background: linear-gradient(90deg, transparent, var(--ge-accent), transparent); }
#hud .banner .sub { font-size: 13px; font-weight: 800; letter-spacing: .2em; color: var(--ge-accent); }
#hud .hint { position: absolute; bottom: 12%; left: 50%; transform: translateX(-50%); font-size: 15px; font-weight: 800; letter-spacing: .2em; padding: 9px 18px; border-radius: 8px; background: rgba(18,20,22,.48); transition: opacity .4s; }
#hud .hint kbd { font: inherit; color: var(--ge-accent); }
#hud .toast { position: absolute; top: 62%; left: 50%; transform: translateX(-50%); max-width: calc(100vw - 2 * (24px + var(--ge-sl))); box-sizing: border-box; padding: 6px 14px; border-radius: 999px; background: var(--ge-glass); border: 1px solid var(--ge-glass-line); font-size: var(--ge-fs-sm); font-weight: 800; letter-spacing: .06em; color: #ffd9a8; opacity: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#hud .end { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: min(460px, 86vw); padding: 26px 28px 22px; border-radius: var(--ge-r3); text-align: center; opacity: 0;
  background: rgba(20,21,23,.86); border: 1px solid var(--ge-glass-line); box-shadow: 0 20px 60px rgba(0,0,0,.4); backdrop-filter: blur(10px); }
#hud .end h2 { margin: 0; font-size: 30px; font-weight: 900; letter-spacing: .1em; }
#hud .end .sub { margin-top: 6px; font-size: 12px; font-weight: 800; letter-spacing: .3em; color: var(--ge-accent); }
#hud .end .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 20px 0 16px; }
#hud .end .stats div { padding: 10px 4px; border-radius: var(--ge-r1); background: rgba(255,255,255,.06); }
#hud .end .stats b { display: block; font-size: 20px; font-weight: 800; font-variant-numeric: tabular-nums; }
#hud .end .stats span { font-size: 9px; font-weight: 700; letter-spacing: .18em; opacity: .6; }
#hud .end .keys { font-size: 12px; font-weight: 700; letter-spacing: .14em; opacity: .85; }
#hud .end .keys kbd { font: inherit; color: var(--ge-accent); }
#hud .legend { position: absolute; right: calc(22px + var(--ge-sr)); bottom: calc(22px + var(--ge-sb)); font-size: 10px; font-weight: 700; letter-spacing: .16em; opacity: .75; text-align: right; line-height: 1.8; text-shadow: 0 1px 2px rgba(0,0,0,.6); }
#hud .legend kbd { font: inherit; color: var(--ge-accent); }
/* Arena: the growth cluster is the top-left corner (right of the ⏸ menu button); banners sit below the timer column. */
#hud.arena .panel { left: calc(66px + var(--ge-sl)); top: calc(12px + var(--ge-st)); bottom: auto; }
#hud.arena .banner { top: max(24%, 150px); }
#hud.arena .legend { right: auto; left: calc(24px + var(--ge-sl)); text-align: left; }
@media (max-width: 640px) { #hud .panel, #hud .obj { left: calc(12px + var(--ge-sl)); min-width: 0; } #hud .banner .big { font-size: 24px; } }
@media (pointer: coarse), (max-width: 700px), (max-height: 520px) {
  #hud .legend { display: none; }
  #hud .panel { left: calc(8px + var(--ge-sl)); bottom: auto; top: calc(6px + var(--ge-st)); width: 178px; grid-template-columns: 40px 1fr; gap: 8px; padding: 3px 12px 3px 3px; }
  #hud.arena .panel { left: calc(60px + var(--ge-sl)); top: calc(6px + var(--ge-st)); }
  #hud .obj { left: auto; right: calc(8px + var(--ge-sr)); top: calc(6px + var(--ge-st)); min-width: 0; max-width: 300px; padding: 6px 12px; } #hud .obj .txt { font-size: 11.5px; letter-spacing: .06em; }
  #hud .ring { width: 40px; height: 40px; } #hud .ring b { font-size: 15px; }
  #hud .mass { font-size: 21px; } #hud .mass small { font-size: 12px; }
  #hud .next { font-size: 10.5px; }
  #hud .banner { top: 24%; } #hud.arena .banner { top: max(29%, 104px); }
  #hud .banner .big { font-size: 24px; }
  #hud .banner .sub { font-size: 10.5px; letter-spacing: .14em; }
  #hud .hint { font-size: 12px; }
  #hud .toast { top: 64%; font-size: 11.5px; padding: 4px 12px; }
}
@media (prefers-reduced-motion: reduce) { #hud .ring .fill { transition: none; } }
`;

/** Circumference of the tier ring (r = 20 in a 48 viewBox). */
const RING_C = 2 * Math.PI * 20;

export interface EndStats {
  time: number;
  mass: number;
  objects: number;
  tier: number;
}

export class Hud {
  private readonly el = document.createElement('div');
  private readonly panel: HTMLElement;
  private readonly mass: HTMLElement;
  private readonly massNum: Text;
  private readonly massUnit: HTMLElement;
  private readonly ringFill: SVGCircleElement;
  private readonly tier: HTMLElement;
  private readonly next: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly gain: HTMLElement;
  private readonly objText: HTMLElement;
  private readonly objBar: HTMLElement;
  private readonly objBarWrap: HTMLElement;
  private readonly end: HTMLElement;
  private shownMass = -1;
  private shownWidth = '';
  private shownKey = '';
  private hintStage = -1;
  private objectiveKey = '';
  private endAnim: Animation | null = null;

  /** `legend` replaces the controls line (the arena has a camera toggle instead of restart). */
  constructor(legend?: string) {
    // One stylesheet per page: a Hud is built per preview and per round (rematch loops, city picker).
    if (!document.getElementById('ge-hud-css')) {
      const style = document.createElement('style');
      style.id = 'ge-hud-css';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    this.el.id = 'hud';
    this.el.innerHTML = `
      <div class="obj"><div class="label">${L('目标', 'Objective')}</div><div class="txt"></div><div class="bar"><i></i></div></div>
      <div class="panel" role="status" aria-label="${L('质量', 'Mass')}">
        <div class="ring"><svg viewBox="0 0 48 48" aria-hidden="true"><circle class="trk" cx="24" cy="24" r="20"/><circle class="fill" cx="24" cy="24" r="20" stroke-dasharray="${RING_C.toFixed(2)}" stroke-dashoffset="${RING_C.toFixed(2)}"/></svg><b class="tier">1</b></div>
        <div class="txt"><div class="mass">0.0<small>kg</small></div><div class="next"></div><div class="gain"></div></div>
      </div>
      <div class="banner"><div class="big"></div><div class="rule"></div><div class="sub"></div></div>
      <div class="hint"></div>
      <div class="toast"></div>
      <div class="end"></div>
      <div class="legend">${L('<kbd>WASD</kbd> 移动 · <kbd>空格</kbd> 冲刺<br><kbd>拖动</kbd> 视角 · <kbd>M</kbd> 声音 · <kbd>R</kbd> 重来', '<kbd>WASD</kbd> MOVE · <kbd>SPACE</kbd> DASH<br><kbd>DRAG</kbd> CAMERA · <kbd>M</kbd> SOUND · <kbd>R</kbd> RESTART')}</div>`;
    if (legend) (this.el.querySelector('.legend') as HTMLElement).innerHTML = legend;
    document.body.appendChild(this.el);
    const q = (s: string) => this.el.querySelector(s) as HTMLElement;
    this.panel = q('.panel');
    this.mass = q('.mass');
    this.massNum = this.mass.firstChild as Text;
    this.massUnit = q('.mass small');
    this.ringFill = this.el.querySelector('.ring .fill') as SVGCircleElement;
    this.tier = q('.ring .tier');
    this.next = q('.next');
    this.banner = q('.banner');
    this.hint = q('.hint');
    this.toastEl = q('.toast');
    this.gain = q('.gain');
    this.objText = q('.obj .txt');
    this.objBar = q('.obj .bar i');
    this.objBarWrap = q('.obj .bar');
    this.end = q('.end');
  }

  update(mass: number, fraction: number, tier: number, nextClass: number | null, nextMass: number | null): void {
    const rounded = mass < 100 ? Math.round(mass * 10) / 10 : Math.round(mass);
    if (rounded !== this.shownMass) {
      this.shownMass = rounded;
      this.massNum.nodeValue = formatMass(mass);
      this.massUnit.textContent = mass >= 10000 ? 't' : 'kg';
    }
    // Called every simulation tick: touch the DOM only when something visible changed
    // (rewriting innerHTML 60×/s re-parsed the panel and fed the GC for nothing).
    const width = Math.max(0, Math.min(1, fraction)).toFixed(3);
    if (width !== this.shownWidth) {
      this.shownWidth = width;
      this.ringFill.style.strokeDashoffset = (RING_C * (1 - Number(width))).toFixed(2);
    }
    const key = `${tier}|${nextClass}|${nextMass}`;
    if (key === this.shownKey) return;
    this.shownKey = key;
    this.tier.textContent = String(tier);
    const t = growthConfig.tiers[tier - 1];
    this.panel.title = `${L(`${tier} 阶`, `Tier ${tier}`)} · ${L(t.nameZh, t.name)}`;
    const nc = nextClass === null ? null : SIZE_CLASSES[nextClass];
    this.next.innerHTML = !nc ? `<em>${L('已达最大体型', 'Max size')}</em>` : `${L('下一级', 'Next')} · <em>${L(nc.labelZh, nc.label.split(' & ')[0])}</em>`;
    this.next.title = nc && nextMass !== null ? `${formatMass(nextMass)} ${nextMass >= 10000 ? 't' : 'kg'}` : '';
  }

  /** The run goal, always visible: the warehouse promise, then the tear-down progress. */
  setObjective(cls: number, partsLeft: number, partsTotal: number, won: boolean): void {
    const key = `${cls >= 7 ? 7 : cls >= 6 ? 6 : 0}|${partsLeft}|${won}`;
    if (key === this.objectiveKey) return;
    this.objectiveKey = key;
    const need = massForDiameter(SIZE_CLASSES[7].requiredPower);
    if (won) {
      this.objText.innerHTML = L('仓库已摧毁 · <em>自由漫游</em>', 'WAREHOUSE DESTROYED · <em>FREE ROAM</em>');
      this.objBarWrap.style.display = 'none';
    } else if (cls >= 6) {
      const done = partsTotal - partsLeft;
      this.objText.innerHTML = cls >= 7 ? L(`拆掉仓库 · <em>${done}/${partsTotal}</em>`, `TEAR DOWN THE WAREHOUSE · <em>${done}/${partsTotal}</em>`) : L(`扯下仓库招牌 · <em>${done}/${partsTotal}</em>`, `RIP THE SIGN OFF THE WAREHOUSE · <em>${done}/${partsTotal}</em>`);
      this.objBarWrap.style.display = 'block';
      this.objBar.style.width = `${((done / Math.max(1, partsTotal)) * 100).toFixed(1)}%`;
    } else {
      this.objText.innerHTML = L(`回收仓库 · <em>需要 ${formatMass(need)} t</em>`, `RECYCLE THE WAREHOUSE · <em>NEEDS ${formatMass(need)} t</em>`);
      this.objBarWrap.style.display = 'none';
    }
  }

  punch(amount: number): void {
    this.mass.animate([{ transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
    this.gain.textContent = `+${amount < 10 ? amount.toFixed(1) : formatMass(amount)} ${amount >= 10000 ? 't' : 'kg'}`;
    // The gain takes the "next" line's slot for a moment (inside the cluster: it never collides with
    // the power-up chips or the timer): pop in with a small overshoot, hold, fade back to "next".
    this.gain.animate(
      [
        { opacity: 0, transform: 'translateY(4px) scale(.85)', transformOrigin: 'left center' },
        { opacity: 1, transform: 'translateY(0) scale(1.1)', transformOrigin: 'left center', offset: 0.15 },
        { opacity: 1, transform: 'none', transformOrigin: 'left center', offset: 0.75 },
        { opacity: 0, transform: 'none', transformOrigin: 'left center' },
      ],
      { duration: 900, easing: 'ease-out' },
    );
    this.next.animate([{ opacity: 0 }, { opacity: 0, offset: 0.75 }, { opacity: 1 }], { duration: 900 });
  }

  /** Arena: told whenever a banner goes up, so the event line can stay out of its way. */
  onBanner: ((seconds: number, rect: DOMRect) => void) | null = null;

  showBanner(big: string, sub: string, seconds = 2.2): void {
    (this.banner.querySelector('.big') as HTMLElement).textContent = big;
    (this.banner.querySelector('.sub') as HTMLElement).textContent = sub;
    // Measured once per banner (not per frame): the arena keeps name tags and the event line off it.
    if (this.onBanner) this.onBanner(seconds, this.banner.getBoundingClientRect());
    this.banner.animate(
      [
        { opacity: 0, transform: 'translateX(-50%) scale(.9)', letterSpacing: '.3em' },
        { opacity: 1, transform: 'translateX(-50%) scale(1.03)', letterSpacing: '.08em', offset: 0.12 },
        { opacity: 1, transform: 'translateX(-50%) scale(1)', offset: 0.8 },
        { opacity: 0, transform: 'translateX(-50%) scale(1)' },
      ],
      { duration: seconds * 1000, easing: 'ease-out' },
    );
  }

  toast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 1500 });
  }

  /** Contextual onboarding (design §44): 0 = move, 1 = collect, 2 = done. */
  setHint(stage: number): void {
    if (stage === this.hintStage) return;
    this.hintStage = stage;
    if (stage === 0) this.hint.innerHTML = L('<kbd>WASD</kbd> 移动', '<kbd>WASD</kbd> MOVE');
    else if (stage === 1) this.hint.innerHTML = L('滚进发光的废料', 'ROLL INTO THE GLOWING SCRAP');
    this.hint.style.opacity = stage >= 2 ? '0' : '1';
  }

  showEnd(s: EndStats): void {
    const mins = Math.floor(s.time / 60);
    const secs = Math.floor(s.time % 60).toString().padStart(2, '0');
    this.end.innerHTML = `
      <h2>${L('废料城回收完毕', 'SCRAP CITY RECYCLED')}</h2>
      <div class="sub">${L('仓库没了', 'THE WAREHOUSE IS GONE')}</div>
      <div class="stats">
        <div><b>${mins}:${secs}</b><span>${L('用时', 'TIME')}</span></div>
        <div><b>${formatMass(s.mass)}</b><span>${s.mass >= 10000 ? L('吨', 'TONNES') : 'KG'}</span></div>
        <div><b>${s.objects}</b><span>${L('物件', 'OBJECTS')}</span></div>
        <div><b>${s.tier}</b><span>${L('阶', 'TIER')}</span></div>
      </div>
      <div class="keys">${L('<kbd>R</kbd> 再玩一次 · 继续滚动探索', '<kbd>R</kbd> PLAY AGAIN · KEEP ROLLING TO EXPLORE')}</div>`;
    this.endAnim?.cancel();
    this.endAnim = this.end.animate(
      [
        { opacity: 0, transform: 'translate(-50%, -46%)' },
        { opacity: 1, transform: 'translate(-50%, -50%)', offset: 0.06 },
        { opacity: 1, transform: 'translate(-50%, -50%)', offset: 0.9 },
        { opacity: 0, transform: 'translate(-50%, -50%)' },
      ],
      { duration: 9000, easing: 'ease-out', delay: 1200, fill: 'forwards' },
    );
  }

  /** Arena mode: the story objective card is replaced by the arena scoreboard. */
  hideObjective(): void {
    (this.el.querySelector('.obj') as HTMLElement).style.display = 'none';
    // Arena layout: growth cluster top-left (beside the ⏸ menu), banners below the timer column.
    this.el.classList.add('arena');
  }

  dispose(): void {
    this.el.remove();
  }

  hideEnd(): void {
    this.endAnim?.cancel();
    this.endAnim = null;
    this.end.style.opacity = '0';
  }
}

/** kg below 10 t (1 decimal under 100 kg), tonnes above. */
function formatMass(kg: number): string {
  if (kg < 100) return (Math.round(kg * 10) / 10).toFixed(1);
  if (kg < 10000) return Math.round(kg).toLocaleString('en-US');
  return (kg / 1000).toFixed(kg < 100000 ? 1 : 0);
}
