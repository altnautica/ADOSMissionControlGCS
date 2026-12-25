/**
 * @license GPL-3.0-only
 *
 * With no picture the video tile and its buttons are hidden behind the
 * horizon, so the flight display's own "No video" chip opens the video check.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/command/shared/VideoFeedCard", () => ({ VideoFeedCard: () => null }));
vi.mock("@/components/command/video-diagnosis", () => ({
  VideoDiagnosisDialog: ({ deviceId }: { deviceId: string }) => <div role="dialog">{deviceId}</div>,
}));

import messages from "../../../../../locales/en.json";
import { useVideoStore } from "@/stores/video-store";
import { FlightDisplay } from "../flight/FlightDisplay";

function renderDisplay() {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <FlightDisplay droneId="node:d1" profile="drone" hasVideo />
    </NextIntlClientProvider>,
  );
}
const chip = { name: /no video.*diagnose video/i };

describe("FlightDisplay without a picture", () => {
  it("opens the check for its node from the chip that says there is no video", () => {
    useVideoStore.setState({ isStreaming: false });
    renderDisplay();
    fireEvent.click(screen.getByRole("button", chip));
    expect(screen.getByRole("dialog")).toHaveTextContent("d1");
  });

  it("shows no chip over a live picture", () => {
    useVideoStore.setState({ isStreaming: true });
    renderDisplay();
    expect(screen.queryByRole("button", chip)).toBeNull();
    useVideoStore.setState({ isStreaming: false });
  });
});
