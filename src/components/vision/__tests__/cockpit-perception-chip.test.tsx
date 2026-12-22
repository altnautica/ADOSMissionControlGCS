import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CockpitPerceptionChip } from "@/components/vision/CockpitPerceptionChip";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useVisionDetectionsStore } from "@/stores/vision-detections-store";
import { VISION_NOT_RUNNING_COPY } from "@/lib/agent/vision-detections-ws";

const DRONE = "node:d1";

/** One node's own capability reading, as this browser remembers it. */
function setCaps(caps: Record<string, unknown>, deviceId = "d1") {
  useAgentCapabilitiesStore.setState({ byDevice: { [deviceId]: caps } } as never);
}

/** Seed one detection batch aged `ageMs` in the past (0 = fresh, >2000 = stale). */
function seedBatch(ageMs: number) {
  useVisionDetectionsStore.setState({
    batches: {
      [DRONE]: {
        cameraId: "uvc-0",
        frameId: 1,
        frameWidth: 640,
        frameHeight: 480,
        receivedAt: Date.now() - ageMs,
        detections: [],
      },
    },
  } as never);
}

function chip(): HTMLElement | null {
  return document.querySelector('[data-cockpit-widget="perception-health"]');
}

describe("CockpitPerceptionChip", () => {
  beforeEach(() => {
    useVisionDetectionsStore.getState().clear();
    setCaps({});
  });
  afterEach(cleanup);

  it("renders nothing when there is no feed and no running tier", () => {
    render(<CockpitPerceptionChip droneId={DRONE} />);
    expect(chip()).toBeNull();
  });

  it("shows LOCAL with a fresh feed dot when a batch is flowing", () => {
    seedBatch(0);
    setCaps({ perceptionTier: "local" });
    render(<CockpitPerceptionChip droneId={DRONE} />);
    const el = chip();
    expect(el).not.toBeNull();
    expect(el!.getAttribute("data-feed-state")).toBe("fresh");
    expect(el!.className).toContain("fresh");
    expect(screen.getByText("LOCAL")).toBeTruthy();
  });

  it("does not show another node's tier", () => {
    seedBatch(0);
    setCaps({ perceptionTier: "offload", perceptionOffloadTarget: "other.local" }, "d2");
    render(<CockpitPerceptionChip droneId={DRONE} />);
    expect(screen.queryByText("OFFLOAD")).toBeNull();
    expect(screen.queryByText(/other\.local/)).toBeNull();
  });

  it("shows OFFLOAD with the workstation target when offloading", () => {
    seedBatch(0);
    setCaps({
      perceptionTier: "offload",
      perceptionOffloadTarget: "forge-1.local:8092",
    });
    render(<CockpitPerceptionChip droneId={DRONE} />);
    expect(screen.getByText("OFFLOAD")).toBeTruthy();
    expect(screen.getByText(/forge-1\.local:8092/)).toBeTruthy();
  });

  it("escalates a LIVE feed that went stale to 'Perception feed stale' (warn)", () => {
    seedBatch(5000);
    setCaps({ perceptionTier: "local" });
    render(<CockpitPerceptionChip droneId={DRONE} />);
    const el = chip();
    expect(el!.getAttribute("data-feed-state")).toBe("stale");
    expect(el!.className).toContain("warn");
    expect(screen.getByText("Perception feed stale")).toBeTruthy();
  });

  it("escalates a stale OFFLOAD feed to 'Offload link lost' (crit)", () => {
    seedBatch(5000);
    setCaps({ perceptionTier: "offload" });
    render(<CockpitPerceptionChip droneId={DRONE} />);
    const el = chip();
    expect(el!.className).toContain("crit");
    expect(screen.getByText("Offload link lost")).toBeTruthy();
  });

  it("shows an idle (grey, no reason) chip when a tier is set but no feed started", () => {
    setCaps({ perceptionTier: "local" });
    render(<CockpitPerceptionChip droneId={DRONE} />);
    const el = chip();
    expect(el).not.toBeNull();
    expect(el!.getAttribute("data-feed-state")).toBe("idle");
    // No stale escalation when a feed never started (that is "no detections yet").
    expect(screen.queryByText("Perception feed stale")).toBeNull();
    expect(screen.getByText("LOCAL")).toBeTruthy();
  });

  it("reads 'Vision not running' (warn) when the agent reports the engine unavailable", () => {
    useVisionDetectionsStore.getState().setVisionAvailable(DRONE, false);
    render(<CockpitPerceptionChip droneId={DRONE} />);
    const el = chip();
    expect(el).not.toBeNull();
    expect(el!.getAttribute("data-feed-state")).toBe("not-running");
    expect(el!.className).toContain("warn");
    expect(screen.getByText(VISION_NOT_RUNNING_COPY)).toBeTruthy();
  });

  it("drops the not-running copy the moment a batch arrives again", () => {
    setCaps({ perceptionTier: "local" });
    useVisionDetectionsStore.getState().setVisionAvailable(DRONE, false);
    render(<CockpitPerceptionChip droneId={DRONE} />);
    expect(screen.getByText(VISION_NOT_RUNNING_COPY)).toBeTruthy();

    act(() =>
      useVisionDetectionsStore.getState().setBatch(DRONE, {
        modelId: "person",
        cameraId: "uvc-0",
        frameId: 1,
        tsMs: Date.now(),
        frameWidth: 640,
        frameHeight: 480,
        detections: [],
      }),
    );
    expect(screen.queryByText(VISION_NOT_RUNNING_COPY)).toBeNull();
    expect(chip()!.getAttribute("data-feed-state")).toBe("fresh");
  });
});
