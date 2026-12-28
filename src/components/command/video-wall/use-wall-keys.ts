/**
 * @module video-wall/use-wall-keys
 * @description The wall's keys: 1-9 enlarge a tile of the page, Escape returns,
 * Enter opens the enlarged drone, Page Up and Page Down turn the page. A text
 * field, an open list or dialog and a modifier keep their keys.
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";
import { controlOwnsKey, shortcutBlocked } from "@/lib/keyboard-scope";

/** Each returns whether it used the key; an unused key stays the browser's. */
export interface WallKeyActions {
  enlargeNth: (index: number) => boolean;
  shrink: () => boolean;
  openEnlarged: () => boolean;
  turnPage: (by: 1 | -1) => boolean;
}

export function useWallKeys(actions: WallKeyActions): void {
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shortcutBlocked(e) || controlOwnsKey(e.target, e.key)) return;
      const act = latest.current;
      let used = false;
      if (/^[1-9]$/.test(e.key)) used = act.enlargeNth(Number(e.key) - 1);
      else if (e.key === "Escape") used = act.shrink();
      else if (e.key === "Enter") used = act.openEnlarged();
      else if (e.key === "PageDown") used = act.turnPage(1);
      else if (e.key === "PageUp") used = act.turnPage(-1);
      if (used) e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
