/**
 * A tile plays at once when it appears and closes five seconds after it leaves.
 *
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubIntersectionObserver } from "../../../../../tests/helpers/fake-intersection-observer";
import { useLingeringVisibility } from "../use-lingering-visibility";

function Probe() {
  const ref = useRef<HTMLDivElement>(null);
  return <div ref={ref}>{useLingeringVisibility(ref) ? "plays" : "closed"}</div>;
}

describe("useLingeringVisibility", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.unstubAllGlobals());

  function mount() {
    const screen = stubIntersectionObserver({ onScreen: false });
    const { container } = render(<Probe />);
    const el = container.firstElementChild!;
    return { el, show: (ratio: number) => screen.show(el, ratio) };
  }

  it("is closed until it is on screen", () => {
    const { el, show } = mount();
    expect(el.textContent).toBe("closed");
    show(0.5);
    expect(el.textContent).toBe("plays");
  });

  it("does not count touching the edge of the page as on screen", () => {
    const { el, show } = mount();
    show(0);
    expect(el.textContent).toBe("closed");
  });

  it("closes five seconds after it left, counted from when it left", () => {
    const { el, show } = mount();
    show(1);
    show(0);
    act(() => void vi.advanceTimersByTime(3_000));
    show(0);
    act(() => void vi.advanceTimersByTime(1_999));
    expect(el.textContent).toBe("plays");
    act(() => void vi.advanceTimersByTime(1));
    expect(el.textContent).toBe("closed");
  });

  it("keeps playing when it comes back in time", () => {
    const { el, show } = mount();
    show(1);
    show(0);
    act(() => void vi.advanceTimersByTime(4_000));
    show(1);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(el.textContent).toBe("plays");
  });
});
