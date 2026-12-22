/**
 * @module row-actions
 * @description Classes for the buttons at the right end of a library row. They
 * are always in the tab order; a pointer sees them on the hovered row, the
 * keyboard on the row that holds focus, and a touch screen all the time.
 * @license GPL-3.0-only
 */

export const ROW_ACTIONS =
  "absolute top-1.5 right-1 flex items-center opacity-0 transition-opacity duration-press group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100";

export const ROW_ACTION =
  "flex size-7 cursor-pointer items-center justify-center rounded-md text-text-tertiary transition-colors duration-press hover:bg-bg-tertiary hover:text-text-primary focus-ring";
