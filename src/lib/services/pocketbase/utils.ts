import { ServiceError } from '../types';

/** A JSON field past its size limit: PocketBase says only "Failed to update record.", with the reason under the field's name. */
function overSize(err: object): boolean {
  const { response, data } = err as { response?: { data?: unknown }; data?: unknown };
  const fields = response?.data ?? data;
  return !!fields && typeof fields === 'object' && Object.values(fields).some((f) => (f as { code?: unknown } | null)?.code === 'validation_json_size_limit');
}

/** Maps PocketBase HTTP errors to generic service error codes (DB / Storage). */
export function toPbServiceError(err: unknown): ServiceError {
  if (err && typeof err === 'object' && 'status' in err) {
    const pbErr = err as { status: number; message: string };
    if (pbErr.status === 413 || overSize(err)) return new ServiceError('too-large', 'The record is too large to save.');
    const code =
      pbErr.status === 404 ? 'not-found' :
      pbErr.status === 403 ? 'permission-denied' :
      pbErr.status === 401 ? 'unauthenticated' :
      `pocketbase/${pbErr.status}`;
    return new ServiceError(code, pbErr.message);
  }
  if (err instanceof Error) return new ServiceError('unknown', err.message);
  return new ServiceError('unknown', String(err));
}

/** Maps PocketBase HTTP errors to auth-specific service error codes. */
export function toPbAuthError(err: unknown): ServiceError {
  if (err && typeof err === 'object' && 'status' in err) {
    const pbErr = err as { status: number; message: string; response?: { code?: unknown } };
    // Our own routes (pb_hooks/two-step.pb.js) say what went wrong.
    const own = pbErr.response?.code;
    if (typeof own === 'string' && /^(two-step|email)\//.test(own)) return new ServiceError(own, pbErr.message);
    // What the password hook refuses (pb_hooks/passwords.pb.js) comes as plain words too.
    if (pbErr.status === 400 && /too easy to guess|unrelated words|shorter password/.test(pbErr.message)) {
      return new ServiceError('auth/weak-password', pbErr.message);
    }
    const code =
      pbErr.status === 429 ? 'auth/too-many-requests' :
      pbErr.status === 400 ? 'auth/invalid-credential' :
      pbErr.status === 401 ? 'auth/wrong-password' :
      pbErr.status === 403 ? 'auth/user-disabled' :
      pbErr.status === 404 ? 'auth/user-not-found' :
      `pocketbase/${pbErr.status}`;
    return new ServiceError(code, pbErr.message);
  }
  if (err instanceof Error) return new ServiceError('unknown', err.message);
  return new ServiceError('unknown', String(err));
}
