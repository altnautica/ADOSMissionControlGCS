/**
 * @module i18n/words
 * @description Turns a message key and its values into text. Code that runs
 * outside a component takes one, scoped to its own part of the catalog.
 * @license GPL-3.0-only
 */

export type Words = (key: string, values?: Record<string, string | number>) => string;
