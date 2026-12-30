import { GIFT_LABEL, HATS, HORNS, SKINS, type GiftRule, type HornSound, type PatternId } from '../config/cosmetics';

/** Shop swatches for painted liveries (the shell colour is white under the pattern). */
const LIVERY_SWATCH: Record<PatternId, string> = {
  flames: 'linear-gradient(160deg,#141418 30%,#e2261d 55%,#ff7a1a 70%,#ffd33b)',
  lava: 'radial-gradient(circle at 40% 40%,#ff8a1a,#7a1a08 45%,#26201d 70%)',
  galaxy: 'radial-gradient(circle at 35% 35%,#a050e0,#2a1a6a 50%,#140c2e 75%)',
};
import { L, lang, setLang } from '../i18n';
import { loadSettings, saveSettings } from '../settings';
import { mountSteerSlider } from '../ui/steerSlider';
import { buy, equip, owns, progress } from './progress';
import { channels, copyText, isPhone, openOut, qrSvg, type ShareChannel } from './share';

/**
 * Lobby modal panels: the cosmetics SHOP (coins → skins, hats and horns, looks only; friend gifts) and SETTINGS
 * (volumes, language, legal links). Rendered inside #arena so they share its styles.
 */
const CSS = `
#arena .panel { position: absolute; inset: 0; display: grid; place-items: center; padding: calc(16px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) calc(16px + env(safe-area-inset-bottom)) calc(16px + env(safe-area-inset-left)); background: rgba(8,9,10,.6); pointer-events: auto; z-index: 3; }
#arena .panel .card { width: min(720px, 100%); max-height: 92vh; overflow-y: auto; box-sizing: border-box; padding: 20px 22px; border-radius: 16px; background: rgba(20,21,23,.96); border: 1px solid rgba(255,255,255,.12); box-shadow: 0 30px 80px rgba(0,0,0,.5); animation: ge-rise .18s ease-out; }
#arena .panel .hd { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
#arena .panel h2 { margin: 0; font-size: 22px; font-weight: 900; letter-spacing: .08em; }
#arena .panel .x { border: 0; background: rgba(255,255,255,.08); color: inherit; border-radius: 50%; width: 44px; height: 44px; font-size: 18px; flex-shrink: 0; }
#arena .panel .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; margin-bottom: 18px; }
#arena .panel .item { display: grid; gap: 6px; justify-items: center; text-align: center; border: 1px solid rgba(255,255,255,.08); background: rgba(255,255,255,.04); color: inherit; border-radius: 12px; padding: 12px 10px; }
#arena .panel .item[aria-pressed="true"] { border-color: #ffb347; background: rgba(255,179,71,.12); }
#arena .panel .item .sw { width: 46px; height: 46px; border-radius: 12px; box-shadow: inset 0 -8px 0 rgba(0,0,0,.25); }
#arena .panel .item .sw { display: grid; place-items: center; }
#arena .panel .item .swi { font-size: 24px; line-height: 1; filter: drop-shadow(0 1px 2px rgba(0,0,0,.45)); }
#arena .panel .item .ic { font-size: 30px; line-height: 46px; }
#arena .panel .item .nm { font-weight: 800; font-size: 13px; }
#arena .panel .item .pr { font-size: 12px; font-weight: 800; }
#arena .panel .item .pr.own { color: #8be07a; }
#arena .panel .item.poor .pr { opacity: .5; }
#arena .panel .item .pr.gift { color: #ff9ad5; font-size: 10.5px; line-height: 1.35; }
#arena .panel .gifts { font-size: 12px; line-height: 1.6; padding: 10px 12px; margin-bottom: 14px; border-radius: 12px; background: rgba(255,126,182,.12); border: 1px solid rgba(255,126,182,.35); }
#arena .panel .gifts .btn { margin-left: 8px; padding: 7px 12px; font-size: 12px; }
#arena .panel .note { font-size: 11.5px; opacity: .78; line-height: 1.6; }
#arena .panel .set { display: grid; grid-template-columns: 110px 1fr 44px; gap: 12px; align-items: center; margin-bottom: 14px; font-size: 13px; font-weight: 700; }
#arena .panel .set input[type=range] { width: 100%; height: 44px; margin: 0; accent-color: #ffb347; pointer-events: auto; }
#arena .panel .set output.nick { display: flex; align-items: center; min-width: 0; min-height: 44px; box-sizing: border-box; padding: 6px 12px; border-radius: 10px; background: rgba(255,255,255,.06); font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#arena .panel .set .roll { min-width: 44px; min-height: 44px; padding: 0; pointer-events: auto; }
#arena .panel .del { margin-top: 16px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,.1); }
#arena .panel .btn.danger { min-height: 44px; background: rgba(229,72,59,.16); color: #ff9a8d; box-shadow: inset 0 0 0 1px rgba(255,138,122,.35); pointer-events: auto; }
#arena .panel .set input.nick { width: 100%; min-width: 0; min-height: 44px; box-sizing: border-box; font: inherit; font-size: 14px; color: inherit; padding: 6px 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,.18); background: rgba(0,0,0,.3); pointer-events: auto; }
#arena .panel .h { font-size: 12.5px; font-weight: 800; letter-spacing: .14em; color: rgba(242,239,232,.78); margin: 2px 2px 10px; }
#arena .panel .langs { display: flex; gap: 8px; }
#arena .panel .links { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 18px; font-size: 12px; }
#arena .panel .links a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; min-width: 44px; color: #ffb347; }
#arena .panel .share-sys { width: 100%; margin-bottom: 12px; padding: 14px; font-size: 15px; }
#arena .panel .apps { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 10px; margin-bottom: 14px; }
#arena .panel .app { display: grid; justify-items: center; gap: 6px; border: 0; border-radius: 14px; padding: 12px 6px; color: #fff; font-weight: 800; font-size: 12px; }
#arena .panel .app i { font-style: normal; font-size: 24px; line-height: 1; }
#arena .panel .linkrow { display: flex; gap: 8px; align-items: center; margin-bottom: 10px; }
#arena .panel .linkrow input { flex: 1; min-width: 0; font: inherit; font-size: 12px; padding: 9px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,.15); background: rgba(0,0,0,.35); color: inherit; }
#arena .panel .qr { display: grid; justify-items: center; gap: 8px; margin: 4px 0 14px; font-size: 12px; }
#arena .panel .qr svg { width: 180px; height: 180px; background: #fff; border-radius: 10px; }
#arena .panel .tip { min-height: 18px; font-size: 12px; font-weight: 700; color: #8be07a; margin-bottom: 8px; }
@media (pointer: coarse) and (orientation: landscape), (max-height: 520px) {
  #arena .panel .card { padding: 12px 14px; } #arena .panel .grid { grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; margin-bottom: 10px; }
  #arena .panel .item { padding: 8px 6px; } #arena .panel .item .sw { width: 34px; height: 34px; } #arena .panel .item .swi { font-size: 18px; } #arena .panel .item .ic { font-size: 22px; line-height: 34px; }
}
`;

const HORN_ICON: Record<HornSound, string> = { clown: '🤡', duck: '🦆', bike: '🔔', trombone: '🎺', air: '📯' };
/** Legal pages ship in public/legal (same base as the game build). */
const LEGAL = `${import.meta.env.BASE_URL}legal/`;
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

export interface PanelHooks {
  /** Equipped cosmetics changed: publish them for the next round. */
  equipped(skin: string, horn: string, hat: string): void;
  /** The link to share (room invite, or the game) and the message that goes with it. */
  invite(): Promise<{ url: string; text: string }>;
  /** Portal builds (CrazyGames/Poki) forbid outbound links and cross-promotion: copy + system share only. */
  externalLinks: boolean;
  /** A share went out on `channel` (unlocks the share gift, analytics). */
  shared(channel: ShareChannel): void;
  previewHorn(horn: HornSound): void;
  volumes(music: number, sfx: number): void;
  /** Coins changed (the lobby shows the balance). */
  changed(): void;
  /** The player's nickname (auto-generated; editing it is optional and lives in settings). */
  nickname?: { get(): string; set(name: string): string; reroll?(): string; locked?: boolean };
  /** Settings → "Delete my data" (absent: no such row, e.g. on portals). */
  deleteData?: () => void;
}

export class ArenaPanels {
  private readonly el = document.createElement('div');

  constructor(
    host: HTMLElement,
    private readonly hooks: PanelHooks,
  ) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.el.className = 'panel';
    this.el.hidden = true;
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close();
    });
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.el.hidden) this.close();
    });
    host.appendChild(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  close(): void {
    this.el.hidden = true;
    this.el.innerHTML = '';
  }

  showShop(): void {
    const p = progress();
    const nm = (x: { name: string; nameZh: string }) => L(x.nameZh, x.name);
    const price = (id: string, cost: number, gift?: GiftRule) =>
      owns(id) ? `<span class="pr own">${L('已拥有', 'Owned')}</span>` : gift ? `<span class="pr gift">${L(...GIFT_LABEL[gift])}</span>` : `<span class="pr coins">◎ ${cost.toLocaleString('en-US')}</span>`;
    const poor = (id: string, cost: number, gift?: GiftRule) => (!owns(id) && (gift || p.coins < cost) ? ' poor' : '');
    const skins = SKINS.map((s) => {
      const sw = s.shell === null ? 'linear-gradient(135deg,#e8781a,#2f6fb8)' : s.pattern ? LIVERY_SWATCH[s.pattern] : hex(s.shell);
      const glow = s.glow !== undefined ? `, 0 0 0 3px ${hex(s.glow)}` : '';
      // Body kits and liveries show their emoji on the colour swatch: they change the machine's shape or paint.
      const ic = s.icon ? `<span class="swi">${s.icon}</span>` : '';
      return `<button class="item${poor(s.id, s.price, s.gift)}" data-id="${s.id}" data-gift="${s.gift ?? ''}" aria-pressed="${p.skin === s.id}"><i class="sw" style="background:${sw};box-shadow:inset 0 -8px 0 rgba(0,0,0,.25)${glow}">${ic}</i><span class="nm">${nm(s)}</span>${price(s.id, s.price, s.gift)}</button>`;
    }).join('');
    const horns = HORNS.map(
      (h) => `<button class="item${poor(h.id, h.price, h.gift)}" data-id="${h.id}" data-horn="1" aria-pressed="${p.horn === h.id}"><span class="ic">${HORN_ICON[h.id]}</span><span class="nm">${nm(h)}</span>${price(h.id, h.price)}</button>`,
    ).join('');
    const hats = HATS.map(
      (h) => `<button class="item${poor(h.id, h.price, h.gift)}" data-id="${h.id}" data-gift="${h.gift ?? ''}" aria-pressed="${p.hat === h.id}"><span class="ic">${h.icon}</span><span class="nm">${nm(h)}</span>${price(h.id, h.price, h.gift)}</button>`,
    ).join('');
    this.el.innerHTML = `<div class="card" role="dialog" aria-label="${L('商店', 'Shop')}">
      <div class="hd"><h2>🛒 ${L('商店', 'SHOP')}</h2><span class="chip coins">◎ ${p.coins.toLocaleString('en-US')}</span><button class="x" aria-label="${L('关闭', 'Close')}">✕</button></div>
      <div class="gifts">🎁 ${L('邀请好友一起玩，免费领取限定外观：分享链接送派对帽，和好友打完一局送「好友限定」涂装，4 人好友局送皇冠。', 'Invite friends for free exclusive looks: share your link for the Party Hat, finish a match with a friend for the Best Buddies skin, and a squad of 4 earns the Crown.')} <button class="btn primary" data-share="1">${L('分享邀请链接', 'Share invite link')}</button></div>
      <div class="h">${L('车身涂装', 'SKINS')}</div><div class="grid">${skins}</div>
      <div class="h">${L('帽子装饰', 'HATS')}</div><div class="grid">${hats}</div>
      <div class="h">${L('喇叭（按 H 或 📯）', 'HORNS (press H or 📯)')}</div><div class="grid">${horns}</div>
      <div class="note">${L('外观只改变样子和声音，不影响任何属性。金币靠比赛获得：名次越高、吞掉的对手越多，金币越多。', 'Cosmetics change looks and sounds only — never stats. Earn coins in matches: better rank and more rivals eaten pay more.')}</div>
    </div>`;
    this.el.hidden = false;
    (this.el.querySelector('.x') as HTMLButtonElement).onclick = () => this.close();
    (this.el.querySelector('[data-share]') as HTMLButtonElement).onclick = () => void this.showShare();
    this.el.querySelectorAll<HTMLButtonElement>('.item').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.id!;
        const isHorn = b.dataset.horn === '1';
        if (isHorn) this.hooks.previewHorn(id as HornSound);
        if (!owns(id) && b.dataset.gift === 'share') {
          void this.showShare();
          return;
        }
        if (!owns(id)) {
          if (!buy(id)) {
            b.animate([{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 180 });
            return;
          }
          this.hooks.changed();
        }
        equip(id);
        const now = progress();
        this.hooks.equipped(now.skin, now.horn, now.hat);
        this.showShop();
      };
    });
  }

  /** Invite / share sheet: phone share sheet, one button per app, the link and a QR code. */
  async showShare(): Promise<void> {
    const { url, text } = await this.hooks.invite();
    const phone = isPhone();
    const canSystem = typeof navigator.share === 'function' && phone;
    const apps = (this.hooks.externalLinks ? channels() : [])
      .map((c) => `<button class="app" data-ch="${c.id}" style="background:${c.color}"><i>${c.icon}</i>${c.label}</button>`)
      .join('');
    this.el.innerHTML = `<div class="card" role="dialog" aria-label="${L('邀请好友', 'Invite friends')}" style="width:min(560px,100%)">
      <div class="hd"><h2>📣 ${L('邀请好友一起玩', 'INVITE FRIENDS')}</h2><button class="x" aria-label="${L('关闭', 'Close')}">✕</button></div>
      ${canSystem ? `<button class="btn primary share-sys" data-ch="system">📤 ${L('分享到微信 / 抖音 / 小红书 / Instagram…', 'Share to WhatsApp / TikTok / Instagram / WeChat…')}</button>` : ''}
      <div class="apps">${apps}</div>
      <div class="tip" aria-live="polite"></div>
      <div class="linkrow"><input readonly aria-label="${L('邀请链接', 'Invite link')}"><button class="btn" data-ch="copy">${L('复制', 'Copy')}</button></div>
      <div class="qr" hidden><div class="code"></div><span>${L('用微信「扫一扫」打开，再点右上角「…」发送给朋友', 'Scan with WeChat, then tap “…” to send it to a friend')}</span></div>
      <div class="note">🎁 ${L('分享就送派对帽；好友进房和你打完一局，再送「好友限定」涂装。', 'Sharing unlocks the Party Hat; finish a match with a friend for the Best Buddies skin.')}</div>
    </div>`;
    this.el.hidden = false;
    (this.el.querySelector('.linkrow input') as HTMLInputElement).value = url;
    (this.el.querySelector('.x') as HTMLButtonElement).onclick = () => this.close();
    const tip = this.el.querySelector('.tip') as HTMLElement;
    const say = (t: string) => (tip.textContent = t);
    // Each channel gets its own utm_medium so the dashboard can tell WeChat from TikTok.
    const tagged = (ch: ShareChannel) => {
      try {
        const u = new URL(url);
        if (u.searchParams.get('utm_source') === 'invite') u.searchParams.set('utm_medium', ch);
        return u.toString();
      } catch {
        return url;
      }
    };
    this.el.querySelectorAll<HTMLButtonElement>('[data-ch]').forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.ch as ShareChannel;
        if (id === 'system') {
          try {
            await navigator.share({ title: 'GROW EVERYTHING', text, url: tagged('system') });
            this.hooks.shared('system');
          } catch {
            /* dismissed: no gift */
          }
          return;
        }
        if (id === 'copy') {
          if (await copyText(`${text} ${tagged('copy')}`)) {
            say(L('✓ 已复制，粘贴发给好友即可', '✓ Copied — paste it to a friend'));
            this.hooks.shared('copy');
          }
          return;
        }
        const c = channels().find((x) => x.id === id);
        if (!c) return;
        if (c.intent) {
          say(L(`✓ 已打开 ${c.label}，确认发送即可`, `✓ Opened ${c.label} — just hit send`));
          openOut(c.intent(tagged(id), text));
          this.hooks.shared(id);
          return;
        }
        const copied = await copyText(`${text} ${tagged(id)}`);
        if (id === 'wechat' && !phone) {
          // Desktop: WeChat has no web share; scan the QR code with the phone.
          const qr = this.el.querySelector('.qr') as HTMLElement;
          (qr.querySelector('.code') as HTMLElement).innerHTML = qrSvg(tagged(id));
          qr.hidden = false;
          say(copied ? L('✓ 链接已复制；也可以用手机微信扫码', '✓ Link copied — or scan the code with WeChat') : '');
          this.hooks.shared(id);
          return;
        }
        say(copied ? L(`✓ 邀请已复制，正在打开${c.label}，粘贴发送即可`, `✓ Invite copied — opening ${c.label}, just paste it`) : L(`正在打开${c.label}`, `Opening ${c.label}`));
        this.hooks.shared(id);
        window.setTimeout(() => openOut(phone ? c.app! : (c.web ?? c.app!)), 350);
      };
    });
  }

  showSettings(): void {
    const s = loadSettings();
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    this.el.innerHTML = `<div class="card" role="dialog" aria-label="${L('设置', 'Settings')}" style="width:min(480px,100%)">
      <div class="hd"><h2>⚙ ${L('设置', 'SETTINGS')}</h2><button class="x" aria-label="${L('关闭', 'Close')}">✕</button></div>
      ${
        !this.hooks.nickname
          ? ''
          : this.hooks.nickname.locked
            ? `<div class="set">${L('昵称', 'Name')}<output class="nick" aria-live="polite"></output><button class="btn roll" data-a="roll" aria-label="${L('随机换一个昵称', 'Random name')}">🎲</button></div>`
            : `<label class="set">${L('昵称', 'Name')}<input class="nick" maxlength="16" aria-label="${L('昵称', 'Name')}"><span></span></label>`
      }
      <label class="set">${L('音乐', 'Music')}<input type="range" min="0" max="100" step="5" data-k="music" value="${Math.round(s.music * 100)}"><span>${pct(s.music)}</span></label>
      <label class="set">${L('音效', 'Sound FX')}<input type="range" min="0" max="100" step="5" data-k="sfx" value="${Math.round(s.sfx * 100)}"><span>${pct(s.sfx)}</span></label>
      <div class="set steer">${L('转向灵敏度', 'Steering')}</div>
      <div class="set">${L('语言', 'Language')}<div class="langs"><button class="btn${lang === 'zh' ? ' primary' : ''}" data-lang="zh">中文</button><button class="btn${lang === 'en' ? ' primary' : ''}" data-lang="en">English</button></div><span></span></div>
      <div class="note">${L('键盘：W/S 前进倒车 · A/D 转向 · 鼠标转视角 · 空格冲刺 · 1–6 表情 · H 喇叭 · M 静音', 'Keys: W/S drive · A/D steer · mouse camera · SPACE dash · 1–6 emotes · H horn · M mute')}</div>
      <div class="links"><a href="${LEGAL}privacy.html" target="_blank" rel="noopener">${L('隐私政策', 'Privacy')}</a><a href="${LEGAL}terms.html" target="_blank" rel="noopener">${L('用户协议', 'Terms')}</a><a href="${LEGAL}credits.html" target="_blank" rel="noopener">${L('致谢', 'Credits')}</a></div>
      ${this.hooks.deleteData ? `<div class="del"><button class="btn danger" data-a="delete">${L('删除我的数据', 'Delete my data')}</button></div>` : ''}
    </div>`;
    this.el.hidden = false;
    (this.el.querySelector('.x') as HTMLButtonElement).onclick = () => this.close();
    const nick = this.el.querySelector('.nick') as HTMLInputElement | HTMLOutputElement | null;
    if (nick && this.hooks.nickname) {
      const hk = this.hooks.nickname;
      nick.value = hk.get();
      if (nick instanceof HTMLInputElement) nick.onchange = () => (nick.value = hk.set(nick.value));
      const roll = this.el.querySelector('[data-a="roll"]') as HTMLButtonElement | null;
      if (roll && hk.reroll) roll.onclick = () => (nick.value = hk.reroll!());
    }
    const del = this.el.querySelector('[data-a="delete"]') as HTMLButtonElement | null;
    if (del) del.onclick = () => this.hooks.deleteData?.();
    this.el.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((r) => {
      r.oninput = () => {
        const v = Number(r.value) / 100;
        if (r.dataset.k === 'music') s.music = v;
        else s.sfx = v;
        (r.nextElementSibling as HTMLElement).textContent = pct(v);
        saveSettings({ music: s.music, sfx: s.sfx });
        this.hooks.volumes(s.music, s.sfx);
      };
    });
    mountSteerSlider(this.el.querySelector('.steer') as HTMLElement);
    this.el.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.lang !== lang) setLang(b.dataset.lang as 'zh' | 'en');
      };
    });
  }
}
