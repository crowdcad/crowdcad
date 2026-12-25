/** A request to the test PocketBase as its superuser. */
async function asSuperuser(method: string, path: string, body?: unknown): Promise<Response> {
  const url = `http://127.0.0.1:${process.env.E2E_PB_PORT || '8090'}`;
  const json = { 'Content-Type': 'application/json' };
  const auth = await fetch(`${url}/api/collections/_superusers/auth-with-password`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ identity: process.env.PB_E2E_ADMIN_EMAIL ?? 'admin@pbtest.local', password: process.env.PB_E2E_ADMIN_PASSWORD ?? 'Admin1234567890!' }),
  });
  const { token } = (await auth.json()) as { token: string };
  return fetch(`${url}/api/collections/${path}`, {
    method,
    headers: { ...json, Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
}

/** Makes a record straight in the test PocketBase; its id. */
export async function createPocketbaseRecord(collection: string, data: Record<string, unknown>): Promise<string> {
  const res = await asSuperuser('POST', `${collection}/records`, data);
  if (!res.ok) throw new Error(`Could not create in ${collection}: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { id: string }).id;
}

export const pocketbaseRecordExists = async (collection: string, id: string) => (await asSuperuser('GET', `${collection}/records/${id}`)).ok;

export const deletePocketbaseRecord = (collection: string, id: string) => asSuperuser('DELETE', `${collection}/records/${id}`);

export const createPocketbaseUser = (email: string, password: string, extra: Record<string, unknown> = {}) =>
  createPocketbaseRecord('users', { email, password, passwordConfirm: password, role: 'dispatcher', ...extra });
