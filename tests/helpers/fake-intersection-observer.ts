/**
 * An `IntersectionObserver` a test drives: nothing is on screen until the test
 * says so, or everything is from the start.
 *
 * @license GPL-3.0-only
 */

import { act } from "@testing-library/react";
import { vi } from "vitest";

type Watch = { callback: IntersectionObserverCallback; el: Element };

export function stubIntersectionObserver({ onScreen }: { onScreen: boolean }) {
  const watches = new Set<Watch>();
  const tell = (watch: Watch, ratio: number) =>
    watch.callback(
      [{ target: watch.el, intersectionRatio: ratio, isIntersecting: true } as unknown as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      private readonly own = new Set<Watch>();
      constructor(private readonly callback: IntersectionObserverCallback) {}
      observe(el: Element) {
        const watch = { callback: this.callback, el };
        watches.add(watch);
        this.own.add(watch);
        if (onScreen) tell(watch, 1);
      }
      disconnect() {
        for (const watch of this.own) watches.delete(watch);
      }
    },
  );
  return {
    /** Report how much of `el` is on screen, 0-1. */
    show(el: Element, ratio: number) {
      act(() => {
        for (const watch of watches) if (watch.el === el) tell(watch, ratio);
      });
    },
  };
}
