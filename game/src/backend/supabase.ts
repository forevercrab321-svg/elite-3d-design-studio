import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

/**
 * Optional online backend (Supabase). Configured at build time through
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY   (see .env.example)
 * The anon key is a public client key by design: every table is protected by the row-level
 * security policies in supabase/migrations. Without these variables (e.g. the claude.ai
 * artifact build) the game runs exactly as before: no telemetry, no online rooms.
 */
const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

let client: SupabaseClient | null = null;
let rtClient: SupabaseClient | null = null;
let userPromise: Promise<User | null> | null = null;
/** Why the last sign-in failed (shown in the lobby's connection line and in window.__NET__). */
export let authError = '';
/**
 * Sign-in progress for window.__NET__: 'off' (no backend), 'pending', 'ok' (signed in, anonymous
 * or not), 'none' (finished without a user). An empty authError alone never meant "unused".
 */
export let authStatus: 'off' | 'pending' | 'ok' | 'none' = 'off';

export function backendConfigured(): boolean {
  return !!URL && !!KEY;
}

export function supabase(): SupabaseClient | null {
  if (!backendConfigured()) return null;
  // Realtime protocol 1.0.0 (JSON frames). The 2.0.0 default sends broadcasts as binary frames;
  // in the field presence synced but no broadcast (heartbeats, match state) ever arrived, so every
  // client dropped its peers after the heartbeat timeout and played alone.
  if (!client) {
    client = createClient(URL!, KEY!, { auth: { persistSession: true, autoRefreshToken: true }, realtime: { vsn: '1.0.0' }, global: { fetch: gatedFetch } });
    client.auth.onAuthStateChange((_event, session) => {
      accessToken = session?.access_token ?? '';
    });
  }
  return client;
}

/** The signed-in session's token, cached for rpcBeacon (a closing page cannot await getSession). */
let accessToken = '';

/**
 * While an account deletion is in flight (and after it succeeded, until the page restarts) no
 * request of this page reaches Supabase: lobby / room heartbeats, host-lease claims and telemetry
 * would otherwise carry the old token (valid up to an hour) and write rows with the deleted id.
 */
let suspended = false;
const gatedFetch: typeof fetch = (input, init) => (suspended ? Promise.reject(new Error('backend suspended (account deletion)')) : fetch(input, init));

/**
 * Fire-and-forget RPC that survives the page closing (fetch keepalive), e.g. releasing the room
 * host lease on pagehide so the next host takes over at once. Best effort: the lease also expires.
 */
export function rpcBeacon(fn: string, args: Record<string, unknown>): void {
  if (!backendConfigured() || !accessToken || suspended) return;
  try {
    void fetch(`${URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: KEY!, Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    }).catch(() => undefined);
  } catch {
    /* page is going away */
  }
}

/** Realtime socket heartbeat outcomes (window.__NET__): timeouts mean the socket was dropped. */
export const socketBeats = { sent: 0, ok: 0, timeout: 0, error: 0, lastLatency: 0 };

/**
 * Dedicated client for online rooms. It never signs in, so its realtime token stays the public
 * key for the life of the page. On the shared client, the anonymous sign-in landing a few seconds
 * after the room was joined swapped the channel's token mid-session, and the server closed the
 * channel (realtime-js does not resubscribe after a server close): both players fell back to
 * "1 online" about ten seconds in. Room membership never depends on sign-in: the account id
 * rides along in the room state once it lands.
 */

export function realtimeClient(): SupabaseClient | null {
  if (!backendConfigured()) return null;
  rtClient ??= createClient(URL!, KEY!, {
    global: { fetch: gatedFetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'grow-rt' },
    realtime: {
      vsn: '1.0.0',
      heartbeatCallback: (status: string, latency?: number) => {
        if (status in socketBeats) (socketBeats as Record<string, number>)[status]++;
        if (typeof latency === 'number') socketBeats.lastLatency = Math.round(latency);
      },
    },
  });
  return rtClient;
}

/** The signed-in player (anonymous on first visit), with a players row ensured. */
export function currentUser(nickname = 'Player'): Promise<User | null> {
  const sb = supabase();
  if (!sb) return Promise.resolve(null);
  userPromise ??= (async () => {
    authStatus = 'pending';
    const { data } = await sb.auth.getSession();
    let user = data.session?.user ?? null;
    if (!user) {
      const res = await sb.auth.signInAnonymously();
      user = res.data.user;
      if (res.error) authError = res.error.message || String(res.error);
    }
    authStatus = user ? 'ok' : 'none';
    if (user) {
      // Never a plain upsert: ON CONFLICT DO UPDATE needs UPDATE rights on every written column
      // (incl. id), and players only grants display_name / last_seen_at / equipped → 403, no row,
      // and every sessions / events insert then failed its foreign key (409). Insert-if-missing,
      // then update the allowed columns. (A trigger on auth.users also creates the row, 0003.)
      const name = nickname.slice(0, 24) || 'Player';
      const ins = await sb.from('players').upsert({ id: user.id, display_name: name }, { onConflict: 'id', ignoreDuplicates: true });
      if (ins.error) console.warn('[backend] players insert', ins.error.code, ins.error.message);
      const upd = await sb.from('players').update({ display_name: name, last_seen_at: new Date().toISOString() }).eq('id', user.id);
      if (upd.error) console.warn('[backend] players update', upd.error.code, upd.error.message);
    }
    return user;
  })().catch((e: unknown) => {
    authError = e instanceof Error ? e.message : String(e);
    authStatus = 'none';
    return null;
  });
  return userPromise;
}

/**
 * Why deleteMyData() did not delete: no connection (nothing happened) / no answer in time (the
 * server may have deleted: try again) / the server refused the token / the server failed.
 */
export type DeleteOutcome = { ok: true } | { ok: false; reason: 'offline' | 'timeout' | 'auth' | 'server' };

/** How long the deletion request may take before the client gives up on it (and aborts it). */
const DELETE_TIMEOUT_MS = 20_000;

/**
 * Settings → "Delete my data" (App Store 5.1.1(v), Google Play account deletion; store-checklist E5).
 * Asks the delete-account Edge Function (supabase/functions/delete-account) to delete this anonymous
 * account and every row tied to it. While the request is out, every other Supabase request of this
 * page is held back (gatedFetch). Only after the server confirms — {ok: true}, or {already: true}
 * when an earlier attempt deleted the account but its answer never arrived — this device's data is
 * wiped (wipeLocalData) and `restart` runs in the same task, so nothing in the running game can
 * write the old progress back; the next launch signs in as a brand-new anonymous player.
 * Any failure resumes the backend and leaves the device's data as it was.
 * Without a backend there is no server data: the local data alone is wiped.
 */
export async function deleteMyData(restart: () => void): Promise<DeleteOutcome> {
  const sb = supabase();
  if (!sb) {
    wipeLocalData();
    restart();
    return { ok: true };
  }
  let token = '';
  try {
    token = (await withTimeout(sb.auth.getSession())).data.session?.access_token ?? '';
    if (!token) {
      // Never signed in on this device, or an offline launch cached a failed sign-in: try again now.
      userPromise = null;
      const user = await withTimeout(currentUser());
      if (!user) return { ok: false, reason: 'offline' };
      token = (await withTimeout(sb.auth.getSession())).data.session?.access_token ?? '';
      if (!token) return { ok: false, reason: 'offline' };
    }
  } catch {
    return { ok: false, reason: 'offline' };
  }
  suspended = true;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), DELETE_TIMEOUT_MS);
  let res: Response;
  let body: { ok?: unknown } | null = null;
  try {
    res = await fetch(`${URL}/functions/v1/delete-account`, {
      method: 'POST',
      headers: { apikey: KEY!, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}',
      signal: abort.signal,
    });
    body = (await res.json().catch(() => null)) as { ok?: unknown } | null;
  } catch {
    suspended = false;
    return { ok: false, reason: abort.signal.aborted ? 'timeout' : 'offline' };
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok || body?.ok !== true) {
    suspended = false;
    return { ok: false, reason: res.status === 401 || res.status === 403 ? 'auth' : 'server' };
  }
  // The server account is gone. Wipe and restart in this same task: no game tick runs in between.
  wipeLocalData();
  restart();
  return { ok: true };
}

/** Rejects after DELETE_TIMEOUT_MS (getSession / sign-in, which take no abort signal). */
function withTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), DELETE_TIMEOUT_MS);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e: unknown) => (clearTimeout(t), reject(e)),
    );
  });
}

/** One-shot note for the next launch: "your data was deleted" (sessionStorage, survives the restart). */
export const DELETED_NOTE_KEY = 'ge-data-deleted';

/**
 * clearLocalData, then this page writes no more game data: the restart is a navigation that
 * completes a little later, and until then a round in progress could still award coins (progress
 * also lives in memory) and save the old wallet back. Writes of our keys are dropped from here on.
 */
function wipeLocalData(): void {
  clearLocalData();
  try {
    sessionStorage.setItem(DELETED_NOTE_KEY, '1');
  } catch {
    /* storage blocked: no note */
  }
  const ours = (k: string) => k.startsWith('grow-') || k.startsWith('ge-') || k.startsWith('sb-') || k.startsWith('supabase.');
  try {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, k: string, v: string) {
      if (!ours(String(k))) set.call(this, k, v);
    };
  } catch {
    /* nothing to guard */
  }
}

/**
 * Everything this device keeps about the player: progress and wallet (grow-arena-progress-v1),
 * name and generated-name pair, last vehicle / level, camera mode, first-run tip
 * (grow-arena-*), sound settings, the install hint, the Supabase sign-in session (sb-*), and this
 * tab's room / lobby peer ids (sessionStorage ge-net-id, ge-lobby-id). The language choice stays, so the app restarts in it.
 */
export function clearLocalData(): void {
  for (const store of [safeStore('localStorage'), safeStore('sessionStorage')]) {
    if (!store) continue;
    try {
      const keys: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k && k !== 'grow-lang' && (k.startsWith('grow-') || k.startsWith('ge-') || k.startsWith('sb-') || k.startsWith('supabase.'))) keys.push(k);
      }
      for (const k of keys) store.removeItem(k);
    } catch {
      /* storage blocked: nothing kept there */
    }
  }
}

function safeStore(name: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    return window[name];
  } catch {
    return null;
  }
}
