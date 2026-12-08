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

export type ComplaintCategoryId = (typeof COMPLAINT_CATEGORIES)[number]['id'];

const LABELS = new Map<string, string>(COMPLAINT_CATEGORIES.map((c) => [c.id, c.label]));
export const complaintCategoryLabel = (id: string): string => LABELS.get(id) ?? id;
export const isComplaintCategory = (id: unknown): id is ComplaintCategoryId => typeof id === 'string' && LABELS.has(id);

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
const PHRASES: Record<Exclude<ComplaintCategoryId, 'unclassified'>, string[]> = {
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

/** When two categories score the same, the more urgent one wins. */
const TIE_ORDER: ComplaintCategoryId[] = ['cardiac', 'respiratory', 'neuro', 'obgyn', 'allergic', 'diabetic', 'syncope', 'heat', 'intoxication', 'behavioral', 'injury', 'gi', 'minor', 'non-medical'];

const NEGATIONS = new Set(['no', 'not', 'denies', 'denied', 'neg', 'without', 'w/o']);
/** Age/sex shorthand ("60m", "m60", "yom") and filler that never names a complaint. */
const NOISE = /^(\d+[mf]?|[mf]\d+|\d+yo[mf]?|yo[mf]?|y\/o|pt|patient|c\/o|complains|of|and|with|w\/|the|a|an|at|in|on|to)$/;

interface Phrase {
  category: ComplaintCategoryId;
  words: string[];
}

const PHRASE_LIST: Phrase[] = Object.entries(PHRASES).flatMap(([category, phrases]) =>
  phrases.map((p) => ({ category: category as ComplaintCategoryId, words: p.split(' ') }))
);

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
function score(words: string[], into: Map<ComplaintCategoryId, number>, weight: number, matched: Set<string>) {
  for (const phrase of PHRASE_LIST) {
    const n = phrase.words.length;
    for (let start = 0; start + n <= words.length; start++) {
      if (!phrase.words.every((p, k) => wordMatches(p, words[start + k]))) continue;
      const negated = (start > 0 && NEGATIONS.has(words[start - 1])) || (start > 1 && NEGATIONS.has(words[start - 2]));
      if (negated) continue;
      into.set(phrase.category, (into.get(phrase.category) ?? 0) + n * n * weight);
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

/** The category a chief complaint (and, failing that, its notes) points to. */
export function classifyComplaint(complaint: string | undefined, notes?: string): ComplaintGuess {
  const scores = new Map<ComplaintCategoryId, number>();
  const matched = new Set<string>();
  score(complaintWords(complaint ?? ''), scores, 1, matched);
  const fromComplaint = scores.size > 0;
  if (!fromComplaint && notes) score(complaintWords(notes), scores, 1, matched);
  if (!scores.size) return { category: 'unclassified', confidence: 'none', matched: [] };

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1] || TIE_ORDER.indexOf(a[0]) - TIE_ORDER.indexOf(b[0]));
  const [best, runnerUp] = ranked;
  const close = !!runnerUp && runnerUp[1] >= best[1];
  return { category: best[0], confidence: fromComplaint && !close ? 'high' : 'low', matched: [...matched] };
}

/** A call's category: the one set in review, else the guess. */
export function callComplaintCategory(call: Pick<Call, 'chiefComplaint' | 'notes' | 'complaintCategory'>): ComplaintCategoryId {
  if (isComplaintCategory(call.complaintCategory)) return call.complaintCategory;
  return classifyComplaint(call.chiefComplaint, call.notes).category;
}

/** How many calls fall in each category, largest first; empty categories left out. */
export function complaintCategoryCounts(calls: Pick<Call, 'chiefComplaint' | 'notes' | 'complaintCategory'>[]): { id: ComplaintCategoryId; label: string; count: number }[] {
  const counts = new Map<ComplaintCategoryId, number>();
  for (const call of calls) {
    const id = callComplaintCategory(call);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return COMPLAINT_CATEGORIES.filter((c) => counts.has(c.id))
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

export function complaintReviewRows(calls: Pick<Call, 'id' | 'chiefComplaint' | 'notes' | 'complaintCategory'>[]): ComplaintReviewRow[] {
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
    const guess = classifyComplaint(first.chiefComplaint, group.map((c) => c.notes).filter(Boolean).join(' '));
    const categories = new Set(group.map(callComplaintCategory));
    rows.push({
      text: (first.chiefComplaint ?? '').trim() || '(no complaint)',
      callIds: group.map((c) => c.id),
      guess,
      category: categories.size === 1 ? [...categories][0] : 'mixed',
      reviewed: group.every((c) => isComplaintCategory(c.complaintCategory)),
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

/** Calls per 1,000 attendees, to one decimal; null without a positive attendance. */
export function callsPerThousand(callCount: number, attendance: number | undefined): number | null {
  if (!attendance || attendance <= 0) return null;
  return Math.round((callCount / attendance) * 10_000) / 10;
}
