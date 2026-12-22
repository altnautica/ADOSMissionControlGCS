/**
 * @module keyboard-scope
 * @description Whether a page-level shortcut may act on a key press. Every
 * page dispatcher asks here, so a dialog, a text field or a browser chord is
 * never overridden by a single-letter shortcut.
 * @license GPL-3.0-only
 */

import { isTypingTarget } from "@/lib/utils";

/**
 * True while a modal dialog is shown. A hidden one does not count: the 3D
 * view's map widget keeps its closed attribution dialog in the DOM.
 */
export function modalShown(): boolean {
  return Array.from(document.querySelectorAll('[aria-modal="true"]')).some((el) => {
    for (let n: Element | null = el; n; n = n.parentElement) {
      if (getComputedStyle(n).display === "none") return false;
    }
    return true;
  });
}

/** True when a plain-key page shortcut must leave this press alone. */
export function shortcutBlocked(e: KeyboardEvent): boolean {
  return (
    e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target) || modalShown()
  );
}

/** An open list takes every key: letters jump to an entry, Escape closes it. */
const OPEN_LIST = '[role="menu"], [role="listbox"], [role="combobox"][aria-expanded="true"]';
/** A press of Space or Enter activates these. */
const PRESSABLE =
  'button, a[href], summary, [role="button"], [role="tab"], [role="radio"], [role="combobox"], [role="switch"]';
/** The arrow keys, Home and End move within these. */
const ARROW_DRIVEN = '[role="tab"], [role="radio"], [role="combobox"]';
const ARROW_KEYS: ReadonlySet<string> = new Set([
  "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End",
]);

/** True when the focused control uses `key` itself, so the page must not take it. */
export function controlOwnsKey(target: EventTarget | null, key: string): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(OPEN_LIST)) return true;
  if (key === " " || key === "Enter") return target.closest(PRESSABLE) !== null;
  return ARROW_KEYS.has(key) && target.closest(ARROW_DRIVEN) !== null;
}
