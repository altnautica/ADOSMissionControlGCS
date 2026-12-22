"use client";

/**
 * @module flight/FailsafeAlertBanner
 * @description The shell notice for a failsafe condition on the selected
 * drone. It stays out of the way while a flight screen is mounted (the cockpit
 * raises its own alerts there), and judges only current samples: a reading
 * whose stream has stopped is not a condition.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { AlertTriangle, ShieldAlert, Radio, Navigation, Cpu, Zap } from "lucide-react";
import { useThrottledTelemetryVersion } from "@/hooks/use-throttled-telemetry-version";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { useClockTick } from "@/lib/agent/freshness";
import { useTranslations } from "next-intl";
import { useClockStore } from "@/stores/clock-store";
import { useFlightScreenStore } from "@/stores/flight-screen-store";
import { isFresh } from "@/lib/telemetry/freshness";
import { batteryBand, useBatteryThresholds } from "@/lib/battery-bands";
import { ShellBanner } from "@/components/layout/ShellBanner";
import { useDroneStore } from "@/stores/drone-store";
import { useDroneManager } from "@/stores/drone-manager";
import { knownRemainingPct } from "@/lib/battery";

type FailsafeType = "LOW_BATTERY" | "GPS_LOST" | "RC_LOST" | "EKF_FAIL" | "MOTOR_FAIL" | "PREARM_FAIL" | "EMERGENCY";

interface FailsafeCondition {
  type: FailsafeType;
  label: string;
  icon: React.ReactNode;
  /** 1 = warning, 2 = critical, 3 = the FC has declared an emergency. */
  severity: 1 | 2 | 3;
}

/** A dismissal: which drone, the severity seen per condition type, and when. */
interface Dismissal {
  droneId: string | null;
  severity: Partial<Record<FailsafeType, number>>;
  at: number;
}

/** A dismissed warning stays hidden this long while nothing new appears. */
const DISMISS_MS = 30_000;
/** A critical or emergency condition can only be snoozed this long. */
const CRITICAL_SNOOZE_MS = 10_000;

/**
 * Whether a dismissal still hides the current conditions. It never hides a
 * different drone's alerts, a condition type that was not on screen when it was
 * dismissed, or a condition that has since escalated in severity.
 */
function isSuppressed(
  dismissal: Dismissal | null,
  droneId: string | null,
  conditions: FailsafeCondition[],
  now: number,
): boolean {
  if (!dismissal || dismissal.droneId !== droneId) return false;
  for (const c of conditions) {
    if ((dismissal.severity[c.type] ?? 0) < c.severity) return false;
  }
  const window = conditions.some((c) => c.severity >= 2) ? CRITICAL_SNOOZE_MS : DISMISS_MS;
  return now - dismissal.at < window;
}

const FAILSAFE_ICONS: Record<FailsafeType, React.ReactNode> = {
  LOW_BATTERY: <Zap size={12} />,
  GPS_LOST: <Navigation size={12} />,
  RC_LOST: <Radio size={12} />,
  EKF_FAIL: <Cpu size={12} />,
  MOTOR_FAIL: <ShieldAlert size={12} />,
  PREARM_FAIL: <ShieldAlert size={12} />,
  EMERGENCY: <AlertTriangle size={12} />,
};

export function FailsafeAlertBanner() {
  // Read the latest samples on a throttled version so the banner (mounted on
  // every route) re-renders at most 4 Hz instead of once per telemetry frame.
  useThrottledTelemetryVersion();
  // Re-render once a second so a snooze expires and a stopped stream ages out.
  useClockTick();
  const now = useClockStore((s) => s.now);
  const t = useTranslations("failsafeBanner");
  const thresholds = useBatteryThresholds();
  const flightScreenOpen = useFlightScreenStore((s) => s.mounted > 0);
  const telemetry = useTelemetryStore.getState();
  const current = <T extends { timestamp: number }>(sample: T | undefined): T | undefined =>
    sample && isFresh(sample.timestamp, now) ? sample : undefined;
  const sysStatus = current(telemetry.sysStatus.latest());
  const battery = current(telemetry.battery.latest());
  const systemStatus = useDroneStore((s) => s.systemStatus);
  const connectionState = useDroneStore((s) => s.connectionState);
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const [dismissal, setDismissal] = useState<Dismissal | null>(null);

  if (connectionState === "disconnected" || flightScreenOpen) return null;

  const conditions: FailsafeCondition[] = [];

  // bench mode gating: a drone sitting on a bench with no real
  // battery, no GPS lock, and no flight reports a flood of false-positive
  // failsafe conditions. The fix is NOT to lower the thresholds — they're
  // correct for in-flight use — but to require that the alarm condition is
  // GROUNDED in real telemetry before it shows.
  //
  // - LOW_BATTERY: only fires when the FC reports a plausible voltage
  //   (>= 1.0V). A disconnected battery reads ~0.01V and the percentage
  //   field is meaningless until the battery is actually wired.
  // - AHRS_FAIL / PREARM_FAIL / GPS_LOST / RC_LOST / MOTOR_FAIL: only fire
  //   when the vehicle is in an active flight state (systemStatus >= 4 =
  //   ACTIVE/CRITICAL/EMERGENCY). On the bench the FC sits in
  //   STANDBY (3) or BOOT (1), where these checks are normally failing
  //   for benign reasons (no GPS lock indoors, mag not calibrated yet).
  // - EMERGENCY: always shows — that's the FC's own active emergency state.
  //
  // MAV_STATE: 0=UNINIT, 1=BOOT, 2=CALIBRATING, 3=STANDBY, 4=ACTIVE,
  //            5=CRITICAL, 6=EMERGENCY, 7=POWEROFF, 8=FLIGHT_TERMINATION
  const isActiveFlight = systemStatus !== null && systemStatus >= 4;
  const battVoltage = battery?.voltage ?? 0;
  const hasRealBattery = battVoltage >= 1.0;

  // Check battery — only when a real battery is connected
  const battRemaining =
    knownRemainingPct(battery?.remaining) ?? knownRemainingPct(sysStatus?.batteryRemaining);
  const band = hasRealBattery ? batteryBand(battRemaining, thresholds) : undefined;
  if (band === "critical" || band === "warning") {
    conditions.push({
      type: "LOW_BATTERY",
      label: t(band === "critical" ? "batteryCritical" : "batteryLow", { percent: battRemaining ?? 0 }),
      icon: FAILSAFE_ICONS.LOW_BATTERY,
      severity: band === "critical" ? 2 : 1,
    });
  }

  // Check sensor health from SYS_STATUS bitmasks — only in active flight
  if (sysStatus && isActiveFlight) {
    const present = sysStatus.sensorsPresent;
    const health = sysStatus.sensorsHealthy;

    // GPS (bit 5)
    if ((present & (1 << 5)) && !(health & (1 << 5))) {
      conditions.push({ type: "GPS_LOST", label: t("gps"), icon: FAILSAFE_ICONS.GPS_LOST, severity: 1 });
    }
    // RC (bit 16)
    if ((present & (1 << 16)) && !(health & (1 << 16))) {
      conditions.push({ type: "RC_LOST", label: t("rc"), icon: FAILSAFE_ICONS.RC_LOST, severity: 1 });
    }
    // AHRS (bit 21)
    if ((present & (1 << 21)) && !(health & (1 << 21))) {
      conditions.push({ type: "EKF_FAIL", label: t("ekf"), icon: FAILSAFE_ICONS.EKF_FAIL, severity: 1 });
    }
    // Motors (bit 15)
    if ((present & (1 << 15)) && !(health & (1 << 15))) {
      conditions.push({ type: "MOTOR_FAIL", label: t("motors"), icon: FAILSAFE_ICONS.MOTOR_FAIL, severity: 1 });
    }
    // PreArm (bit 28)
    if ((present & (1 << 28)) && !(health & (1 << 28))) {
      conditions.push({ type: "PREARM_FAIL", label: t("prearm"), icon: FAILSAFE_ICONS.PREARM_FAIL, severity: 1 });
    }
  }

  // Check HEARTBEAT systemStatus — critical, emergency and flight-termination
  // states always show.
  if (systemStatus === 5 || systemStatus === 6 || systemStatus === 8) {
    conditions.push({
      type: "EMERGENCY",
      // MAV_STATE 5 = CRITICAL, 6 = EMERGENCY, 8 = FLIGHT_TERMINATION.
      label: t(systemStatus === 8 ? "termination" : systemStatus === 6 ? "emergency" : "critical"),
      icon: FAILSAFE_ICONS.EMERGENCY,
      severity: systemStatus === 5 ? 2 : 3,
    });
  }

  if (conditions.length === 0) return null;
  if (isSuppressed(dismissal, droneId, conditions, Date.now())) return null;

  const isCritical = conditions.some((c) => c.severity >= 2);

  return (
    <ShellBanner
      tone={isCritical ? "critical" : "warning"}
      icon={<AlertTriangle size={16} />}
      testId="failsafe-banner"
      dismissLabel={t("dismiss")}
      onDismiss={() => {
        const severity: Dismissal["severity"] = {};
        for (const c of conditions) severity[c.type] = c.severity;
        setDismissal({ droneId, severity, at: Date.now() });
      }}
    >
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {conditions.map((c) => (
          <li key={c.type} className="inline-flex items-center gap-1.5 font-medium">
            <span aria-hidden>{c.icon}</span>
            {c.label}
          </li>
        ))}
      </ul>
    </ShellBanner>
  );
}
