import { dbService } from '@/lib/services';
import { SECURITY_SETTINGS_ID, SETTINGS_COLLECTION } from '@/lib/securitySettings';
import { isConnectionError, siteReachable, withTimeout } from './connection';

/** Whether the site and the database behind it both answer (a proxy can be up while PocketBase is down). */
export async function serverReachable(ms = 4000): Promise<boolean> {
  if (!(await siteReachable(ms))) return false;
  try {
    await withTimeout(dbService.getDocument(SETTINGS_COLLECTION, SECURITY_SETTINGS_ID), ms);
    return true;
  } catch (error) {
    return !isConnectionError(error);
  }
}
