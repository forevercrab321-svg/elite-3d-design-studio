// Supabase Edge Function: a player deletes their account and all data tied to it (Settings →
// "Delete my data" in the apps and on our site; App Store guideline 5.1.1(v) — automatically
// created guest accounts included — and Google Play's account-deletion policy).
// Deploy: `supabase functions deploy delete-account` (JWT verification on, the default).
//
// The caller is identified only by its own access token (auth.getUser); there is no body and no
// way to name another account. With the service role (from the Edge runtime environment, never
// the client) the function:
//   1. removes the rows that carry the account id without a foreign key: lobby_presence.player_id
//      (0004), lobby_rooms.host_uid (0005), room_hosts.host_uid (0006) — short-lived directory rows;
//   2. deletes the auth.users row (hard delete). The foreign keys in supabase/migrations do the
//      rest in the same statement: players → on delete cascade from auth.users, and from players:
//      sessions, events, purchases, match_submissions, telemetry_rate (cascade); match_players.
//      player_id → set null (the other players' match rows stay, without this account);
//   3. checks that the players row is gone (deletes it explicitly if a cascade is missing; a failure
//      there is logged, the answer stays ok because the account no longer exists).
// The client clears its local data, signs out and signs in again (a new anonymous account) only
// after a 200 {ok: true}.
// Response: 200 {ok: true} · 200 {ok: true, already: true} (account already deleted: a retry after
// a lost answer) · 401 (no / invalid token) · 405 · 500 {error} (nothing deleted yet).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'method' });

  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer \S+$/.test(auth)) return reply(401, { error: 'unauthenticated' });
  const url = Deno.env.get('SUPABASE_URL')!;
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: who, error: authErr } = await asCaller.auth.getUser(auth.slice(7));
  const uid = who?.user?.id;
  // A validly signed token whose user no longer exists: an earlier call deleted the account but the
  // client never got the answer (it timed out). Say so, so the retry finishes the device's cleanup.
  // (Auth checks the signature before it looks the user up, so a forged token never gets here.)
  if (authErr && (authErr as { code?: string }).code === 'user_not_found') return reply(200, { ok: true, already: true });
  if (authErr || !uid) return reply(401, { error: 'unauthenticated' });

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1. Directory rows without a foreign key (they would expire on their own; delete them now).
  for (const [table, column] of [['lobby_presence', 'player_id'], ['lobby_rooms', 'host_uid'], ['room_hosts', 'host_uid']] as const) {
    const { error } = await admin.from(table).delete().eq(column, uid);
    if (error) {
      console.error('delete-account', table, error.message);
      return reply(500, { error: 'db' });
    }
  }

  // 2. The account itself; the migrations' foreign keys delete / detach everything else.
  const { error: delErr } = await admin.auth.admin.deleteUser(uid, false);
  if (delErr) {
    console.error('delete-account deleteUser', delErr.message);
    return reply(500, { error: 'auth' });
  }

  // 3. Belt and braces: no players row may outlive the account. The account itself is gone, so the
  //    answer stays "ok" (the device must clean up); a failure here is logged for a manual check.
  const { error: leftErr } = await admin.from('players').delete().eq('id', uid);
  if (leftErr) console.error('delete-account players cleanup after deleteUser', uid, leftErr.message);
  return reply(200, { ok: true });
});
