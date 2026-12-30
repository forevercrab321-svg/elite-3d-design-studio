/** The steering-sensitivity slider, shared by the home settings, the lobby settings and the pause card. */
import { L } from '../i18n';
import { STEER_MAX, STEER_MIN, loadSettings, saveSettings } from '../settings';

/** Fills `host` with a range input and its percentage; every move is saved and felt at once. */
export function mountSteerSlider(host: HTMLElement): void {
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(Math.round(STEER_MIN * 100));
  input.max = String(Math.round(STEER_MAX * 100));
  input.step = '10';
  input.value = String(Math.round(loadSettings().steer * 100));
  input.dataset.k = 'steer';
  input.setAttribute('aria-label', L('转向灵敏度', 'Steering sensitivity'));
  const out = document.createElement('span');
  const show = () => (out.textContent = `${input.value}%`);
  show();
  input.oninput = () => {
    show();
    saveSettings({ steer: Number(input.value) / 100 });
  };
  host.append(input, out);
}
