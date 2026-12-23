/**
 * Bring an element into view by scrolling only the area that holds it.
 *
 * `scrollIntoView` scrolls every ancestor that clips, `overflow-hidden` ones
 * included: a search result on a long page pushed the app's own header off the
 * screen, and nothing on the page could scroll it back.
 *
 * @license GPL-3.0-only
 */
interface RevealOptions {
  behavior?: ScrollBehavior;
  block?: "center" | "nearest" | "start";
}

export function revealIn(scroller: HTMLElement, target: HTMLElement, options: RevealOptions = {}): void {
  const { behavior = "auto", block = "center" } = options;
  const s = scroller.getBoundingClientRect();
  const r = target.getBoundingClientRect();
  const top = r.top - s.top - scroller.clientTop;
  const bottom = top + r.height;
  let by = 0;
  if (block === "start") by = top - (parseFloat(getComputedStyle(target).scrollMarginTop) || 0);
  else if (block === "center") by = top + r.height / 2 - scroller.clientHeight / 2;
  else if (top < 0) by = top;
  else if (bottom > scroller.clientHeight) by = Math.min(bottom - scroller.clientHeight, top);
  if (by === 0) return;
  const next = scroller.scrollTop + by;
  // jsdom has no scrollTo on elements, and an instant move needs none.
  if (behavior === "smooth" && scroller.scrollTo) scroller.scrollTo({ top: next, behavior });
  else scroller.scrollTop = next;
}

/** {@link revealIn} for a target that does not know what scrolls it: the
 * nearest ancestor the operator could scroll by hand. */
export function revealInScroller(target: HTMLElement, options?: RevealOptions): void {
  for (let el = target.parentElement; el; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight) continue;
    const { overflowY } = getComputedStyle(el);
    if (overflowY === "auto" || overflowY === "scroll") {
      revealIn(el, target, options);
      return;
    }
  }
}
