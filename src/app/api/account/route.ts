import { NextResponse } from 'next/server';
import { callerIsAdmin } from '@/lib/server/access';
import { adminOrConfigError, guarded } from '@/lib/server/firestoreServerStore';
import { bearerToken, getServerStore, serverErrorStatus, usesPocketbase } from '@/lib/server/serverStore';

/**
 * Sign-in accounts on Firebase, which only the Admin SDK may change for someone else (PocketBase does both itself:
 * pb_hooks/two-step.pb.js, and its `users` records are the accounts):
 *
 * - `{ action: 'signOutEverywhere' }`: ends the caller's sessions on every device. Firebase lets a browser that's
 *   already open go on for up to an hour, until its token runs out.
 * - `{ action: 'deleteMember', userId }`: deletes someone's sign-in account, for an admin deleting the person.
 *
 * Without credentials for Firebase it answers 501.
 */
export const runtime = 'nodejs';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

export async function POST(req: Request) {
  if (usesPocketbase()) return json({ error: 'Not used with PocketBase.' }, 501);
  const body = (await req.json().catch(() => null)) as { action?: unknown; userId?: unknown } | null;
  const action = body?.action;
  if (action !== 'signOutEverywhere' && action !== 'deleteMember') return json({ error: 'Invalid request.' }, 400);
  const token = bearerToken(req);
  if (!token) return json({ error: 'Not signed in.' }, 401);

  try {
    const store = await getServerStore();
    const caller = await store.verify(token);
    const { auth } = await adminOrConfigError();
    const record = (what: string, target: string) => store.add('audit', { t: Date.now(), uid: caller.uid, actor: caller.email ?? caller.uid, action: what, target });

    if (action === 'signOutEverywhere') {
      await guarded(() => auth.revokeRefreshTokens(caller.uid));
      await record('auth.signOutEverywhere', caller.email ?? caller.uid);
      return json({ ok: true });
    }

    const userId = typeof body?.userId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(body.userId) ? body.userId : null;
    if (!userId) return json({ error: 'Invalid request.' }, 400);
    if (!(await callerIsAdmin(store, caller))) return json({ error: 'Only admins can delete an account.' }, 403);
    if (userId === caller.uid) return json({ error: 'Delete your own account in your profile.' }, 400);
    // Only people in the member list: an account an extension keeps has its own way out.
    if (!(await store.get(`users/${userId}`)).exists) return json({ error: 'That account is not in the member list.' }, 404);
    await guarded(() =>
      auth.deleteUser(userId).catch((err: { code?: string }) => {
        // Already gone, from an earlier try or the Firebase console.
        if (err.code !== 'auth/user-not-found') throw err;
      }),
    );
    return json({ ok: true });
  } catch (err) {
    const status = serverErrorStatus(err);
    if (status === 401) return json({ error: 'Sign in again.' }, 401);
    if (status === 501) return json({ error: 'This server has no Firebase credentials.' }, 501);
    console.error('account:', err);
    return json({ error: 'Something went wrong.' }, 500);
  }
}
