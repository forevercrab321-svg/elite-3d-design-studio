import { L } from '../i18n';
import { movementConfig } from '../config/growth';

const S = movementConfig.stick;
/**
 * Keyboard + mouse + touch → intents (design §05). On touch screens the left 45 % is a
 * floating joystick (it appears where the thumb lands; dead zone, response curve and a base
 * that follows a thumb sliding past the rim), the rest of the screen turns the camera, and a
 * DASH button with a cooldown ring sits bottom-right. Gameplay reads intents only, so the
 * playtest bot can drive the same code path by writing `override`.
 */
export interface Intents {
  forward: number; // −1..1, camera-relative (or throttle when `tank`)
  right: number; // −1..1, camera-relative (or steering when `tank`)
  dash: boolean;
  restart: boolean;
  /** Keyboard driving: forward = throttle/reverse, right = steering. Unset = a direction to drive towards. */
  tank?: boolean;
  /** The touch joystick is held (its direction is latched to the camera it was pushed in). */
  stick?: boolean;
}

/** Input types that take typed text (a checkbox/range/button does not). */
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'date', 'datetime-local', 'month', 'time', 'week']);

/**
 * True when a key event is aimed at a field the player is typing into (nickname, chat, …):
 * text-like `<input>`, `<textarea>`, `<select>` or any contenteditable element. Keyboard
 * shortcuts and game intents must ignore such events and must not preventDefault them.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(target.type);
}

let typingGuardInstalled = false;
/**
 * Global guard for every `window` keydown shortcut in the app (mute M, emotes 1–6/H, camera V,
 * game intents): a keydown that starts in a text field stops at `document` during the bubble
 * phase, after the field's own handlers ran and without preventDefault, so the character is
 * typed and no window-level shortcut sees it. Escape still bubbles so panels can close.
 */
export function installTypingGuard(): void {
  if (typingGuardInstalled) return;
  typingGuardInstalled = true;
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' && isTypingTarget(e.target)) e.stopPropagation();
  });
}

export class Input {
  private readonly keys = new Set<string>();
  /** Last device that steered: keyboard drives car-style, the touch stick drives towards a direction. */
  private device: 'keys' | 'touch' = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  private dashLatch = false;
  private restartLatch = false;
  /** When set (playtest bot), replaces keyboard intents. */
  override: Intents | null = null;
  onDrag: ((dx: number, dy: number) => void) | null = null;
  lastInputTime = -1;
  /** Touch joystick output after dead zone + curve (screen space, −1..1, up = −y), its pointer and base. */
  private stick = { x: 0, y: 0, id: -1, ox: 0, oy: 0 };
  private stickEl: HTMLElement | null = null;
  private knobEl: HTMLElement | null = null;
  private hintEl: HTMLElement | null = null;
  private dashEl: HTMLButtonElement | null = null;
  /** Camera-drag pointer (right side, or the mouse). */
  private dragId = -1;
  /** A round is running with a living local machine (set by the game each step): shows the idle hint. */
  private active = false;
  /** True once a mode reports round state through setActive (the arena; story mode never does). */
  private gated = false;
  /** The joystick has been used this session: the idle hint ring is no longer needed. */
  private stickUsed = false;
  private dashCharge = 1;

  constructor(target: HTMLElement) {
    installTypingGuard();
    addEventListener('keydown', (e) => {
      if (isTypingTarget(e.target)) return; // typing a name: no intents, no preventDefault
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) {
        if (e.code === 'Space') this.dashLatch = true;
        if (e.code === 'KeyR') this.restartLatch = true;
      }
      this.keys.add(e.code);
      if (/^(Key[WASD]|Arrow)/.test(e.code)) this.device = 'keys';
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    // Losing focus (app switch, notification, call) must never leave a key, the stick or a drag held.
    addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
    // Focusing a text field mid-move must not leave a key stuck down (its keyup is still seen).
    addEventListener('focusin', (e) => {
      if (isTypingTarget(e.target)) this.keys.clear();
    });
    let lx = 0;
    let ly = 0;
    target.addEventListener('pointerdown', (e) => {
      try {
        target.setPointerCapture(e.pointerId);
      } catch {
        /* the pointer may already be gone */
      }
      // In the arena (which reports setActive) no stick while dead / spectating / between rounds.
      if (e.pointerType === 'touch' && e.clientX < innerWidth * S.zone && this.stick.id < 0 && (this.active || !this.gated)) {
        this.ensureTouchUi();
        // Keep the whole ring inside the safe area: a thumb landing in the notch zone gets its base
        // nudged inwards (the offset reads as a small push towards the edge, which is what it means).
        const R = S.radius;
        const safe = this.safeInsets();
        const ox = Math.max(safe.l + R, Math.min(innerWidth - safe.r - R, e.clientX));
        const oy = Math.max(safe.t + R, Math.min(innerHeight - safe.b - R, e.clientY));
        this.stick = { x: 0, y: 0, id: e.pointerId, ox, oy };
        this.device = 'touch';
        this.stickUsed = true;
        this.moveStick(e.clientX, e.clientY);
        this.syncHint();
        return;
      }
      if (this.dragId >= 0) return; // one camera-drag finger at a time
      this.dragId = e.pointerId;
      lx = e.clientX;
      ly = e.clientY;
    });
    target.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stick.id) {
        this.moveStick(e.clientX, e.clientY);
        return;
      }
      if (e.pointerId !== this.dragId) return;
      this.onDrag?.(e.clientX - lx, e.clientY - ly);
      lx = e.clientX;
      ly = e.clientY;
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.stick.id) this.releaseStick();
      else if (e.pointerId === this.dragId) this.dragId = -1;
    };
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
    target.addEventListener('lostpointercapture', up);
    if (matchMedia('(pointer: coarse)').matches) this.ensureTouchUi();
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    // iOS: claim the touch, or a held stick starts the system long press (text selection, loupe,
    // Copy / Look Up menu). Pointer events still fire. Between rounds the browser keeps its default.
    target.addEventListener('touchstart', (e) => {
      if (e.cancelable && (this.active || !this.gated)) e.preventDefault();
    }, { passive: false });
  }

  /**
   * The finger at (cx, cy): dead zone, then a curve from the dead zone to the saturation radius
   * (a comfortable ~42 px throw is already full speed; small throws crawl), direction from the raw
   * vector. A thumb sliding past the rim drags the base along, so reversing never needs a long
   * trip back across the old centre.
   */
  private moveStick(cx: number, cy: number): void {
    const R = S.radius;
    let dx = cx - this.stick.ox;
    let dy = cy - this.stick.oy;
    let d = Math.hypot(dx, dy);
    if (d > R) {
      this.stick.ox = cx - (dx / d) * R;
      this.stick.oy = cy - (dy / d) * R;
      dx = (dx / d) * R;
      dy = (dy / d) * R;
      d = R;
    }
    const m = Math.min(1, d / R);
    const out = m <= S.deadZone ? 0 : Math.pow(Math.min(1, (m - S.deadZone) / (S.saturation - S.deadZone)), S.curve);
    this.stick.x = out ? (dx / (d || 1)) * out : 0;
    this.stick.y = out ? (dy / (d || 1)) * out : 0;
    if (!this.stickEl || !this.knobEl) return;
    this.stickEl.style.left = `${this.stick.ox}px`;
    this.stickEl.style.top = `${this.stick.oy}px`;
    this.stickEl.classList.add('on');
    this.knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  private releaseStick(): void {
    this.stick = { x: 0, y: 0, id: -1, ox: 0, oy: 0 };
    this.stickEl?.classList.remove('on');
  }

  /** Drop every held control: keys, joystick, camera drag, a pressed DASH. */
  private releaseAll(): void {
    this.keys.clear();
    this.releaseStick();
    this.dragId = -1;
    this.dashEl?.classList.remove('down');
  }

  /** Safe-area insets in CSS px (the notch / home indicator), read from env() through a probe element. */
  private safeInsets(): { l: number; r: number; t: number; b: number } {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(el);
    const cs = getComputedStyle(el);
    const r = { l: parseFloat(cs.paddingLeft) || 0, r: parseFloat(cs.paddingRight) || 0, t: parseFloat(cs.paddingTop) || 0, b: parseFloat(cs.paddingBottom) || 0 };
    el.remove();
    return r;
  }

  /** Joystick ring, idle hint and DASH button, created on first touch (or on touch-first devices). */
  private ensureTouchUi(): void {
    if (this.stickEl) return;
    const R = S.radius;
    const css = document.createElement('style');
    css.textContent = `.ge-stick{position:fixed;left:0;top:0;width:${R * 2}px;height:${R * 2}px;margin:${-R}px 0 0 ${-R}px;border-radius:50%;border:2px solid rgba(255,255,255,.32);background:radial-gradient(circle,rgba(14,16,20,.18) 0 ${Math.round(S.deadZone * 100)}%,rgba(14,16,20,.32) 70%);box-shadow:0 0 0 1px rgba(0,0,0,.18);pointer-events:none;opacity:0;transition:opacity .18s ease-out;z-index:20}
.ge-stick.on{opacity:1;transition-duration:.05s}
.ge-knob{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#ffc56e,#ffb347 60%,#e8952c);box-shadow:0 2px 8px rgba(0,0,0,.35)}
.ge-hint{position:fixed;left:calc(${R + 64}px + env(safe-area-inset-left));bottom:calc(${R + 28}px + env(safe-area-inset-bottom));width:${R * 2}px;height:${R * 2}px;margin:0 0 ${-R}px ${-R}px;border-radius:50%;border:2px dashed rgba(255,255,255,.28);pointer-events:none;z-index:19;display:grid;place-items:center;opacity:0;transition:opacity .4s}
.ge-hint.on{opacity:1;animation:ge-hint 1.8s ease-in-out infinite}
.ge-hint::after{content:'';width:22px;height:22px;border-radius:50%;background:rgba(255,179,71,.45)}
@keyframes ge-hint{50%{transform:scale(1.06);border-color:rgba(255,179,71,.45)}}
.ge-dash{--cd:1;position:fixed;right:calc(22px + env(safe-area-inset-right));bottom:calc(20px + env(safe-area-inset-bottom));width:96px;height:96px;border-radius:50%;border:0;padding:0;background:conic-gradient(#ffb347 calc(var(--cd) * 360deg),rgba(255,255,255,.16) 0);color:#16181a;font:900 15px system-ui,sans-serif;letter-spacing:.08em;z-index:20;touch-action:none;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;transition:transform .08s ease-out,filter .15s;box-shadow:0 4px 14px rgba(0,0,0,.35)}
.ge-dash::before{content:'';position:absolute;inset:6px;border-radius:50%;background:rgba(255,179,71,.96);z-index:-1;transition:background .15s}
.ge-dash{isolation:isolate}
.ge-dash.cool{color:rgba(255,255,255,.75)}
.ge-dash.cool::before{background:rgb(24,26,30)}
.ge-dash.down{transform:scale(.88);filter:brightness(1.15)}
.ge-dash.ready{animation:ge-ready .3s ease-out}
@keyframes ge-ready{40%{transform:scale(1.08)}}
@media (pointer:fine){.ge-dash,.ge-hint{display:none}}`;
    document.head.appendChild(css);
    this.stickEl = document.createElement('div');
    this.stickEl.className = 'ge-stick';
    this.knobEl = document.createElement('div');
    this.knobEl.className = 'ge-knob';
    this.stickEl.appendChild(this.knobEl);
    document.body.appendChild(this.stickEl);
    this.hintEl = document.createElement('div');
    this.hintEl.className = 'ge-hint';
    this.hintEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.hintEl);
    const dash = document.createElement('button');
    this.dashEl = dash;
    dash.className = 'ge-dash';
    dash.type = 'button';
    dash.textContent = L('冲刺', 'DASH');
    dash.setAttribute('aria-label', 'Dash');
    // Its own pointer: the stick (another finger) keeps working while DASH is held or tapped.
    dash.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.dashLatch = true;
      dash.classList.add('down');
      try {
        dash.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    });
    const lift = () => dash.classList.remove('down');
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) dash.addEventListener(ev, lift);
    document.body.appendChild(dash);
    this.syncHint();
  }

  private syncHint(): void {
    this.hintEl?.classList.toggle('on', this.active && !this.stickUsed && this.device === 'touch');
  }

  /** The game reports whether a round is live for the local machine (shows the first-touch hint). */
  setActive(on: boolean): void {
    this.gated = true;
    if (on === this.active) return;
    this.active = on;
    if (!on) {
      this.releaseStick();
      this.setDashCharge(1); // death, round end, spectate: no stale cooldown ring into the next round
    }
    this.syncHint();
  }

  /** Dash readiness 0..1 (1 = ready): drawn as the ring on the DASH button. */
  setDashCharge(f: number): void {
    const v = Math.max(0, Math.min(1, f));
    if (Math.abs(v - this.dashCharge) < 0.01 && (v < 1) === (this.dashCharge < 1)) return;
    const was = this.dashCharge;
    this.dashCharge = v;
    const el = this.dashEl;
    if (!el) return;
    el.style.setProperty('--cd', v.toFixed(3));
    el.classList.toggle('cool', v < 1);
    if (v >= 1 && was < 1) {
      el.classList.remove('ready');
      void el.offsetWidth; // restart the "ready" pop
      el.classList.add('ready');
    }
  }

  read(): Intents {
    if (this.override) return this.override;
    const k = (a: string, b: string) => this.keys.has(a) || this.keys.has(b);
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const intents: Intents = {
      forward: clamp((k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0) - this.stick.y),
      right: clamp((k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0) + this.stick.x),
      dash: this.dashLatch,
      restart: this.restartLatch,
      tank: this.device === 'keys',
      stick: this.stick.id >= 0,
    };
    this.dashLatch = false;
    this.restartLatch = false;
    return intents;
  }
}
