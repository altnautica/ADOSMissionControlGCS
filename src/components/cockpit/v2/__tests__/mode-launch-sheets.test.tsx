/**
 * @license GPL-3.0-only
 *
 * The Mode and Launch sheets read their words, ranges and holds from the
 * shared cockpit spec; a picked Mode segment shows as pending until the
 * pilot answers; a fixed-wing shows the avoidance note.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { IntlWrapper } from "../../../../../tests/helpers/intl-wrapper";

const requestPilotAction = vi.fn((..._a: unknown[]) => new Promise<{ ok: boolean; err?: string }>(() => {}));
vi.mock("@/lib/input/pilot-stream", async (orig) => ({
  ...(await orig<typeof import("@/lib/input/pilot-stream")>()),
  requestPilotAction: (...a: unknown[]) => requestPilotAction(...a),
}));
const stopMotionSkills = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/skills", async (orig) => ({
  ...(await orig<typeof import("@/lib/skills")>()),
  stopMotionSkills,
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/toast")>()),
  useToast: () => ({ toast }),
}));

import { ModeSheet } from "../ModeSheet";
import { LaunchSheet, LAUNCH_HOLD_MS } from "../LaunchSheet";
import { parsePilotState } from "@/lib/hud/cockpit-frames";
import { demoPilotWire } from "@/mock/mock-pilot";
import { specString } from "@/lib/cockpit/spec-strings";
import flightStateSpec from "@/lib/cockpit-spec/flight-state.json";
import layoutSpec from "@/lib/cockpit-spec/layout.json";
import { useFlightSheetStore } from "@/components/cockpit/flight/flight-sheet";
import { refusalText } from "@/lib/hud/refusal";
import { useChecklistStore } from "@/stores/checklist-store";
import type { PreflightItem } from "@/lib/cockpit/preflight";

/** Opens a checklist session for `droneId` with `items`, passed or not. */
function checklist(droneId: string, items: PreflightItem[], pass: boolean) {
  const s = useChecklistStore.getState();
  s.startSession(droneId);
  s.setPreflightItems(droneId, items);
  if (pass) expect(useChecklistStore.getState().passPreflight(droneId)).toBe(true);
}

function pilot(over: Record<string, unknown> = {}) {
  const p = parsePilotState(demoPilotWire(over));
  if (!p) throw new Error("demo pilot wire did not parse");
  return p;
}

beforeEach(() => {
  requestPilotAction.mockReset();
  requestPilotAction.mockImplementation(() => new Promise(() => {}));
  toast.mockClear();
  stopMotionSkills.mockClear();
  useFlightSheetStore.setState({ open: null });
  checklist("d1", [{ id: "link", label: "Link", state: "pass" }], true);
});

afterEach(() => {
  vi.useRealTimers();
  useChecklistStore.getState().resetSession();
});

describe("ModeSheet", () => {
  it("titles and sections come from the spec; no pilot shows the note", () => {
    render(
      <IntlWrapper>
        <ModeSheet droneId="d1" pilot={null} groundStationLink={false} onClose={() => {}} />
      </IntlWrapper>,
    );
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe(specString("flow.mode.title"));
    expect(screen.getByText(specString("flow.mode.section.who_flies"))).toBeTruthy();
    expect(screen.getByTestId("mode-no-pilot").textContent).toBe(specString("flow.mode.no_pilot"));
  });

  it("a picked profile shows pending at once", () => {
    render(
      <IntlWrapper>
        <ModeSheet droneId="d1" pilot={pilot({ profile: "normal" })} groundStationLink={false} onClose={() => {}} />
      </IntlWrapper>,
    );
    const sport = screen.getByText("Sport");
    fireEvent.click(sport);
    expect(requestPilotAction).toHaveBeenCalledWith("profile:sport", undefined);
    expect(sport.getAttribute("data-pending")).toBe("true");
  });

  it("a fixed-wing shows the avoidance note instead of the segments", () => {
    render(
      <IntlWrapper>
        <ModeSheet droneId="d1" pilot={pilot({ vehicle_class: "fixedwing" })} groundStationLink={false} onClose={() => {}} />
      </IntlWrapper>,
    );
    expect(screen.getByTestId("fixedwing-avoid-note").textContent).toBe(specString("pilot.avoid.fixedwing_note"));
  });

  it("explains each avoidance mode, Bypass routing round obstacles", () => {
    render(
      <IntlWrapper>
        <ModeSheet droneId="d1" pilot={pilot({ avoid: "bypass" })} groundStationLink={false} onClose={() => {}} />
      </IntlWrapper>,
    );
    const explain = screen.getByTestId("avoid-explain");
    expect(explain.textContent).toContain("Bypass: Route round obstacles");
    expect(explain.textContent).toContain("Brake: Stop and hold at obstacles");
    expect(screen.getByText("Bypass").closest("[title]")?.getAttribute("title")).toBe("Bypass: Route round obstacles");
  });

  it.each([
    ["control mode", "Bypass", { control_mode: "ados" }],
    ["avoidance", "Bypass", { avoid: "bypass" }],
  ])("pressing the active %s sends nothing and stops no skill", (kind, avoidLabel, over) => {
    const state = pilot(over);
    render(
      <IntlWrapper>
        <ModeSheet droneId="d1" pilot={state} groundStationLink={false} onClose={() => {}} />
      </IntlWrapper>,
    );
    const label =
      kind === "avoidance"
        ? avoidLabel
        : flightStateSpec.mode_sheet.control_mode.labels[
            flightStateSpec.mode_sheet.control_mode.values.indexOf(state.controlMode ?? "")
          ];
    const segment = screen.getByText(label).closest("button")!;
    fireEvent.pointerDown(segment);
    fireEvent.pointerUp(segment);
    fireEvent.click(segment);
    expect(requestPilotAction).not.toHaveBeenCalled();
    expect(stopMotionSkills).not.toHaveBeenCalled();
  });

  it("a touch on an avoidance mode acts on the click, not on pointer-down", () => {
    render(
      <IntlWrapper>
        <ModeSheet droneId="d1" pilot={pilot({ avoid: "bypass" })} groundStationLink={false} onClose={() => {}} />
      </IntlWrapper>,
    );
    const brake = screen.getByText("Brake").closest("button")!;
    fireEvent.pointerDown(brake);
    fireEvent.pointerCancel(brake);
    expect(requestPilotAction).not.toHaveBeenCalled();
    fireEvent.click(brake);
    expect(requestPilotAction).toHaveBeenCalledTimes(1);
    expect(requestPilotAction).toHaveBeenCalledWith("avoid:brake", undefined);
  });

  it("Escape closes it", () => {
    const onClose = vi.fn();
    render(
      <IntlWrapper>
        <ModeSheet droneId="d1" pilot={null} groundStationLink={false} onClose={onClose} />
      </IntlWrapper>,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});

describe("LaunchSheet", () => {
  it("altitude range and default come from layout.json launch; texts from the spec", () => {
    render(
      <IntlWrapper>
        <LaunchSheet droneId="d1" pilot={pilot()} onClose={() => {}} />
      </IntlWrapper>,
    );
    const range = screen.getByLabelText(specString("flow.launch.alt_m")) as HTMLInputElement;
    expect(Number(range.min)).toBe(layoutSpec.launch.alt_min_m);
    expect(Number(range.max)).toBe(layoutSpec.launch.alt_max_m);
    expect(Number(range.value)).toBe(layoutSpec.launch.alt_default_m);
    expect(screen.getByText(specString("flow.launch.hold_to_launch"))).toBeTruthy();
  });

  it("go-to has no default offset: launch stays unavailable until both are entered", () => {
    render(
      <IntlWrapper>
        <LaunchSheet droneId="d1" pilot={pilot()} onClose={() => {}} />
      </IntlWrapper>,
    );
    fireEvent.click(screen.getByText(specString("flow.launch.after.goto")));
    const inputs = screen.getAllByRole("spinbutton") as HTMLInputElement[];
    expect(inputs.map((i) => i.value)).toEqual(["", ""]);
    const hold = screen.getByText(specString("flow.launch.hold_to_launch")).closest("button")!;
    expect(hold.disabled).toBe(true);
    fireEvent.change(inputs[0], { target: { value: "5" } });
    fireEvent.change(inputs[1], { target: { value: "0" } });
    expect(hold.disabled).toBe(false);
  });

  it("holds launch behind the pre-flight checklist and names what fails", () => {
    vi.useFakeTimers();
    checklist("d1", [{ id: "battery", label: "Battery", state: "fail" }], false);
    render(
      <IntlWrapper>
        <LaunchSheet droneId="d1" pilot={pilot()} onClose={() => {}} />
      </IntlWrapper>,
    );
    const hold = screen.getByText(specString("flow.launch.hold_to_launch")).closest("button")!;
    expect(hold.disabled).toBe(true);
    const pre = screen.getByTestId("launch-preflight");
    expect(pre.textContent).toContain(specString("flow.preflight.title"));
    expect(pre.textContent).toContain("Battery");
    fireEvent.pointerDown(hold);
    act(() => void vi.advanceTimersByTime(LAUNCH_HOLD_MS + 100));
    fireEvent.pointerUp(hold);
    expect(requestPilotAction).not.toHaveBeenCalledWith("launch", expect.anything());
  });

  it("launches once the checklist is passed", () => {
    vi.useFakeTimers();
    render(
      <IntlWrapper>
        <LaunchSheet droneId="d1" pilot={pilot()} onClose={() => {}} />
      </IntlWrapper>,
    );
    expect(screen.queryByTestId("launch-preflight")).toBeNull();
    const hold = screen.getByText(specString("flow.launch.hold_to_launch")).closest("button")!;
    fireEvent.pointerDown(hold);
    act(() => void vi.advanceTimersByTime(LAUNCH_HOLD_MS + 100));
    expect(requestPilotAction).toHaveBeenCalledWith("launch", expect.anything());
  });

  it("shows a refused Abort", async () => {
    requestPilotAction.mockImplementation(() => Promise.resolve({ ok: false, err: "busy" }));
    render(
      <IntlWrapper>
        <LaunchSheet droneId="d1" pilot={pilot({ sequence: { step: "arm", after: null, error: null } })} onClose={() => {}} />
      </IntlWrapper>,
    );
    fireEvent.click(screen.getByTestId("launch-abort"));
    await act(async () => {});
    const text = specString("flow.launch.abort_refused", { reason: refusalText("busy") });
    expect(toast).toHaveBeenCalledWith(text, "error");
  });
});
