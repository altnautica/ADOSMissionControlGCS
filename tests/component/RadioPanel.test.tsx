/**
 * Smoke tests for RadioPanel and TxPowerSlider. Verifies they render
 * without crashing under empty/null state and that the slider's
 * confirm dialog gates apply above the soft floor.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithIntl } from "../helpers/intl-wrapper";
import type { SetTxPowerResult } from "@/lib/api/ground-station/types";

vi.mock("lucide-react", () => {
  function makeStub(name: string) {
    function StubIcon(props: Record<string, unknown>) {
      return <span data-testid={`icon-${name}`} {...props} />;
    }
    StubIcon.displayName = `StubIcon(${name})`;
    return StubIcon;
  }
  return {
    __esModule: true,
    Radio: makeStub("Radio"),
    Plane: makeStub("Plane"),
    AlertTriangle: makeStub("AlertTriangle"),
    AlertCircle: makeStub("AlertCircle"),
    Check: makeStub("Check"),
    Loader2: makeStub("Loader2"),
    X: makeStub("X"),
    ChevronLeft: makeStub("ChevronLeft"),
    ChevronRight: makeStub("ChevronRight"),
  };
});

vi.mock("@/lib/api/ground-station-api", () => ({
  groundStationApiFromAgent: () => null,
}));

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { nodeIdForDevice } from "@/lib/agent/node-id";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useUiStore } from "@/stores/ui-store";
import { RadioPanel } from "@/components/hardware/radio/RadioPanel";
import { TxPowerSlider } from "@/components/hardware/TxPowerSlider";

describe("RadioPanel", () => {
  it("sends transmit power, tuning and calibration to the drone it carries", () => {
    useCommandFleetStore.setState({
      nodeStatuses: {
        "gs-1": { deviceId: "gs-1", updatedAt: Date.now(), linkedPeers: [{ deviceId: "drone-7" }] },
      } as never,
    });
    renderWithIntl(<RadioPanel nodeDeviceId="gs-1" agentUrl="http://gs.example:8080" apiKey={null} />);
    expect(screen.queryByText("Apply")).toBeNull();
    expect(screen.queryByText("Calibrate")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /drone-7/ }));
    expect(useDroneManager.getState().selectedDroneId).toBe(nodeIdForDevice("drone-7"));
    expect(useUiStore.getState().pendingAgentPanel).toBe("radio");
  });
});

describe("TxPowerSlider", () => {
  it("shows an unreported power as unknown and applies nothing until one is picked", () => {
    const onApply = vi.fn();
    renderWithIntl(<TxPowerSlider currentDbm={null} maxDbm={20} confirmHostname="n" onApply={onApply} />);
    const slider = screen.getByRole("slider");
    const apply = () => screen.getByRole("button") as HTMLButtonElement;
    expect(apply().disabled).toBe(true);
    fireEvent.change(slider, { target: { value: "7" } });
    expect(screen.getByText("7 dBm")).toBeTruthy();
    expect(apply().disabled).toBe(false);
  });

  function makeApply(): {
    fn: (dbm: number) => Promise<SetTxPowerResult>;
    spy: ReturnType<typeof vi.fn>;
  } {
    const spy = vi.fn(async (dbm: number) => ({
      requested_dbm: dbm,
      effective_dbm: dbm,
      tx_power_max_dbm: 30,
    }));
    return { fn: spy, spy };
  }

  it("renders with a current value and a max ceiling", () => {
    const { fn } = makeApply();
    renderWithIntl(
      <TxPowerSlider
        currentDbm={5}
        maxDbm={20}
        confirmHostname="radio.local"
        onApply={fn}
      />,
    );
    expect(screen.getAllByText("5 dBm").length).toBeGreaterThan(0);
    expect(screen.getByText("Apply")).toBeDefined();
  });

  it("applies directly when the requested value is at or below the soft floor", () => {
    const { fn, spy } = makeApply();
    renderWithIntl(
      <TxPowerSlider
        currentDbm={5}
        maxDbm={15}
        confirmHostname="radio.local"
        onApply={fn}
      />,
    );
    fireEvent.click(screen.getByText("Apply"));
    expect(spy).toHaveBeenCalledWith(5);
  });

  it("does not apply when the requested value is above the soft floor without confirmation", () => {
    const { fn, spy } = makeApply();
    renderWithIntl(
      <TxPowerSlider
        currentDbm={12}
        maxDbm={15}
        confirmHostname="radio.local"
        onApply={fn}
      />,
    );
    fireEvent.click(screen.getByText("Apply"));
    expect(spy).not.toHaveBeenCalled();
  });
});
