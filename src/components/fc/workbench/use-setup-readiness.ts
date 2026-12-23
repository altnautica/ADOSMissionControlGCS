"use client";

/**
 * @module fc/workbench/use-setup-readiness
 * @description The selected vehicle's readiness, worked out once a second
 * from its latest readings rather than on every telemetry frame.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useClockTick } from "@/lib/agent/freshness";
import { decodeArmingFlags } from "@/lib/protocol/msp/inav-arming-flags";
import { decodeBetaflightArmingFlags } from "@/lib/protocol/msp/betaflight-arming-flags";
import { decodeSensorHealth } from "@/lib/sensor-health";
import { freshOnly, isFresh } from "@/lib/telemetry/freshness";
import { useClockStore } from "@/stores/clock-store";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { usePrearmBufferStore } from "@/stores/prearm-buffer-store";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { liveOutputs } from "../visuals/live";
import { setupReadiness, type Readiness } from "./readiness";

const NONE: Readiness[] = [];

export function useSetupReadiness(params: ReadonlyMap<string, number> | null): Readiness[] {
  useClockTick();
  const now = useClockStore((s) => s.now);
  const drone = useDroneManager(selectSelectedDrone);
  const connected = drone?.protocol.isConnected === true;
  const cards = useMemo(() => {
    if (!drone || !connected) return NONE;
    const telemetry = useTelemetryStore.getState();
    const info = drone.vehicleInfo;
    const sys = freshOnly(telemetry.sysStatus.latest(), now);
    // Each bank of outputs is a message of its own; the newest alone may be the unused one.
    const banks = [0, 1].map(liveOutputs).filter((bank) => bank !== null);
    const { armingFlags, armingFlagCount, armingFlagsUpdatedAt } = telemetry;
    const flags = armingFlags !== null && isFresh(armingFlagsUpdatedAt, now) ? armingFlags : null;
    const mode = useDroneStore.getState().flightMode;
    return setupReadiness({
      info,
      params,
      sensors: sys ? decodeSensorHealth(sys) : null,
      rc: freshOnly(telemetry.rc.latest(), now) ?? undefined,
      battery: freshOnly(telemetry.battery.latest(), now) ?? undefined,
      liveOutputs: banks.length > 0 ? banks.flatMap((bank) => bank.servos).filter((us) => us > 0).length : null,
      flightMode: mode === "UNKNOWN" ? null : mode,
      arming: flags === null ? null
        : info.firmwareType === "betaflight" ? decodeBetaflightArmingFlags(flags, armingFlagCount ?? undefined)
        : info.firmwareType === "inav" ? decodeArmingFlags(flags)
        : null,
      prearm: usePrearmBufferStore.getState().peek(drone.id),
    });
  }, [drone, connected, params, now]);
  // Most seconds change nothing; the same cards then draw nothing again.
  const text = useMemo(() => JSON.stringify(cards), [cards]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- cards is compared by content
  return useMemo(() => cards, [text]);
}
