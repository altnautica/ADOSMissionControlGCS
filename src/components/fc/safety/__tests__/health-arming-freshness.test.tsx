/**
 * @module fc/safety/health-arming-freshness.test
 * @description The Health Check's MSP arming badge is a verdict about the
 * aircraft now. The arming word is a scalar that keeps its last value when MSP
 * status stops arriving, so an "OK to arm" read before a link drop must turn
 * stale rather than stay green.
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/components/indicators/SensorHealthGrid", () => ({ SensorHealthGrid: () => null }));
vi.mock("@/components/indicators/EkfStatusBars", () => ({ EkfStatusBars: () => null }));
vi.mock("@/components/indicators/VibrationGauges", () => ({ VibrationGauges: () => null }));
vi.mock("@/components/indicators/GpsSkyView", () => ({ GpsSkyView: () => null }));
vi.mock("@/components/indicators/PreArmChecks", () => ({ PreArmChecks: () => null }));

vi.mock("@/components/fc/visuals/AttitudeVisual", () => ({ AttitudeVisual: () => null }));
vi.mock("@/components/fc/workbench/use-vehicle-params", () => ({ useVehicleParams: () => ({ values: null }) }));
vi.mock("@/hooks/use-panel-scroll", () => ({ usePanelScroll: () => ({ current: null }) }));
vi.mock("@/hooks/use-armed-lock", () => ({ useArmedLock: () => ({ isArmed: false, lockMessage: "" }) }));

let firmwareType = "inav";
const protocol = { getVehicleInfo: () => ({ firmwareType }) };
vi.mock("@/stores/drone-manager", () => ({
  useDroneManager: (sel: (s: unknown) => unknown) => sel({ selectedDroneId: null }),
  selectSelectedProtocol: () => protocol,
}));

import { HealthPage } from "../HealthPage";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { useClockStore } from "@/stores/clock-store";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";

const NOW = 1_800_000_000_000;

beforeEach(() => {
  firmwareType = "inav";
  // The clock reads the time when its first consumer subscribes, so pin it.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  useClockStore.setState({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("HealthPage MSP arming badge", () => {
  it("shows the verdict while the arming word is current", () => {
    useTelemetryStore.setState({ armingFlags: 0, armingFlagsUpdatedAt: NOW - 1_000 });
    render(<HealthPage />);
    expect(screen.getByText("verdict.ready")).toBeTruthy();
  });

  it("stops claiming OK to arm once MSP status has stopped arriving", () => {
    useTelemetryStore.setState({ armingFlags: 0, armingFlagsUpdatedAt: NOW - 30_000 });
    render(<HealthPage />);
    expect(screen.queryByText("verdict.ready")).toBeNull();
    expect(screen.getByText("verdict.stale")).toBeTruthy();
  });

  it("offers no refresh control that sends nothing", () => {
    useTelemetryStore.setState({ armingFlags: 0, armingFlagsUpdatedAt: NOW - 1_000 });
    render(<HealthPage />);
    expect(screen.queryByRole("button", { name: /refresh/i })).toBeNull();
  });

  it("decodes a Betaflight word with the flag count the firmware sent", () => {
    // A 30-flag build: CRASHFLIP is bit 25 and ARM_SWITCH moved to bit 29.
    firmwareType = "betaflight";
    useTelemetryStore.setState({
      armingFlags: (1 << 25) | (1 << 29),
      armingFlagCount: 30,
      armingFlagsUpdatedAt: NOW - 1_000,
    });
    render(<HealthPage />);
    expect(screen.getByText("Crash flip mode")).toBeTruthy();
    expect(screen.getByText("Arm switch")).toBeTruthy();
    expect(screen.queryByText(/Unknown flag/)).toBeNull();
  });
});

describe("HealthPage vision navigation", () => {
  it("shows no vision row that nothing feeds, even when vision navigation is advertised", () => {
    useAgentCapabilitiesStore.setState({
      navigation: { opticalFlowSupported: true, vioSupported: true },
    } as never);
    useTelemetryStore.setState({ armingFlags: 0, armingFlagsUpdatedAt: NOW - 1_000 });
    render(<HealthPage />);
    expect(screen.queryByText(/Vision navigation/i)).toBeNull();
    expect(screen.queryByText("Companion process and EKF origin")).toBeNull();
  });
});
