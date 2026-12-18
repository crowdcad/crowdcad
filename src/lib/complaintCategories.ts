import type { Call } from '@/app/types';

/**
 * Chief-complaint categories for reporting. Dispatchers never pick one: a call's category is worked out from the
 * words already on it (its chief complaint, then its notes) whenever it's shown, so nothing is added to entering a
 * call. After the event, the summary page's review lets the owner correct any of them; only a corrected category is
 * stored on the call (`Call.complaintCategory`). A later, better dictionary re-sorts every uncorrected call of
 * every past event the same way.
 *
 * It's a dictionary, not a model: free, instant, offline, and the same answer every time. The abbreviations and
 * phrases below are where to teach it more.
 *
 * Admins choose which categories are tracked, add their own, and add words a category matches
 * (`ComplaintCategoryConfig`, Profile > Admin, src/lib/complaintCategorySettings.ts). Every function here takes
 * that config, and without one uses the built-in list. With `restrict` on, chief complaint fields offer only the
 * tracked categories, ranked as the dispatcher types by the same dictionary (`suggestComplaintCategories`), so
 * "sob" offers Breathing first and a call's complaint is always a category's own name.
 */

export const COMPLAINT_CATEGORIES = [
  { id: 'cardiac', label: 'Cardiac / chest pain' },
  { id: 'respiratory', label: 'Breathing' },
  { id: 'neuro', label: 'Neurological' },
  { id: 'syncope', label: 'Fainting / dizziness' },
  { id: 'heat', label: 'Heat / environmental' },
  { id: 'intoxication', label: 'Alcohol / drugs' },
  { id: 'injury', label: 'Injury' },
  { id: 'allergic', label: 'Allergic reaction' },
  { id: 'diabetic', label: 'Diabetic' },
  { id: 'gi', label: 'Nausea / abdominal' },
  { id: 'behavioral', label: 'Behavioral / anxiety' },
  { id: 'obgyn', label: 'Pregnancy / OB' },
  { id: 'minor', label: 'Minor medical' },
  { id: 'non-medical', label: 'Non-medical' },
  { id: 'unclassified', label: 'Unclassified' },
] as const;

export type BuiltInComplaintCategoryId = (typeof COMPLAINT_CATEGORIES)[number]['id'];
/** A built-in category's id, or an admin-added one's (`c-<name>`). */
export type ComplaintCategoryId = string;

/** The organization's choices (Profile > Admin). */
export interface ComplaintCategoryConfig {
  /** Built-in categories not tracked: their words no longer count, and they aren't offered. */
  hidden: string[];
  /** Categories an admin added. */
  custom: { id: string; label: string }[];
  /** More words or phrases a category matches, by category id (`vomit*` matches any ending). */
  terms: Record<string, string[]>;
  /** Chief complaint fields take only a tracked category's name. */
  restrict: boolean;
}

export const DEFAULT_COMPLAINT_CONFIG: ComplaintCategoryConfig = { hidden: [], custom: [], terms: {}, restrict: false };

const UNCLASSIFIED = 'unclassified';
const BUILT_IN_LABELS = new Map<string, string>(COMPLAINT_CATEGORIES.map((c) => [c.id, c.label]));

/** The categories tracked, in order, with Unclassified last. */
export function trackedCategories(config: ComplaintCategoryConfig = DEFAULT_COMPLAINT_CONFIG): { id: string; label: string; custom?: true }[] {
  const hidden = new Set(config.hidden);
  return [
    ...COMPLAINT_CATEGORIES.filter((c) => c.id !== UNCLASSIFIED && !hidden.has(c.id)).map((c) => ({ id: c.id as string, label: c.label as string })),
    ...config.custom.map((c) => ({ id: c.id, label: c.label, custom: true as const })),
    { id: UNCLASSIFIED, label: BUILT_IN_LABELS.get(UNCLASSIFIED)! },
  ];
}

export function complaintCategoryLabel(id: string, config: ComplaintCategoryConfig = DEFAULT_COMPLAINT_CONFIG): string {
  return BUILT_IN_LABELS.get(id) ?? config.custom.find((c) => c.id === id)?.label ?? id;
}

/** Whether an id is a category: a built-in one, or one of the config's own. */
export function isComplaintCategory(id: unknown, config: ComplaintCategoryConfig = DEFAULT_COMPLAINT_CONFIG): id is ComplaintCategoryId {
  return typeof id === 'string' && (BUILT_IN_LABELS.has(id) || config.custom.some((c) => c.id === id));
}

/** Shorthand dispatchers type, written out. Keys are whole words after lowercasing. */
const ABBREVIATIONS: Record<string, string> = {
  cp: 'chest pain',
  sob: 'shortness of breath',
  dib: 'difficulty breathing',
  'n/v': 'nausea vomiting',
  'n/v/d': 'nausea vomiting diarrhea',
  nv: 'nausea vomiting',
  abd: 'abdominal',
  etoh: 'alcohol',
  loc: 'loss of consciousness',
  aloc: 'altered mental status',
  ams: 'altered mental status',
  sz: 'seizure',
  ha: 'headache',
  'h/a': 'headache',
  fx: 'fracture',
  lac: 'laceration',
  od: 'overdose',
  bgl: 'blood sugar',
  gsw: 'gunshot wound',
  mvc: 'vehicle collision',
  mva: 'vehicle collision',
  si: 'suicidal',
  cva: 'stroke',
  epi: 'epipen',
  inj: 'injury',
  'w/c': 'wheelchair',
};

/**
 * Phrases per category, in normalized words. A trailing `*` matches any ending (`vomit*`: vomiting, vomited).
 * A longer phrase outscores a shorter one, so "head injury" is an injury, not neurological.
 */
const PHRASES: Record<Exclude<BuiltInComplaintCategoryId, 'unclassified'>, string[]> = {
  cardiac: ['chest pain', 'chest tightness', 'chest pressure', 'palpitation*', 'cardiac*', 'heart*', 'arrest', 'cpr', 'aed', 'tachycardi*', 'irregular heartbeat'],
  respiratory: ['shortness of breath', 'difficulty breathing', 'trouble breathing', 'cant breathe', 'breathing', 'asthma*', 'wheez*', 'respiratory', 'inhaler', 'chok*', 'hyperventilat*', 'cough*'],
  neuro: ['seizure*', 'seizing', 'convuls*', 'stroke', 'facial droop', 'slurred speech', 'altered mental status', 'confus*', 'headache*', 'migraine*', 'numbness', 'weakness'],
  syncope: ['syncop*', 'faint*', 'passed out', 'pass out', 'near syncope', 'dizz*', 'lightheaded*', 'light headed', 'loss of consciousness', 'collaps*', 'unresponsive', 'vertigo', 'person down', 'man down', 'woman down'],
  heat: ['heat*', 'heat exhaustion', 'heat stroke', 'overheat*', 'dehydrat*', 'hypertherm*', 'sunburn*', 'hypotherm*', 'cold exposure', 'too hot'],
  intoxication: ['alcohol*', 'intox*', 'drunk', 'overdose*', 'drug*', 'narcotic*', 'marijuana', 'thc', 'edible*', 'mdma', 'ecstasy', 'molly', 'substance*', 'ingestion', 'too much to drink'],
  injury: ['fall', 'fell', 'trip*', 'injur*', 'injury', 'laceration*', 'cut', 'bleed*', 'abrasion*', 'fracture*', 'sprain*', 'strain*', 'ankle', 'knee', 'wrist', 'broken', 'dislocat*', 'head injury', 'hit', 'struck', 'assault*', 'fight', 'trauma*', 'burn*', 'vehicle collision', 'gunshot wound', 'stab*', 'wound*', 'bruis*', 'contusion*', 'twisted', 'rolled ankle', 'crush*', 'puncture*'],
  allergic: ['allerg*', 'anaphyla*', 'bee sting', 'sting*', 'stung', 'hives', 'epipen', 'epi pen', 'itch*', 'swollen lips', 'throat swelling'],
  diabetic: ['diabet*', 'hypoglycem*', 'hyperglycem*', 'low blood sugar', 'high blood sugar', 'blood sugar', 'insulin', 'sugar'],
  gi: ['nausea', 'nause*', 'vomit*', 'emesis', 'abdominal*', 'abdominal pain', 'stomach*', 'belly', 'diarrhea', 'food poisoning'],
  behavioral: ['anxiety', 'anxious', 'panic*', 'panic attack', 'psych*', 'suicid*', 'behavioral', 'agitat*', 'combative', 'hallucinat*', 'emotional', 'mental health', 'crying'],
  obgyn: ['pregnan*', 'labor', 'contractions', 'vaginal bleeding', 'miscarriage', 'menstrua*', 'period cramps'],
  minor: ['blister*', 'splinter*', 'bandaid*', 'band aid', 'eye', 'eyes', 'contact lens', 'foreign body', 'tooth*', 'earache', 'ear', 'sore throat', 'cold symptoms', 'medication*', 'meds', 'tylenol', 'ibuprofen', 'minor', 'sunscreen', 'ice pack', 'bug bite', 'insect bite', 'nosebleed*', 'epistaxis', 'rash', 'first aid', 'cramp*'],
  'non-medical': ['lost child', 'lost person', 'lost', 'missing', 'welfare check', 'check on', 'standby', 'stand by', 'assist', 'lift assist', 'information', 'wheelchair', 'escort', 'security', 'test call', 'found property'],
};

/** A built-in category's own words, as written in the dictionary (a trailing `*` matches any ending). None for added categories. */
export function builtInCategoryWords(id: string): readonly string[] {
  return (PHRASES as Record<string, string[]>)[id] ?? [];
}

/** When two categories score the same, the more urgent one wins. */
const TIE_ORDER: string[] = ['cardiac', 'respiratory', 'neuro', 'obgyn', 'allergic', 'diabetic', 'syncope', 'heat', 'intoxication', 'behavioral', 'injury', 'gi', 'minor', 'non-medical'];

const NEGATIONS = new Set(['no', 'not', 'denies', 'denied', 'neg', 'without', 'w/o']);
/** Age/sex shorthand ("60m", "m60", "yom") and filler that never names a complaint. */
const NOISE = /^(\d+[mf]?|[mf]\d+|\d+yo[mf]?|yo[mf]?|y\/o|pt|patient|c\/o|complains|of|and|with|w\/|the|a|an|at|in|on|to)$/;

interface Phrase {
  category: ComplaintCategoryId;
  words: string[];
  /** An admin's own words count double: they know their shorthand better than the built-in list. */
  weight?: number;
}

const toPhrase = (category: string, text: string): Phrase | null => {
  const words = complaintWords(text.replace(/\*$/, '')).map((w, i, all) => (i === all.length - 1 && text.trim().endsWith('*') ? `${w}*` : w));
  return words.length ? { category, words, weight: 2 } : null;
};

const BUILT_IN_PHRASES: Phrase[] = Object.entries(PHRASES).flatMap(([category, phrases]) => phrases.map((p) => ({ category, words: p.split(' ') })));

/** The phrases a config matches: tracked built-in ones, its added words, and every tracked category's own name. */
const phraseCache = new WeakMap<ComplaintCategoryConfig, Phrase[]>();
function phrasesFor(config: ComplaintCategoryConfig): Phrase[] {
  const cached = phraseCache.get(config);
  if (cached) return cached;
  const tracked = new Set(trackedCategories(config).map((c) => c.id));
  const list = [
    ...BUILT_IN_PHRASES.filter((p) => tracked.has(p.category)),
    ...Object.entries(config.terms).flatMap(([category, terms]) => (tracked.has(category) ? terms.map((t) => toPhrase(category, t)).filter((p): p is Phrase => !!p) : [])),
    ...config.custom.map((c) => toPhrase(c.id, c.label)).filter((p): p is Phrase => !!p),
  ];
  phraseCache.set(config, list);
  return list;
}

/** Lowercased words with shorthand written out and age/sex and filler words dropped. */
export function complaintWords(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[\s,;:.()!?+&"-]+/)
    .filter(Boolean);
  const words: string[] = [];
  for (const token of raw) {
    const expanded = ABBREVIATIONS[token];
    if (expanded) words.push(...expanded.split(' '));
    else if (!NOISE.test(token)) words.push(...token.split('/').filter(Boolean));
  }
  return words;
}

/** One typo (an insertion, deletion or substitution) in a word of five letters or more. */
function nearlyEqual(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    // Two letters swapped ("siezure") counts as one typo.
    if (a.length === b.length && a[i] === b[j + 1] && a[i + 1] === b[j]) {
      i += 2;
      j += 2;
      continue;
    }
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function wordMatches(pattern: string, word: string): boolean {
  if (pattern.endsWith('*')) {
    const stem = pattern.slice(0, -1);
    return word.startsWith(stem) || (stem.length >= 5 && nearlyEqual(stem, word.slice(0, stem.length)));
  }
  return nearlyEqual(pattern, word);
}

/** Each category's score for these words: the length of every phrase found, skipping ones just after "no"/"denies". */
function score(words: string[], into: Map<ComplaintCategoryId, number>, weight: number, matched: Set<string>, phrases: Phrase[]) {
  for (const phrase of phrases) {
    const n = phrase.words.length;
    for (let start = 0; start + n <= words.length; start++) {
      if (!phrase.words.every((p, k) => wordMatches(p, words[start + k]))) continue;
      const negated = (start > 0 && NEGATIONS.has(words[start - 1])) || (start > 1 && NEGATIONS.has(words[start - 2]));
      if (negated) continue;
      into.set(phrase.category, (into.get(phrase.category) ?? 0) + n * n * weight * (phrase.weight ?? 1));
      matched.add(phrase.words.join(' ').replace(/\*/g, ''));
      break;
    }
  }
}

export interface ComplaintGuess {
  category: ComplaintCategoryId;
  /** high: the chief complaint itself names it. low: only the notes do, or two categories came close. none: nothing matched. */
  confidence: 'high' | 'low' | 'none';
  /** The phrases that decided it, for the review. */
  matched: string[];
}

const tieRank = (id: string) => {
  const i = TIE_ORDER.indexOf(id);
  return i < 0 ? TIE_ORDER.length : i;
};

/** The tracked category whose own name a complaint is, ignoring case and spacing. */
function namedCategory(complaint: string | undefined, config: ComplaintCategoryConfig): string | null {
  const text = (complaint ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!text) return null;
  return trackedCategories(config).find((c) => c.id !== UNCLASSIFIED && c.label.toLowerCase() === text)?.id ?? null;
}

/** The category a chief complaint (and, failing that, its notes) points to. */
export function classifyComplaint(complaint: string | undefined, notes?: string, config: ComplaintCategoryConfig = DEFAULT_COMPLAINT_CONFIG): ComplaintGuess {
  // A complaint picked from the list is the category's own name.
  const named = namedCategory(complaint, config);
  if (named) return { category: named, confidence: 'high', matched: [complaint!.trim().toLowerCase()] };
  const phrases = phrasesFor(config);
  const scores = new Map<ComplaintCategoryId, number>();
  const matched = new Set<string>();
  score(complaintWords(complaint ?? ''), scores, 1, matched, phrases);
  const fromComplaint = scores.size > 0;
  if (!fromComplaint && notes) score(complaintWords(notes), scores, 1, matched, phrases);
  if (!scores.size) return { category: UNCLASSIFIED, confidence: 'none', matched: [] };

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1] || tieRank(a[0]) - tieRank(b[0]));
  const [best, runnerUp] = ranked;
  const close = !!runnerUp && runnerUp[1] >= best[1];
  return { category: best[0], confidence: fromComplaint && !close ? 'high' : 'low', matched: [...matched] };
}

/** A call's category: the one set in review, else the guess. */
export function callComplaintCategory(call: Pick<Call, 'chiefComplaint' | 'notes' | 'complaintCategory'>, config: ComplaintCategoryConfig = DEFAULT_COMPLAINT_CONFIG): ComplaintCategoryId {
  if (isComplaintCategory(call.complaintCategory, config)) return call.complaintCategory;
  return classifyComplaint(call.chiefComplaint, call.notes, config).category;
}

/**
 * The tracked categories to offer for what's typed, best first: a name that starts with it (or a word in it that
 * does), then the dictionary's matches (shorthand, endings and one typo), then the rest. Nothing typed offers
 * them all in order. Unclassified is never offered.
 */
export function suggestComplaintCategories(text: string, config: ComplaintCategoryConfig = DEFAULT_COMPLAINT_CONFIG): { id: string; label: string }[] {
  const options = trackedCategories(config).filter((c) => c.id !== UNCLASSIFIED);
  const typed = text.trim().toLowerCase();
  if (!typed) return options;
  const scores = new Map<string, number>();
  score(complaintWords(typed), scores, 1, new Set(), phrasesFor(config));
  const rank = (c: { id: string; label: string }) => {
    const label = c.label.toLowerCase();
    if (label.startsWith(typed)) return 1000;
    if (label.split(/[\s/]+/).some((w) => w.startsWith(typed))) return 500;
    return scores.get(c.id) ?? 0;
  };
  return options
    .map((c, i) => ({ c, r: rank(c), i }))
    .filter((x) => x.r > 0)
    .sort((a, b) => b.r - a.r || a.i - b.i)
    .map((x) => x.c);
}

/** How many calls fall in each category, largest first; empty categories left out. */
export function complaintCategoryCounts(
  calls: Pick<Call, 'chiefComplaint' | 'notes' | 'complaintCategory'>[],
  config: ComplaintCategoryConfig = DEFAULT_COMPLAINT_CONFIG,
): { id: ComplaintCategoryId; label: string; count: number }[] {
  const counts = new Map<ComplaintCategoryId, number>();
  for (const call of calls) {
    const id = callComplaintCategory(call, config);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  // A category set in review and no longer tracked still counts, under its own name.
  const listed = trackedCategories(config);
  const extra = [...counts.keys()].filter((id) => !listed.some((c) => c.id === id)).map((id) => ({ id, label: complaintCategoryLabel(id, config) }));
  return [...listed, ...extra]
    .filter((c) => counts.has(c.id))
    .map((c) => ({ id: c.id, label: c.label, count: counts.get(c.id)! }))
    .sort((a, b) => b.count - a.count);
}

/** The review's rows: calls grouped by the same complaint wording, least certain first. */
export interface ComplaintReviewRow {
  /** The complaint as most of its calls typed it. */
  text: string;
  callIds: string[];
  guess: ComplaintGuess;
  /** The category every call in the group shares, or 'mixed' when some were changed one by one. */
  category: ComplaintCategoryId | 'mixed';
  reviewed: boolean;
}

const CONFIDENCE_ORDER = { none: 0, low: 1, high: 2 } as const;

export function complaintReviewRows(
  calls: Pick<Call, 'id' | 'chiefComplaint' | 'notes' | 'complaintCategory'>[],
  config: ComplaintCategoryConfig = DEFAULT_COMPLAINT_CONFIG,
): ComplaintReviewRow[] {
  const groups = new Map<string, Pick<Call, 'id' | 'chiefComplaint' | 'notes' | 'complaintCategory'>[]>();
  for (const call of calls) {
    const key = complaintWords(call.chiefComplaint ?? '').join(' ') || (call.chiefComplaint ?? '').trim().toLowerCase();
    const list = groups.get(key);
    if (list) list.push(call);
    else groups.set(key, [call]);
  }
  const rows: ComplaintReviewRow[] = [];
  for (const group of groups.values()) {
    const first = group[0];
    const guess = classifyComplaint(first.chiefComplaint, group.map((c) => c.notes).filter(Boolean).join(' '), config);
    const categories = new Set(group.map((c) => callComplaintCategory(c, config)));
    rows.push({
      text: (first.chiefComplaint ?? '').trim() || '(no complaint)',
      callIds: group.map((c) => c.id),
      guess,
      category: categories.size === 1 ? [...categories][0] : 'mixed',
      reviewed: group.every((c) => isComplaintCategory(c.complaintCategory, config)),
    });
  }
  return rows.sort(
    (a, b) =>
      Number(a.reviewed) - Number(b.reviewed) ||
      CONFIDENCE_ORDER[a.guess.confidence] - CONFIDENCE_ORDER[b.guess.confidence] ||
      b.callIds.length - a.callIds.length ||
      a.text.localeCompare(b.text)
  );
}

/** The calls with a category set in review; `category` null clears it back to the guess. */
export function withComplaintCategory<C extends Pick<Call, 'id' | 'complaintCategory'>>(calls: C[], callIds: string[], category: ComplaintCategoryId | null): C[] {
  const ids = new Set(callIds);
  return calls.map((call) => {
    if (!ids.has(call.id)) return call;
    const next = { ...call };
    if (category) next.complaintCategory = category;
    else delete next.complaintCategory;
    return next;
  });
}

/** Calls per 1,000 attendees, kept to three decimals like the other rates; null without a positive attendance. */
export function callsPerThousand(callCount: number, attendance: number | undefined): number | null {
  if (!attendance || attendance <= 0) return null;
  return Math.round((callCount / attendance) * 1_000_000) / 1000;
}

/** A per-1,000 rate as the summary shows it: two decimals under 10, one above, a dash without attendance. */
export function formatPerThousand(v: number | null | undefined): string {
  if (v === null || v === undefined) return '–';
  return v < 10 ? v.toFixed(2) : v.toFixed(1);
}
