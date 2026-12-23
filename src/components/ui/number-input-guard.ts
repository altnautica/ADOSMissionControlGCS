/**
 * @module ui/number-input-guard
 * @description The browser steps a focused number field when the wheel turns
 * over it, so scrolling a page past a field changed the setting in it.
 * @license GPL-3.0-only
 */

import type { WheelEvent } from "react";

/** `onWheel` of a number field: let go of the field, so the wheel scrolls the page. */
export function blurOnWheel(e: WheelEvent<HTMLInputElement>): void {
  e.currentTarget.blur();
}
