/**
 * @module video-wall/use-lingering-visibility
 * @description Whether an element is on screen, or was a moment ago. It turns
 * true at once and false only after `lingerMs` out of view, so scrolling back
 * finds the picture still playing.
 * @license GPL-3.0-only
 */

import { useEffect, useState, type RefObject } from "react";

export const TILE_LINGER_MS = 5_000;

export function useLingeringVisibility(ref: RefObject<HTMLElement | null>, lingerMs = TILE_LINGER_MS): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        // A tile that only touches the edge of the next page intersects with a
        // ratio of zero; it is not on screen.
        if (entries[entries.length - 1].intersectionRatio > 0) {
          clearTimeout(timer);
          timer = undefined;
          setVisible(true);
        } else {
          timer ??= setTimeout(() => {
            timer = undefined;
            setVisible(false);
          }, lingerMs);
        }
      },
      { threshold: [0, 0.01] },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [ref, lingerMs]);
  return visible;
}
