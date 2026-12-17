/**
 * Native iOS / Android app (Capacitor; tools/build-portal.mjs native → dist-native → npx cap sync).
 * No ads, no IAP, no portal SDK. What the shell adds over the website:
 *  - App in the background (home button, call, app switcher) → onPause (audio held, solo rounds
 *    frozen); back in the foreground → onResume.
 *  - Android back button: closes an open card/panel, else asks the game (onBack: leave the round,
 *    lobby → room browser), else asks whether to quit. Never quits abruptly mid-round.
 *  - Short haptics on the big moments (ate a rival, got eaten, crash stun, tier up) and a light tick on DASH.
 *  - Share sheet: navigator.share → the native share sheet (Android WebView has no Web Share).
 *  - Links leave the app: legal pages open on the public site in the system browser, invite links
 *    point at the public game URL (never capacitor://localhost).
 *  - Status / navigation bars are hidden by the SystemBars config in capacitor.config.ts; landscape
 *    is locked in the native projects (AndroidManifest / Info.plist).
 * Off-device (the dist-native page served in a desktop browser for QA) every native call is
 * skipped or falls back to its web implementation, and nothing throws.
 */
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { L } from '../i18n';
import { closeConfirm, confirmDialog } from '../ui/confirm';
import { fallbackInviteUrl, INVITE_PARAM, PUBLIC_GAME_URL, roomFromLocation, type HapticMoment, type Platform, type PlatformName, type RewardedPlacement } from './Platform';

/** Minimum gap between two vibrations: a burst of events must not buzz continuously. */
const HAPTIC_GAP_MS = 250;

export class NativePlatform implements Platform {
  readonly name: PlatformName = 'native';
  readonly adsAvailable = false;
  onPause: (() => void) | null = null;
  onResume: (() => void) | null = null;
  onBack: (() => boolean) | null = null;
  private readonly device = Capacitor.isNativePlatform();
  private launchRoom: string | null = null;
  private lastBuzz = 0;
  private background = false;
  private readonly handles: PluginListenerHandle[] = [];

  async init(): Promise<void> {
    if (!this.device) return;
    this.installShare();
    this.installLinks();
    try {
      // An invite link that opened the app (universal / app link, once those are configured).
      const launch = await App.getLaunchUrl();
      this.launchRoom = roomFromUrl(launch?.url);
    } catch {
      /* no launch URL */
    }
    try {
      this.handles.push(
        await App.addListener('appStateChange', ({ isActive }) => {
          if (isActive === !this.background) return;
          this.background = !isActive;
          if (isActive) this.onResume?.();
          else this.onPause?.();
        }),
      );
      // Registering this listener replaces Android's default (finish the activity) with ours.
      this.handles.push(await App.addListener('backButton', () => void this.back()));
      this.handles.push(
        await App.addListener('appUrlOpen', ({ url }) => {
          const room = roomFromUrl(url);
          if (room && room !== roomFromLocation()) location.assign(`${location.pathname}?${INVITE_PARAM}=${encodeURIComponent(room)}`);
        }),
      );
    } catch (e) {
      console.warn('[native] App plugin unavailable', e);
    }
  }

  private async back(): Promise<void> {
    if (closeConfirm()) return;
    if (this.onBack?.()) return;
    const quit = await confirmDialog({ title: L('退出游戏？', 'Quit the game?'), yes: L('退出', 'Quit'), no: L('继续玩', 'Keep playing') });
    if (quit) await App.exitApp().catch(() => undefined);
  }

  /** Android's WebView has no navigator.share; on iOS the plugin gives the same native sheet. */
  private installShare(): void {
    const share = async (data?: ShareData): Promise<void> => {
      try {
        await Share.share({ title: data?.title, text: data?.text, url: data?.url, dialogTitle: data?.title });
      } catch (e) {
        // Callers treat a rejected share as "cancelled" (same as the Web Share AbortError).
        throw new DOMException(String((e as Error)?.message ?? e), 'AbortError');
      }
    };
    try {
      Object.defineProperty(navigator, 'share', { value: share, configurable: true });
      Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    } catch {
      /* keep the WebView's own (iOS has one) */
    }
  }

  /**
   * Links with target=_blank (privacy / terms / credits) would open the bundled copy in Safari
   * (iOS: capacitor://… cannot open there) or replace the game (Android). Send them to the public
   * site instead; a top-level navigation to another host is handed to the system browser by the
   * Capacitor bridge on both platforms.
   */
  private installLinks(): void {
    addEventListener(
      'click',
      (e) => {
        const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
        if (!a) return;
        let url: URL;
        try {
          url = new URL(a.getAttribute('href') ?? '', location.href);
        } catch {
          return;
        }
        if (url.origin === location.origin) {
          if (a.target !== '_blank') return; // in-app navigation stays in the app
          url = publicUrlFor(url);
        } else if (!/^https?:$/.test(url.protocol)) return;
        e.preventDefault();
        location.assign(url.toString());
      },
      { capture: true },
    );
  }

  haptic(moment: HapticMoment): void {
    if (!this.device || this.background) return;
    // DASH press: the lightest tick, outside the rate limit so it never swallows the stun or
    // gulp that often follows a dash within a quarter of a second.
    if (moment === 'dash') {
      Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
      return;
    }
    const now = performance.now();
    if (now - this.lastBuzz < HAPTIC_GAP_MS) return;
    this.lastBuzz = now;
    const p =
      moment === 'eaten'
        ? Haptics.notification({ type: NotificationType.Error })
        : moment === 'stun'
          ? Haptics.impact({ style: ImpactStyle.Heavy })
          : moment === 'ateRival'
            ? Haptics.impact({ style: ImpactStyle.Medium })
            : Haptics.impact({ style: ImpactStyle.Light });
    p.catch(() => undefined);
  }

  loadingFinished(): void {}
  gameplayStart(): void {}
  gameplayStop(): void {}
  happy(): void {}
  rewarded(_placement: RewardedPlacement): Promise<boolean> {
    return Promise.resolve(false);
  }
  midroll(): Promise<void> {
    return Promise.resolve();
  }
  inviteLink(room: string): string | null {
    return fallbackInviteUrl(room);
  }
  inviteLinkAsync(room: string): Promise<string> {
    return Promise.resolve(fallbackInviteUrl(room));
  }
  invitedRoom(): string | null {
    const r = this.launchRoom ?? roomFromLocation();
    this.launchRoom = null;
    return r;
  }
  playerName(): Promise<string | null> {
    return Promise.resolve(null);
  }
}

/** ?room= from an invite URL (https://…/game/?room=ABCD or a custom-scheme link). */
function roomFromUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).searchParams.get(INVITE_PARAM);
  } catch {
    return null;
  }
}

/** A bundled page (./legal/privacy.html) → the same page on the public site. */
function publicUrlFor(local: URL): URL {
  const site = new URL(PUBLIC_GAME_URL);
  const base = new URL(import.meta.env.BASE_URL, location.href); // the app's web root
  const rel = local.pathname.startsWith(base.pathname) ? local.pathname.slice(base.pathname.length) : local.pathname.replace(/^\//, '');
  // The game lives at <site>/game/; legal pages and the rest of public/ sit at the site root.
  return new URL(`/${rel}${local.search}`, site.origin);
}
