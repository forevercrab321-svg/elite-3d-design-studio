/** Per-viewer preferences (browser storage: a convenience, safe to lose). */
export interface Settings {
  /** 0–1 volume multipliers. */
  music: number;
  sfx: number;
  /** Steering sensitivity, STEER_MIN–STEER_MAX (1 = the tuned default feel). */
  steer: number;
}

export const STEER_MIN = 0.5;
export const STEER_MAX = 1.3;

const KEY = 'grow-settings-v1';
const DEFAULTS: Settings = { music: 0.8, sfx: 1, steer: 1 };

/** Read every simulation step, so it lives in memory; saveSettings keeps it current (changes apply mid-round). */
let steer: number | null = null;

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Settings>;
      const v = (x: unknown, d: number, lo = 0, hi = 1) => (typeof x === 'number' && isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
      return { music: v(s.music, DEFAULTS.music), sfx: v(s.sfx, DEFAULTS.sfx), steer: v(s.steer, DEFAULTS.steer, STEER_MIN, STEER_MAX) };
    }
  } catch {
    /* storage unavailable */
  }
  return { ...DEFAULTS, steer: steer ?? DEFAULTS.steer };
}

/** Saves only the given fields: the volume and steering sliders live in different places and must not undo each other. */
export function saveSettings(patch: Partial<Settings>): void {
  const s = { ...loadSettings(), ...patch };
  steer = s.steer;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** The local player's steering sensitivity (1 = default). */
export function steerSensitivity(): number {
  return (steer ??= loadSettings().steer);
}
