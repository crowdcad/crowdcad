/**
 * What typing into a suggested value leaves: only what was typed (the suggestion is dropped). A delete clears it;
 * a whole replacement (select all, then type or paste) is kept as is.
 */
export function typedOverSuggestion(suggestion: string, next: string): string {
  if (next === suggestion) return next;
  let start = 0;
  while (start < suggestion.length && start < next.length && next[start] === suggestion[start]) start++;
  let end = 0;
  while (end < suggestion.length - start && end < next.length - start && next[next.length - 1 - end] === suggestion[suggestion.length - 1 - end]) end++;
  // The text between the unchanged start and end is what was typed; none means part of the suggestion was deleted.
  return next.slice(start, next.length - end);
}
