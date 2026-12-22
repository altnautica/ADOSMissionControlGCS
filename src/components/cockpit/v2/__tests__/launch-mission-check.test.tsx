/**
 * @license GPL-3.0-only
 *
 * A launch into the mission needs a mission loaded on the drone, and not
 * another plan than the one uploaded from here; when nothing can be compared
 * it launches and says so. A resume upload launches uncompared, for the one
 * request, drone and plan it belongs to.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

const requestPilotAction = vi.hoisted(() => vi.fn());
vi.mock("@/lib/input/pilot-stream", async (orig) => ({
  ...(await orig<typeof import("@/lib/input/pilot-stream")>()),
  requestPilotAction,
}));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import en from "../../../../../locales/en.json";
import { LaunchSheet, LAUNCH_HOLD_MS } from "../LaunchSheet";
import { specString } from "@/lib/cockpit/spec-strings";
import { parsePilotState } from "@/lib/hud/cockpit-frames";
import { demoPilotWire } from "@/mock/mock-pilot";
import { useChecklistStore } from "@/stores/checklist-store";
import { missionContentHash } from "@/lib/mission-upload";
import { useLaunchRequestStore, type ResumeUpload } from "@/stores/launch-request-store";
import { useMissionStore } from "@/stores/mission-store";
import { useNavStreamStore } from "@/stores/nav-stream-store";
import { usePlannerStore } from "@/stores/planner-store";
import { useUploadReceiptsStore } from "@/stores/upload-receipts-store";

const LOADED = { state: "loaded", seq: 0, total: 4, id: 77 };

const PLAN = [
  { id: "a", lat: 47.0, lon: 8.0, alt: 30 },
  { id: "b", lat: 47.001, lon: 8.0, alt: 30 },
];

function openOnMission(mission: Record<string, unknown> | null, receiptId?: number, resume?: ResumeUpload) {
  const pilot = parsePilotState(demoPilotWire({ mission }))!;
  useNavStreamStore.getState().setPilot("d1", pilot);
  if (receiptId !== undefined) {
    useUploadReceiptsStore.getState().record("mission", { droneId: "d1", contentHash: "h", at: 0, opaqueId: receiptId, total: 4 });
  }
  useLaunchRequestStore.getState().requestLaunch({ droneId: "d1", after: "mission", resume });
  const sheet = (droneId: string) => <LaunchSheet droneId={droneId} pilot={pilot} onClose={() => {}} />;
  return { pilot, sheet, view: renderWithIntl(sheet("d1")) };
}

function holdLaunch(): HTMLButtonElement {
  const hold = screen.getByText(specString("flow.launch.hold_to_launch")).closest("button")!;
  fireEvent.pointerDown(hold);
  act(() => void vi.advanceTimersByTime(LAUNCH_HOLD_MS + 100));
  fireEvent.pointerUp(hold);
  return hold;
}

const LAUNCH_MISSION = ["launch", expect.objectContaining({ after: "mission" })] as const;

beforeEach(() => {
  vi.useFakeTimers();
  push.mockReset();
  requestPilotAction.mockReset();
  requestPilotAction.mockImplementation(() => new Promise(() => {}));
  useUploadReceiptsStore.setState({ receipts: {} });
  usePlannerStore.setState({ sendDialog: null });
  const checklist = useChecklistStore.getState();
  checklist.startSession("d1");
  checklist.setPreflightItems("d1", [{ id: "link", label: "Link", state: "pass" }]);
  expect(checklist.passPreflight("d1")).toBe(true);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useChecklistStore.getState().resetSession();
  useNavStreamStore.setState({ byDrone: {} });
});

describe("Launch into the mission", () => {
  it("launches the plan uploaded from here", () => {
    openOnMission(LOADED, 77);
    holdLaunch();
    expect(requestPilotAction).toHaveBeenCalledWith(...LAUNCH_MISSION);
    expect(screen.queryByTestId("launch-mission-unchecked")).toBeNull();
  });

  it.each([
    ["no mission", { state: "none", seq: null, total: null, id: null }],
    ["an unknown mission state", null],
  ])("does not launch with %s on the drone", (_name, mission) => {
    openOnMission(mission);
    expect(holdLaunch()).toBeDisabled();
    expect(requestPilotAction).not.toHaveBeenCalledWith("launch", expect.anything());
    expect(screen.getByTestId("launch-mission-none")).toHaveTextContent(specString("flow.launch.mission_needs_loaded"));
  });

  it("does not launch another plan, and offers to send this one", () => {
    openOnMission(LOADED, 12);
    expect(holdLaunch()).toBeDisabled();
    expect(requestPilotAction).not.toHaveBeenCalledWith("launch", expect.anything());
    expect(screen.getByTestId("launch-mission-differs")).toHaveTextContent(en.flightScreen.launchMission.differs);

    fireEvent.click(screen.getByRole("button", { name: en.flightScreen.launchMission.sendPlan }));
    expect(usePlannerStore.getState().sendDialog).toEqual({});
    expect(push).toHaveBeenCalledWith("/plan");
  });

  it("leaves other launches alone while the plans differ", () => {
    openOnMission(LOADED, 12);
    fireEvent.click(screen.getByText(specString("flow.launch.after.hold")));
    expect(screen.queryByTestId("launch-mission-differs")).toBeNull();
    holdLaunch();
    expect(requestPilotAction).toHaveBeenCalledWith("launch", expect.objectContaining({ after: "hold" }));
  });

  it("launches a mission it could not compare, and says it was not checked", () => {
    openOnMission({ state: "loaded", seq: 0, total: 0, id: 0 }, 77);
    expect(screen.getByTestId("launch-mission-unchecked")).toHaveTextContent(en.flightScreen.launchMission.unchecked);
    holdLaunch();
    expect(requestPilotAction).toHaveBeenCalledWith(...LAUNCH_MISSION);
  });

  describe("after a resume upload", () => {
    let resume: ResumeUpload;
    beforeEach(() => {
      useMissionStore.setState({ waypoints: PLAN, transitAltM: null, plannedHome: null });
      resume = {
        fromWaypoint: 3,
        planHash: missionContentHash(PLAN, { transitAltM: null, homeGroundElevation: undefined }),
      };
    });

    it("launches it, and says which waypoint it starts from", () => {
      openOnMission(LOADED, undefined, resume);
      expect(screen.getByTestId("launch-mission-resumed")).toHaveTextContent(
        "The drone holds the mission from waypoint 3; it was not compared with the plan.",
      );
      holdLaunch();
      expect(requestPilotAction).toHaveBeenCalledWith(...LAUNCH_MISSION);
    });

    it("blocks once the plan is edited", () => {
      openOnMission(LOADED, undefined, resume);
      act(() => { useMissionStore.setState({ waypoints: [PLAN[0], { ...PLAN[1], alt: 60 }] }); });
      expect(screen.getByTestId("launch-mission-differs")).toBeInTheDocument();
      expect(holdLaunch()).toBeDisabled();
    });

    it("blocks once the sheet is closed and reopened", () => {
      const { view, sheet } = openOnMission(LOADED, undefined, resume);
      view.unmount();
      renderWithIntl(sheet("d1"));
      fireEvent.click(screen.getByText(specString("flow.launch.after.mission")));
      expect(screen.getByTestId("launch-mission-differs")).toBeInTheDocument();
      expect(holdLaunch()).toBeDisabled();
    });

    it("does not carry over to another drone", () => {
      const { view, sheet, pilot } = openOnMission(LOADED, undefined, resume);
      act(() => useNavStreamStore.getState().setPilot("d2", pilot));
      view.rerender(sheet("d2"));
      expect(screen.getByTestId("launch-mission-differs")).toBeInTheDocument();
    });
  });
});
