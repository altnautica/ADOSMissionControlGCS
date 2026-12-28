/**
 * @module video-wall/use-tile-double-click
 * @description Opens the drone a double-click began on. The first click enlarges
 * a tile and may put another one under the pointer, so the rest of the
 * double-click arrives at whatever stands there now. Those clicks are kept from
 * it, and the double-click counts for the tile that took the first.
 *
 * It listens on the window, before any control on the wall, because a first
 * click outside the wall counts too: the second one must then open nothing.
 * @license GPL-3.0-only
 */

import { useEffect, type RefObject } from "react";

/** Marks the button that covers a tile; its value is the tile's device id. */
export const TILE_BUTTON_ATTR = "data-wall-tile";

/** `onOpen` must be stable. */
export function useTileDoubleClick(wallRef: RefObject<HTMLElement | null>, onOpen: (deviceId: string) => void): void {
  useEffect(() => {
    let first: Element | null = null;
    const onWall = (e: MouseEvent) => e.target instanceof Element && wallRef.current?.contains(e.target) === true;

    const onClick = (e: MouseEvent) => {
      const control = e.target instanceof Element ? e.target.closest("button") : null;
      if (e.detail <= 1) {
        first = control;
        return;
      }
      // A button pressed twice in a row, such as Pause, takes both presses.
      const samePlainButton = control !== null && control === first && !control.hasAttribute(TILE_BUTTON_ATTR);
      if (onWall(e) && !samePlainButton) e.stopPropagation();
    };
    const onDoubleClick = (e: MouseEvent) => {
      const deviceId = first?.getAttribute(TILE_BUTTON_ATTR);
      if (deviceId && onWall(e)) onOpen(deviceId);
    };

    window.addEventListener("click", onClick, true);
    window.addEventListener("dblclick", onDoubleClick, true);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("dblclick", onDoubleClick, true);
    };
  }, [wallRef, onOpen]);
}
