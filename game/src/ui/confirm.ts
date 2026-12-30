/**
 * A small two-button confirm card (native apps: Android back button → "Leave the round?" /
 * "Quit the game?"). One at a time; the back button closes it again (closeConfirm()).
 * Buttons are 48 px tall (tap targets ≥ 44 px) and the card stays inside the safe area.
 */
import { GE_TOKENS } from '../arena/uiTokens';

const CSS = `
.ge-confirm { ${GE_TOKENS} position: fixed; inset: 0; z-index: 2147482000; display: flex; align-items: center; justify-content: center;
  padding: calc(16px + var(--ge-st)) calc(16px + var(--ge-sr)) calc(16px + var(--ge-sb)) calc(16px + var(--ge-sl)); background: rgba(8,9,10,.62);
  font: 600 var(--ge-fs-md)/1.45 system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif; color: var(--ge-ink); }
.ge-confirm .card { width: min(380px, 100%); padding: 18px 20px 16px; border-radius: var(--ge-r3); background: rgba(20,21,23,.97); box-shadow: 0 24px 60px rgba(0,0,0,.5); }
.ge-confirm h3 { margin: 0 0 6px; font-size: 18px; font-weight: 900; letter-spacing: .04em; }
.ge-confirm p { margin: 0 0 14px; color: var(--ge-muted); font-size: var(--ge-fs-sm); }
.ge-confirm .extra { display: grid; grid-template-columns: auto minmax(0, 1fr) 44px; align-items: center; gap: 12px; margin: 0 0 12px; font-size: var(--ge-fs-sm); }
.ge-confirm .extra input { width: 100%; height: 44px; margin: 0; accent-color: var(--ge-accent); }
.ge-confirm .extra span { text-align: right; font-variant-numeric: tabular-nums; }
.ge-confirm .row { display: flex; gap: 10px; }
.ge-confirm button { flex: 1; min-height: 48px; border: 0; border-radius: var(--ge-r2); font: 800 15px system-ui, -apple-system, 'PingFang SC', sans-serif; }
.ge-confirm .no { background: rgba(255,255,255,.1); color: var(--ge-ink); }
.ge-confirm .yes { background: var(--ge-accent); color: var(--ge-accent-ink); }
.ge-confirm .yes.danger { background: #e5483b; color: #fff; }
.ge-confirm button:disabled { opacity: .45; }
.ge-confirm .busy { display: inline-block; width: 14px; height: 14px; margin-right: 8px; vertical-align: -2px; border-radius: 50%; border: 2px solid rgba(255,255,255,.25); border-top-color: var(--ge-accent); animation: ge-spin .8s linear infinite; }
@keyframes ge-spin { to { transform: rotate(360deg); } }`;

let current: { el: HTMLElement; done: (ok: boolean) => void } | null = null;

export interface ConfirmText {
  title: string;
  body?: string;
  yes: string;
  no: string;
  /** A destructive "yes" (red). */
  danger?: boolean;
  /** "yes" answers only after this long (ms): a double tap meant for the previous card cannot confirm this one. */
  armMs?: number;
  /** Fills an extra row between the text and the buttons (the pause card's steering slider). */
  extra?: { label: string; mount: (host: HTMLElement) => void };
}

/** Shows the card; resolves true for "yes". A second call while one is open answers the first with false. */
function ensureCss(): void {
  if (document.getElementById('ge-confirm-css')) return;
  const style = document.createElement('style');
  style.id = 'ge-confirm-css';
  style.textContent = CSS;
  document.head.appendChild(style);
}

export function confirmDialog(t: ConfirmText): Promise<boolean> {
  closeConfirm();
  ensureCss();
  const el = document.createElement('div');
  el.className = 'ge-confirm';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-label', t.title);
  el.innerHTML = `<div class="card"><h3></h3>${t.body ? '<p></p>' : ''}${t.extra ? '<div class="extra"><b></b></div>' : ''}<div class="row"><button type="button" class="no"></button><button type="button" class="yes"></button></div></div>`;
  (el.querySelector('h3') as HTMLElement).textContent = t.title;
  if (t.body) (el.querySelector('p') as HTMLElement).textContent = t.body;
  if (t.extra) {
    const host = el.querySelector('.extra') as HTMLElement;
    (host.querySelector('b') as HTMLElement).textContent = t.extra.label;
    t.extra.mount(host);
  }
  (el.querySelector('.no') as HTMLElement).textContent = t.no;
  const yes = el.querySelector('.yes') as HTMLButtonElement;
  yes.textContent = t.yes;
  if (t.danger) yes.classList.add('danger');
  if (t.armMs) {
    yes.disabled = true;
    window.setTimeout(() => (yes.disabled = false), t.armMs);
  }
  return new Promise<boolean>((resolve) => {
    const done = (ok: boolean): void => {
      if (current?.el !== el) return;
      current = null;
      el.remove();
      resolve(ok);
    };
    current = { el, done };
    (el.querySelector('.no') as HTMLElement).onclick = () => done(false);
    yes.onclick = () => !yes.disabled && done(true);
    el.addEventListener('click', (e) => {
      if (e.target === el) done(false);
    });
    document.body.appendChild(el);
  });
}

/** Closes an open confirm card as "no". Returns whether one was open. */
export function closeConfirm(): boolean {
  if (!current) return false;
  current.done(false);
  return true;
}

export interface StatusCard {
  /** Replace the text; with `button`, show one button and resolve once it is tapped (the card closes). */
  update(t: { title: string; body?: string; button?: string }): Promise<void>;
  close(): void;
}

/**
 * A card that cannot be dismissed (no backdrop tap, not closed by closeConfirm / the back button)
 * while work is in progress (Settings → Delete my data: "Deleting…"), then shows the outcome.
 */
export function statusCard(t: { title: string; body?: string }): StatusCard {
  closeConfirm();
  ensureCss();
  const el = document.createElement('div');
  el.className = 'ge-confirm ge-status';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-busy', 'true');
  el.innerHTML = '<div class="card"><h3></h3><p></p><div class="row" hidden><button type="button" class="yes"></button></div></div>';
  const h = el.querySelector('h3') as HTMLElement;
  const p = el.querySelector('p') as HTMLElement;
  const row = el.querySelector('.row') as HTMLElement;
  const btn = el.querySelector('button') as HTMLButtonElement;
  const set = (x: { title: string; body?: string }, busy: boolean): void => {
    h.textContent = x.title;
    if (busy) h.insertAdjacentHTML('afterbegin', '<span class="busy" aria-hidden="true"></span>');
    p.textContent = x.body ?? '';
    p.hidden = !x.body;
    el.setAttribute('aria-label', x.title);
    el.setAttribute('aria-busy', String(busy));
  };
  set(t, true);
  document.body.appendChild(el);
  return {
    update(x) {
      set(x, false);
      if (!x.button) return Promise.resolve();
      btn.textContent = x.button;
      row.hidden = false;
      return new Promise<void>((resolve) => {
        btn.onclick = () => {
          el.remove();
          resolve();
        };
      });
    },
    close: () => el.remove(),
  };
}
