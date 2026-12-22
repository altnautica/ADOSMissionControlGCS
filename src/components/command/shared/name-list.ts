/**
 * @module shared/name-list
 * @description The targets of a fleet action, named for a confirmation. The
 * first few are listed and the rest counted, so a long list never reads as if
 * the names shown were all of them.
 * @license GPL-3.0-only
 */

const LISTED = 5;

/** `more` words the remainder, e.g. "+3 more". */
export function nameList(names: readonly string[], more: (count: number) => string): string {
  const listed = names.slice(0, LISTED).join(", ");
  return names.length > LISTED ? `${listed} ${more(names.length - LISTED)}` : listed;
}
