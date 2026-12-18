import { auditLog, dbService, type Unsubscribe } from '@/lib/services';
import { COMPLAINT_CATEGORIES, DEFAULT_COMPLAINT_CONFIG, type ComplaintCategoryConfig } from '@/lib/complaintCategories';

/**
 * The organization's chief complaint categories (src/lib/complaintCategories.ts): which are tracked, the ones
 * admins added, extra words each matches, and whether complaint fields take only a category. One settings
 * document; admins write it (the settings rule), everyone signed in reads it.
 */

const SETTINGS_COLLECTION = 'settings';
/** 15 characters, so it is also a valid PocketBase record id. */
export const COMPLAINT_SETTINGS_ID = 'complaintcatset';
export const COMPLAINT_SETTINGS_KEY = 'complaints';

const MAX_CUSTOM = 40;
const MAX_TERMS = 60;
const MAX_TEXT = 60;

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_TEXT) : '');

/** A new category's id from its name: `c-` and the name's letters and numbers. */
export function customCategoryId(label: string): string {
  return `c-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'category'}`;
}

/** Whatever is stored, as a config every reader can trust. */
export function parseComplaintSettings(raw: unknown): ComplaintCategoryConfig {
  const value = (raw as { value?: unknown } | null)?.value;
  if (!value || typeof value !== 'object') return DEFAULT_COMPLAINT_CONFIG;
  const v = value as Record<string, unknown>;
  const builtIn = new Set<string>(COMPLAINT_CATEGORIES.map((c) => c.id));
  const hidden = Array.isArray(v.hidden) ? [...new Set(v.hidden.filter((id): id is string => typeof id === 'string' && builtIn.has(id) && id !== 'unclassified'))] : [];
  const custom: ComplaintCategoryConfig['custom'] = [];
  if (Array.isArray(v.custom)) {
    for (const c of v.custom.slice(0, MAX_CUSTOM)) {
      const label = clean((c as { label?: unknown })?.label);
      const id = typeof (c as { id?: unknown })?.id === 'string' ? (c as { id: string }).id : '';
      if (!label || !id.startsWith('c-') || custom.some((x) => x.id === id)) continue;
      custom.push({ id, label });
    }
  }
  const known = new Set([...builtIn, ...custom.map((c) => c.id)]);
  const terms: Record<string, string[]> = {};
  if (v.terms && typeof v.terms === 'object') {
    for (const [id, list] of Object.entries(v.terms as Record<string, unknown>)) {
      if (!known.has(id) || !Array.isArray(list)) continue;
      const words = [...new Set(list.map(clean).filter(Boolean))].slice(0, MAX_TERMS);
      if (words.length) terms[id] = words;
    }
  }
  return { hidden, custom, terms, restrict: v.restrict === true };
}

export function subscribeComplaintSettings(onChange: (config: ComplaintCategoryConfig) => void): Unsubscribe {
  return dbService.subscribeToDocument(
    SETTINGS_COLLECTION,
    COMPLAINT_SETTINGS_ID,
    (snap) => onChange(parseComplaintSettings(snap.exists ? snap.data : null)),
    () => onChange(DEFAULT_COMPLAINT_CONFIG),
  );
}

export async function saveComplaintSettings(next: ComplaintCategoryConfig, what: string): Promise<void> {
  const value = parseComplaintSettings({ value: next });
  await dbService.setDocument(SETTINGS_COLLECTION, COMPLAINT_SETTINGS_ID, { key: COMPLAINT_SETTINGS_KEY, value }, { merge: false });
  void auditLog.record({ action: 'settings.change', target: 'complaintCategories', detail: what.slice(0, 200) });
}
