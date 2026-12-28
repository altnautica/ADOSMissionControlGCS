/**
 * @license GPL-3.0-only
 *
 * The component's own part: which streams it asks for and with whose key, what
 * it says over the picture, and that no connection outlives it.
 */

import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const demo = vi.hoisted(() => ({ on: false }));
vi.mock("@/hooks/use-demo-mode", () => ({ useDemoMode: () => demo.on }));
vi.mock("@/lib/video/whep-player", () => import("../../../../tests/helpers/fake-whep-player"));
vi.mock("@/components/vision/DetectionOverlay", () => ({
  DetectionOverlay: ({ droneId, fit }: { droneId: string; fit: string }) => (
    <div data-testid="boxes" data-drone={droneId} data-fit={fit} />
  ),
}));

import { fakePlayers, openPaths, playerOf } from "../../../../tests/helpers/fake-whep-player";
import { fleetMember } from "../../../../tests/helpers/fleet-member";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { MAIN_FIRST_FRAME_MS } from "@/lib/video/tier-swap-player";
import { FleetMemberVideo } from "../FleetMemberVideo";

const ctx = { baseUrl: "http://192.168.4.1:8080", apiKey: "station-key" };
const member = fleetMember(3);

function view(props: { focused?: boolean; paused?: boolean; member?: typeof member }) {
  return <FleetMemberVideo ctx={ctx} member={member} focused={false} paused={false} {...props} />;
}

beforeEach(() => {
  vi.useFakeTimers();
  demo.on = false;
  fakePlayers.length = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("plays the drone's stream from the station, with the station's key and the drone's boxes", () => {
  renderWithIntl(view({}));
  expect(openPaths()).toEqual(["d03-grid"]);
  expect(playerOf("d03-grid").options).toMatchObject({
    whepUrl: "http://192.168.4.1:8080/whep?camera=d03-grid",
    apiKey: "station-key",
  });
  expect(screen.getByTestId("boxes").dataset).toMatchObject({ drone: "node:drone-0003", fit: "cover" });
});

it("does not redial when a poll brings a new row for the same streams", () => {
  const { rerender } = renderWithIntl(view({}));
  rerender(view({ member: fleetMember(3, { signal_dbm: -70 }) }));
  expect(fakePlayers).toHaveLength(1);
});

it("says high quality is unavailable and keeps the picture", () => {
  renderWithIntl(view({ focused: true }));
  act(() => playerOf("d03-grid").feed("live"));
  act(() => void vi.advanceTimersByTime(MAIN_FIRST_FRAME_MS));
  expect(screen.getByRole("status").textContent).toBe("High quality unavailable");
  expect(openPaths()).toEqual(["d03-grid"]);
});

it("closes both streams on unmount", () => {
  const { unmount } = renderWithIntl(view({ focused: true }));
  expect(openPaths()).toEqual(["d03-grid", "d03-main"]);
  unmount();
  expect(openPaths()).toEqual([]);
});

it("closes everything while paused and starts again after", () => {
  const { rerender } = renderWithIntl(view({ focused: true }));
  rerender(view({ focused: true, paused: true }));
  expect(openPaths()).toEqual([]);
  expect(screen.queryByTestId("boxes")).toBeNull();
  rerender(view({ focused: true }));
  expect(openPaths()).toEqual(["d03-grid", "d03-main"]);
});

it("plays the synthetic feed in demo mode and dials nothing", () => {
  demo.on = true;
  const { container } = renderWithIntl(view({}));
  expect(container.querySelector("canvas")).not.toBeNull();
  expect(fakePlayers).toHaveLength(0);
});
