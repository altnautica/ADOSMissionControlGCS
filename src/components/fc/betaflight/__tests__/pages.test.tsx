import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { TEST_DRONE_ID, selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { ToastProvider } from "@/components/ui/toast";
import { useDroneStore } from "@/stores/drone-store";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { FeatureSwitches } from "../FeatureSwitches";
import { SettingsPage, refusedText } from "../SettingsPage";

describe("all settings", () => {
  const showPage = (minor: number) => {
    const enumerate = vi.fn(async () => [{ name: "small_angle", value: "25" }]);
    selectTestProtocol({
      facets: { msp: { cliSettings: { enumerate } } }, getVehicleInfo: () => ({ mspApiVersion: { major: 1, minor } }),
    });
    renderWithIntl(<ToastProvider><SettingsPage /></ToastProvider>);
    return enumerate;
  };
  const waiting = () => [...(useParamSafetyStore.getState().records.get(TEST_DRONE_ID)?.rebootRequired ?? [])];

  beforeEach(() => {
    useParamSafetyStore.getState().clear();
    useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
  });

  it("are read when asked for, and then the board waits for a restart", async () => {
    const enumerate = showPage(46);
    expect(screen.getByText(/cannot arm again until it restarts/)).toBeTruthy();
    expect(enumerate).not.toHaveBeenCalled();
    expect(waiting()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Read settings" }));
    await waitFor(() => expect(waiting()).toEqual(["All settings"]));
    expect(enumerate).toHaveBeenCalledTimes(1);
  });

  it("ask for no restart of a board that restarts by itself", async () => {
    const enumerate = showPage(45);
    expect(screen.getByText(/restarts when the read is done/)).toBeTruthy();
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Read settings" });
    fireEvent.click(button);
    await waitFor(() => expect(enumerate).toHaveBeenCalled());
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(waiting()).toEqual([]);
  });
});

const NOTHING = new Set<string>();

function showSwitches(values: Record<string, number>, minor: number, settled?: { asked: number; held: number }) {
  selectTestProtocol({ facets: {}, getVehicleInfo: () => ({ mspApiVersion: { major: 1, minor } }) });
  const set = vi.fn();
  renderWithIntl(<FeatureSwitches values={{ get: (p) => values[p], has: (p) => p in values }} dirty={NOTHING} set={set} reload={() => {}} settledAt={(param) => (param === "BF_FEATURE_MASK" ? settled : undefined)} />);
  return set;
}

describe("feature switches", () => {
  it("name the ones the board put back when it stored them", () => {
    // Asked for GPS and telemetry; the build has no telemetry.
    showSwitches({ BF_FEATURE_MASK: 1 << 7 }, 46, { asked: (1 << 7) | (1 << 10), held: 1 << 7 });
    expect(screen.getByRole("status").textContent).toMatch(/put these back: Telemetry\./);
  });

  it("change one bit and keep every other", () => {
    const set = showSwitches({ BF_FEATURE_MASK: 0b1000 }, 46);
    fireEvent.click(screen.getByRole("switch", { name: "GPS" }));
    expect(set).toHaveBeenCalledWith("BF_FEATURE_MASK", 0b10001000);
  });
  it("mute a sound by setting its bit", () => {
    const set = showSwitches({ BF_BEEPER_DISABLED_MASK: 0 }, 46);
    const armed = screen.getByRole("switch", { name: "Armed" });
    expect(armed.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(armed);
    expect(set).toHaveBeenCalledWith("BF_BEEPER_DISABLED_MASK", 1 << 15);
  });
  it("offer nothing while the mask is unread", () => {
    showSwitches({}, 46);
    expect(screen.queryByRole("switch")).toBeNull();
  });
  it("offer the dynamic filter only to firmware that still has it", () => {
    showSwitches({ BF_FEATURE_MASK: 0 }, 43);
    expect(screen.getByRole("switch", { name: "Dynamic filter" })).toBeTruthy();
  });
});

describe("text of a setting", () => {
  const meta = { name: "x", humanName: "", description: "", valueType: "uint8" as const, range: { min: 0, max: 10 } };
  it.each([["5", false], ["11", true], ["-1", true], ["", true], ["abc", true]])("%j", (text, refused) => {
    expect(refusedText(text, meta)).toBe(refused);
  });
  it("leaves a list and a name to the firmware", () => {
    expect(refusedText("1,20,300", meta)).toBe(false);
    expect(refusedText("anything", undefined)).toBe(false);
  });
});
