/**
 * @module lib/search-items
 * @description The matcher the settings searches share: which entries hold
 * every word typed, best match first.
 * @license GPL-3.0-only
 */

export interface SearchItem {
  key: string;
  page: string;
  /** Set for a field; the page itself otherwise. */
  param?: string;
  label: string;
  /** Where it is: the page, or page and group. */
  path: string;
  /** Lowercase text it is found by, beyond the label. */
  words: string;
}

const LIMIT = 40;

/** Matches that hold every word typed, the ones whose label starts with it first. */
export function searchItems(items: readonly SearchItem[], query: string): SearchItem[] {
  const typed = query.trim().toLowerCase();
  if (!typed) return [];
  const parts = typed.split(/\s+/);
  const rank = (item: SearchItem) => {
    const label = item.label.toLowerCase();
    if (label.startsWith(typed)) return item.param ? 1 : 0;
    if (item.param?.toLowerCase().startsWith(typed)) return 2;
    return label.includes(typed) ? 3 : 4;
  };
  return items
    .filter((item) => parts.every((part) => item.label.toLowerCase().includes(part) || item.words.includes(part)))
    .map((item) => ({ item, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, LIMIT)
    .map(({ item }) => item);
}
