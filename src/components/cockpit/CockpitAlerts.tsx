"use client";

/**
 * The cockpit's critical alert banners, in the flight screen's banner column.
 *
 * Three levels, each carried by an icon and a spoken level as well as colour:
 * `critical` (red border that flashes for three seconds, then holds steady;
 * announced assertively), `warning` (amber border pulse; announced politely)
 * and `advisory` (no motion). The text itself never flashes, and reduced
 * motion stops every animation. The rules live in `band/cockpit-alert-rules`.
 * A follow-me re-acquisition adds a 4 s advisory naming the new track, and a
 * follow that ended on its own a 10 s warning naming why.
 *
 * The drone and telemetry stores are scoped to the selected drone, so the
 * stack only speaks while this cockpit's drone is the selected one; another
 * drone's heartbeat must never age into this drone's link alert.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { Info, OctagonAlert, TriangleAlert } from "lucide-react";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { useDroneStore } from "@/stores/drone-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useVideoStore } from "@/stores/video-store";
import { useThrottledTelemetryVersion } from "@/hooks/use-throttled-telemetry-version";
import { useClockTick } from "@/lib/agent/freshness";
import { deriveHudStatus } from "@/lib/hud-readings";
import { useBatteryBand } from "@/lib/battery-bands";
import { isFailsafeAnnouncement } from "@/lib/telemetry/failsafe-text";
import {
  deriveCockpitAlerts,
  type CockpitAlert,
  type CockpitAlertLevel,
  type ReceivedText,
} from "./band/cockpit-alert-rules";
import { useHudCopy } from "@/hooks/use-hud-copy";
import { reacquiredToast } from "@/lib/vision/target-format";
import { FOLLOW_STOPPED_SHOW_MS, followStoppedText } from "@/lib/hud/follow-words";
import { isRecoveryPhase, type FollowEvent, type FollowState, type OccluderKind } from "@/lib/hud/nav-types";
import { useNavStreamStore } from "@/stores/nav-stream-store";
import { specString } from "@/lib/cockpit/spec-strings";
import { cn } from "@/lib/utils";
import { BANNER_ORDER } from "./flight/BannerColumn";

/** Alert titles from the spec (`alert.*`, the same ids as the shared pill
 *  rules). The FC's own lines, the pre-arm reason and the FC state carry
 *  their detail and are composed in `label`. */
export const SPEC_ALERT_KEY: Record<
  Exclude<CockpitAlert["id"], "statusText" | "statusTextWarn" | "prearm" | "fcState">,
  string
> = {
  linkLost: "alert.link_lost",
  linkStale: "alert.link_stale",
  battCrit: "alert.batt_crit",
  battLow: "alert.batt_low",
  videoFrozen: "alert.video_frozen",
  ekfFailsafe: "alert.ekf_failsafe",
  fenceBreach: "alert.fence_breach",
  gpsNo3d: "alert.gps_no_3d",
  rcFailsafe: "alert.rc_failsafe",
  highVibration: "alert.high_vibration",
};

/** MAV_SEVERITY_CRITICAL and MAV_SEVERITY_WARNING; lower values are more severe. */
const MAV_SEVERITY_CRITICAL = 2;
const MAV_SEVERITY_WARNING = 4;

const LEVEL_STYLE: Record<CockpitAlertLevel, { color: string; Icon: typeof Info }> = {
  critical: { color: "var(--hud-crit)", Icon: OctagonAlert },
  warning: { color: "var(--hud-warn)", Icon: TriangleAlert },
  advisory: { color: "var(--hud-ink-2)", Icon: Info },
};

const LEVEL_CLASS: Record<CockpitAlertLevel, string> = {
  critical: "cockpit-alert crit",
  warning: "cockpit-alert warn",
  advisory: "cockpit-alert",
};

/** The latest critical, warning and pre-arm STATUSTEXT lines from this drone's FC. */
function useFcTexts(droneId: string) {
  const protocol = useDroneManager((s) => s.drones.get(droneId)?.protocol);
  const [critical, setCritical] = useState<ReceivedText | null>(null);
  const [warning, setWarning] = useState<ReceivedText | null>(null);
  const [prearm, setPrearm] = useState<ReceivedText | null>(null);
  useEffect(() => {
    if (!protocol) return;
    return protocol.onStatusText(({ severity, text }) => {
      const at = Date.now();
      if (/^PreArm:/i.test(text)) setPrearm({ text: text.replace(/^PreArm:\s*/i, ""), at });
      else if (severity <= MAV_SEVERITY_CRITICAL || isFailsafeAnnouncement(severity, text)) {
        setCritical({ text, at });
      } else if (severity <= MAV_SEVERITY_WARNING) {
        setWarning({ text, at });
      }
    });
  }, [protocol]);
  return { critical, warning, prearm };
}

/** How long the re-acquired advisory stays up. */
export const REACQUIRED_ADVISORY_MS = 4000;

interface RecoveryOccluder {
  recovering: boolean;
  kind: OccluderKind | null;
}

/** The occluder the current recovery last reported: set while the subject is
 *  sought, reset when a new recovery starts or follow goes idle, kept through
 *  the re-acquisition that ends the recovery. */
function foldOccluder(prev: RecoveryOccluder, f: FollowState | null): RecoveryOccluder {
  if (!f) return prev;
  const recovering = isRecoveryPhase(f.phase);
  let kind = recovering && !prev.recovering ? null : prev.kind;
  if (recovering && f.occluder) kind = f.occluder.kind;
  if (f.phase === "idle") kind = null;
  return { recovering, kind };
}

/** The drone's latest follow event while it is a `topic` under `showMs` old;
 * shown once per event, never re-raised. */
function useRecentFollowEvent<T extends FollowEvent["topic"]>(
  droneId: string,
  topic: T,
  showMs: number,
): Extract<FollowEvent, { topic: T }> | null {
  const event = useNavStreamStore((s) => s.byDrone[droneId]?.followEvent);
  const [now, setNow] = useState(Date.now);
  const until = event?.data.topic === topic ? event.receivedAt + showMs : 0;
  // Re-render when it expires; until then the event's own arrival time stands
  // in for the clock.
  useEffect(() => {
    if (until === 0) return;
    const id = window.setTimeout(() => setNow(Date.now()), Math.max(0, until - Date.now()) + 5);
    return () => window.clearTimeout(id);
  }, [until]);
  if (!event || event.data.topic !== topic || Math.max(now, event.receivedAt) >= until) return null;
  return event.data as Extract<FollowEvent, { topic: T }>;
}

/** The re-acquired advisory text. It names what hid the subject when the
 * recovery reported it. */
function useReacquiredAdvisory(droneId: string): string | null {
  const event = useRecentFollowEvent(droneId, "follow.reacquired", REACQUIRED_ADVISORY_MS);
  const follow = useNavStreamStore((s) => s.byDrone[droneId]?.follow?.data ?? null);
  const copy = useHudCopy();
  const [occluder, setOccluder] = useState<RecoveryOccluder>({ recovering: false, kind: null });
  const latest = foldOccluder(occluder, follow);
  if (latest.recovering !== occluder.recovering || latest.kind !== occluder.kind) setOccluder(latest);
  if (!event) return null;
  const text = reacquiredToast(event, copy);
  return latest.kind ? `${text} · ${specString(`follow.occluder.${latest.kind}`)}` : text;
}

/**
 * Every live cockpit alert for this drone, most severe first, with its
 * display text. The critical ones are also drawn as banners under the top
 * bar; the status pill counts and lists all of them.
 */
export function useCockpitAlertList(droneId: string): {
  alerts: CockpitAlert[];
  label: (a: CockpitAlert) => string;
} {
  useThrottledTelemetryVersion();
  useClockTick();

  const selected = useDroneManager((s) => s.selectedDroneId === droneId);
  const armState = useDroneStore((s) => s.armState);
  const armedAt = useDroneStore((s) => s.armedAt);
  const lastHeartbeat = useDroneStore((s) => s.lastHeartbeat);
  const linkClosed = useNodeRegistryStore((s) => s.nodes[droneId]?.lostLink !== undefined);
  const systemStatus = useDroneStore((s) => s.systemStatus);
  const flightMode = useDroneStore((s) => s.flightMode);
  const videoFrozen = useVideoStore((s) => s.isStreaming && s.degradedReason !== null);
  const { critical, warning, prearm } = useFcTexts(droneId);

  const buffers = useTelemetryStore.getState();
  const battery = buffers.battery.latest();
  // -1 ("capacity unknown") and a stale sample both read as no reading, and
  // an unknown battery never alerts.
  const { batteryPct } = deriveHudStatus({ battery }, { armState, flightMode, lastHeartbeat });
  const batteryBand = useBatteryBand(batteryPct);

  const alerts: CockpitAlert[] = selected
    ? deriveCockpitAlerts({
        armState,
        armedAt,
        lastHeartbeat,
        linkClosed,
        systemStatus,
        batteryBand,
        fence: buffers.fenceStatus.latest(),
        ekf: buffers.ekf.latest(),
        sysStatus: buffers.sysStatus.latest(),
        gps: buffers.gps.latest(),
        vibration: buffers.vibration.latest(),
        videoFrozen,
        criticalText: critical,
        warningText: warning,
        prearmText: prearm,
      })
    : [];

  const label = (a: CockpitAlert): string => {
    if (a.id === "statusText" || a.id === "statusTextWarn") return a.detail ?? "";
    if (a.id === "prearm") return `${specString("alert.prearm")}: ${a.detail ?? ""}`;
    if (a.id === "fcState") {
      const state = specString(`alert.fc_state.${a.detail ?? "critical"}`);
      return `${specString("cockpit.status.source.fc_status_text")} ${state}`;
    }
    return specString(SPEC_ALERT_KEY[a.id]);
  };
  return { alerts, label };
}

/**
 * Critical alerts as banners in the flight screen's banner column, plus the
 * short-lived re-acquired advisory. Warnings and advisories live in the status
 * pill's list, so the centre stays clear unless something is critical. The
 * live regions stay mounted while empty, out of the column's flow, so a new
 * alert is announced and an absent one takes no room.
 */
export function CockpitAlerts({ droneId }: { droneId: string }) {
  const { alerts, label } = useCockpitAlertList(droneId);
  const reacquired = useReacquiredAdvisory(droneId);
  const stopped = useRecentFollowEvent(droneId, "follow.stopped", FOLLOW_STOPPED_SHOW_MS);
  const critical = alerts.filter((a) => a.level === "critical");

  return (
    <div
      className={cn(
        BANNER_ORDER.alerts,
        "flex max-w-full flex-col items-center gap-1.5",
        critical.length === 0 && !reacquired && !stopped && "absolute",
      )}
      data-testid="cockpit-alerts"
      data-zone="alert_stack"
    >
      <div role="alert" aria-live="assertive" className="flex max-w-full flex-col items-center gap-1.5">
        {critical.map((a) => (
          <AlertBanner key={`${a.id}:${a.detail ?? ""}`} level={a.level} testId={`cockpit-alert-${a.id}`}>
            {label(a)}
          </AlertBanner>
        ))}
      </div>
      <div aria-live="polite" className="flex max-w-full flex-col items-center gap-1.5">
        {stopped && (
          <AlertBanner level="warning" testId="cockpit-alert-follow-stopped">
            {followStoppedText(stopped.reason)}
          </AlertBanner>
        )}
        {reacquired && (
          <AlertBanner level="advisory" testId="cockpit-alert-reacquired">
            {reacquired}
          </AlertBanner>
        )}
      </div>
    </div>
  );
}

function AlertBanner({ level, testId, children }: { level: CockpitAlertLevel; testId: string; children: string }) {
  const { color, Icon } = LEVEL_STYLE[level];
  return (
    <div
      data-testid={testId}
      data-level={level}
      className={cn(
        LEVEL_CLASS[level],
        "flex max-w-[min(28rem,100%)] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold",
      )}
      style={{
        color: "var(--hud-ink)",
        background: `color-mix(in oklch, ${color} 18%, var(--hud-glass-strong))`,
        borderColor: color,
      }}
    >
      <Icon size={14} style={{ color, flex: "none" }} aria-hidden="true" />
      <span className="sr-only">{specString(`alert.level.${level}`)}: </span>
      <span className="truncate">{children}</span>
    </div>
  );
}
