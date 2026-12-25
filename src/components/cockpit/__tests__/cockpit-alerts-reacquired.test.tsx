/**
 * The follow's own banners: the re-acquired advisory, worded from the event
 * and gone after 4 s, and the warning that names why a follow stopped.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import messages from "../../../../locales/en.json";
import { CockpitAlerts, REACQUIRED_ADVISORY_MS } from "@/components/cockpit/CockpitAlerts";
import { specString } from "@/lib/cockpit/spec-strings";
import { FOLLOW_STOPPED_SHOW_MS } from "@/lib/hud/follow-words";
import { useNavStreamStore } from "@/stores/nav-stream-store";
import { followState } from "./follow-fixtures";

const DRONE = "node:d1";

function renderAlerts() {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CockpitAlerts droneId={DRONE} />
    </NextIntlClientProvider>,
  );
}

const advisory = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-testid='cockpit-alert-reacquired']");

describe("CockpitAlerts re-acquired advisory", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useNavStreamStore.getState().clear(DRONE);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows the re-acquired advisory for 4 s", () => {
    const { container } = renderAlerts();
    expect(advisory(container)).toBeNull();
    act(() => {
      useNavStreamStore
        .getState()
        .pushFollowEvent(DRONE, { topic: "follow.reacquired", trackId: 15, similarity: 0.862, gapS: 1.8, mahalanobis: null, phase: null });
    });
    const el = advisory(container)!;
    expect(el.getAttribute("data-level")).toBe("advisory");
    expect(el.textContent).toContain(specString("follow.reacquired_toast", { id: 15, sim: "0.86", gap: "1.8" }));

    act(() => {
      vi.advanceTimersByTime(REACQUIRED_ADVISORY_MS + 50);
    });
    expect(advisory(container)).toBeNull();
  });

  it("warns with the reason when the follow stopped", () => {
    const { container } = renderAlerts();
    const banner = () => container.querySelector<HTMLElement>("[data-testid='cockpit-alert-follow-stopped']");
    act(() => {
      useNavStreamStore.getState().pushFollowEvent(DRONE, { topic: "follow.stopped", reason: "link-loss" });
    });
    expect(banner()?.getAttribute("data-level")).toBe("warning");
    expect(banner()?.textContent).toContain("Follow stopped: Link to the drone lost");
    act(() => {
      vi.advanceTimersByTime(FOLLOW_STOPPED_SHOW_MS + 50);
    });
    expect(banner()).toBeNull();
  });

  it("names what hid the subject during the recovery", () => {
    const { container } = renderAlerts();
    act(() => {
      useNavStreamStore.getState().setFollow(DRONE, followState({ phase: "searching", occluder: { ne: [1, 2], kind: "narrow" } }));
      vi.advanceTimersByTime(20);
    });
    act(() => {
      useNavStreamStore.getState().setFollow(DRONE, followState({ phase: "following", trackId: 15 }));
      useNavStreamStore
        .getState()
        .pushFollowEvent(DRONE, { topic: "follow.reacquired", trackId: 15, similarity: 0.862, gapS: 1.8, mahalanobis: null, phase: null });
    });
    expect(advisory(container)!.textContent).toContain(
      `${specString("follow.reacquired_toast", { id: 15, sim: "0.86", gap: "1.8" })} · ${specString("follow.occluder.narrow")}`,
    );
  });

  it("does not raise an advisory for a lost event or an old event", () => {
    act(() => {
      useNavStreamStore
        .getState()
        .pushFollowEvent(DRONE, { topic: "follow.reacquired", trackId: 15, similarity: 0.9, gapS: 1, mahalanobis: null, phase: null }, Date.now() - 10_000);
    });
    const { container } = renderAlerts();
    expect(advisory(container)).toBeNull();
    act(() => {
      useNavStreamStore.getState().pushFollowEvent(DRONE, { topic: "follow.lost", trackId: 15, reason: "lock_lost", awaitingOperator: false, holdNe: null });
    });
    expect(advisory(container)).toBeNull();
  });
});
