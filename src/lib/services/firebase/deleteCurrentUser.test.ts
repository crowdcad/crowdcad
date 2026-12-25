import { beforeEach, describe, expect, it, vi } from 'vitest';

const steps: string[] = [];
vi.mock('@/app/firebase', () => ({ auth: { currentUser: { uid: 'u1', email: 'a@x.org' } }, db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  deleteDoc: async (path: string) => void steps.push(`delete ${path}`),
}));
vi.mock('firebase/auth', async (original) => ({
  ...(await original<typeof import('firebase/auth')>()),
  EmailAuthProvider: { credential: (_email: string, password: string) => password },
  reauthenticateWithCredential: async (_user: unknown, password: string) => {
    if (password !== 'right') throw new (await import('firebase/app')).FirebaseError('auth/wrong-password', 'Firebase: Error');
    steps.push('password checked');
  },
  deleteUser: async () => void steps.push('delete account'),
}));

describe('deleting an account on Firebase', () => {
  beforeEach(() => {
    steps.splice(0);
    // The test setup has already loaded the service, with the real Firebase.
    vi.resetModules();
  });

  it('deletes nothing when the password is wrong', async () => {
    const { FirebaseAuthService } = await import('./FirebaseAuthService');
    await expect(new FirebaseAuthService().deleteCurrentUser('nope', async () => void steps.push('before'))).rejects.toMatchObject({ code: 'auth/wrong-password' });
    expect(steps).toEqual([]);
  });

  it('checks the password, then deletes the profile before the account that may delete it', async () => {
    const { FirebaseAuthService } = await import('./FirebaseAuthService');
    await new FirebaseAuthService().deleteCurrentUser('right', async () => void steps.push('before'));
    expect(steps).toEqual(['password checked', 'before', 'delete users/u1', 'delete account']);
  });
});
