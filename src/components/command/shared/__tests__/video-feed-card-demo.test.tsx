/**
 * @license GPL-3.0-only
 *
 * In demo mode the Overview video card plays the node's synthetic feed, the
 * same one the cockpit paints, instead of dialling transports that cannot
 * exist; the transport menu still switches it, and Off turns it off.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const demo = vi.hoisted(() => ({ on: true }));
vi.mock("@/hooks/use-demo-mode", () => ({ useDemoMode: () => demo.on }));
vi.mock("@/hooks/use-video-latency-poll", () => ({ useVideoLatencyPoll: () => {} }));

import messages from "../../../../../locales/en.json";
import { VideoFeedCard } from "../VideoFeedCard";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useSettingsStore } from "@/stores/settings-store";
import { useVideoStore } from "@/stores/video-store";
import { useVideoStreamsStore } from "@/stores/video-streams-store";

const DRONE = "node:d1";

function renderCard(downlink = false) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <VideoFeedCard droneId={DRONE} downlink={downlink} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  demo.on = true;
  useVideoStreamsStore.getState().clear();
  useSettingsStore.setState({ videoTransportMode: "auto" });
  useAgentCapabilitiesStore.setState({
    cameras: [],
    videoStreams: [
      { id: "main", role: "eo", codec: "h264", whepUrl: "http://192.168.4.1:8889/main/whep" },
      { id: "ir", role: "ir", codec: "h264", whepUrl: "http://192.168.4.1:8889/ir/whep" },
    ],
  });
});
afterEach(cleanup);

describe("VideoFeedCard demo feed", () => {
  it("plays the node's demo feed under the transport menu", () => {
    const { container } = renderCard();
    expect(container.querySelector("canvas")).not.toBeNull();
    expect(screen.queryByText("No signal")).toBeNull();
    expect(screen.getByLabelText("Video transport switcher").textContent).toMatch(/^Auto/);
  });

  it("goes dark when video is switched Off", () => {
    useSettingsStore.setState({ videoTransportMode: "off" });
    const { container } = renderCard();
    expect(container.querySelector("canvas")).toBeNull();
    expect(screen.getByText("No signal")).toBeTruthy();
  });

  it("opens the video check for its node", async () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: messages.command.videoFeedCard.diagnose }));
    const dialog = await screen.findByRole("dialog", { name: messages.command.videoFeedCard.diagnose }, { timeout: 20_000 });
    expect(dialog.textContent).toContain("d1");
  }, 30_000);

  it("plays a ground station's relayed downlink though it has no camera of its own", () => {
    useAgentCapabilitiesStore.setState({ cameras: [], videoStreams: [] });
    const { container } = renderCard(true);
    expect(container.querySelector("canvas")).not.toBeNull();
    expect(useVideoStreamsStore.getState().streamsForDrone(DRONE).map((s) => s.id)).toEqual(["downlink"]);
  });

  it("fills its container without a frame of its own when bare", () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <VideoFeedCard droneId={DRONE} chrome="bare" />
      </NextIntlClientProvider>,
    );
    expect(container.querySelector("canvas")).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/rounded-lg|aspect-video/);
  });

  it("labels a picture that stopped, and clears the label when it resumes", () => {
    demo.on = false;
    useVideoStore.setState({ isStreaming: true, degradedReason: "ice-disconnect" });
    const { container } = renderCard();
    expect(screen.getByText(messages.cockpit.video.frozenLinkLost)).toBeTruthy();
    act(() => useVideoStore.setState({ degradedReason: "no-progress" }));
    expect(screen.getByText(messages.cockpit.video.frozenNoFrames)).toBeTruthy();
    act(() => useVideoStore.setState({ degradedReason: null }));
    expect(container.querySelector("[data-video-degraded]")).toBeNull();
    useVideoStore.setState({ isStreaming: false });
  });

  it("never paints a demo feed outside demo mode", () => {
    demo.on = false;
    const { container } = renderCard();
    expect(container.querySelector("canvas")).toBeNull();
    expect(useVideoStreamsStore.getState().streamsForDrone(DRONE)).toEqual([]);
  });
});
