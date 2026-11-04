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
.ge-confirm .row { display: flex; gap: 10px; }
.ge-confirm button { flex: 1; min-height: 48px; border: 0; border-radius: var(--ge-r2); font: 800 15px system-ui, -apple-system, 'PingFang SC', sans-serif; }
.ge-confirm .no { background: rgba(255,255,255,.1); color: var(--ge-ink); }
.ge-confirm .yes { background: var(--ge-accent); color: var(--ge-accent-ink); }`;

let current: { el: HTMLElement; done: (ok: boolean) => void } | null = null;

export interface ConfirmText {
  title: string;
  body?: string;
  yes: string;
  no: string;
}

/** Shows the card; resolves true for "yes". A second call while one is open answers the first with false. */
export function confirmDialog(t: ConfirmText): Promise<boolean> {
  closeConfirm();
  if (!document.getElementById('ge-confirm-css')) {
    const style = document.createElement('style');
    style.id = 'ge-confirm-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const el = document.createElement('div');
  el.className = 'ge-confirm';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-label', t.title);
  el.innerHTML = `<div class="card"><h3></h3>${t.body ? '<p></p>' : ''}<div class="row"><button type="button" class="no"></button><button type="button" class="yes"></button></div></div>`;
  (el.querySelector('h3') as HTMLElement).textContent = t.title;
  if (t.body) (el.querySelector('p') as HTMLElement).textContent = t.body;
  (el.querySelector('.no') as HTMLElement).textContent = t.no;
  (el.querySelector('.yes') as HTMLElement).textContent = t.yes;
  return new Promise<boolean>((resolve) => {
    const done = (ok: boolean): void => {
      if (current?.el !== el) return;
      current = null;
      el.remove();
      resolve(ok);
    };
    current = { el, done };
    (el.querySelector('.no') as HTMLElement).onclick = () => done(false);
    (el.querySelector('.yes') as HTMLElement).onclick = () => done(true);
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
