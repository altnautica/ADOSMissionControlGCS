"use client";

/**
 * @module AgentStatusCard
 * @description What a node is and how its agent is doing: the board, how long
 * it has been up, the round trip to it and, on a node that flies, its flight
 * controller link. Load, memory and disk are the resources card's. Anything
 * that needs the operator is listed under the rows, one line each.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AlertTriangle, Radio, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { fleetSlotAlert } from "@/lib/hud/status-pill";
import { formatDurationSeconds } from "@/lib/i18n/format";
import type { AgentStatus } from "@/lib/agent/types";
import type { AgentCapabilities } from "@/lib/agent/feature-types";
import { showsFcSurfaces, type NodeProfile } from "@/lib/nodes/node-profile";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useFreshness } from "@/lib/agent/freshness";
import {
  deriveMavlinkLink,
  isFcReachable,
  fcLinkRemediation,
  heartbeatAgeLabel,
  mspFcLabel,
} from "@/lib/agent/mavlink-link";
import { Card } from "@/components/ui/card";
import { StatRow, type StatTone } from "@/components/ui/stat";

type RadioStackState = NonNullable<AgentCapabilities["radioStackState"]>;

// The broken-install states worth a line of their own. "ok" and "unpaired" are
// healthy stacks (an unpaired drone is shown by the pairing surface).
const RADIO_STACK_DEGRADED: Partial<Record<RadioStackState, true>> = {
  no_injection: true,
  no_bind_artifacts: true,
  stack_incomplete: true,
};

interface AgentStatusCardProps {
  status: AgentStatus;
  /** The node's profile. Only one that flies (or a Visor whose hub answers)
   * shows a flight controller row; a node with no flight controller is never
   * reported as having lost one. */
  profile?: NodeProfile;
}

export function AgentStatusCard({ status, profile = "drone" }: AgentStatusCardProps) {
  const tq = useTranslations("command.agentStatusCard");
  const t = useTranslations("agent");
  const showsFc = showsFcSurfaces(
    profile,
    isFcReachable({
      fcConnected: status.fc_connected,
      fcVariant: status.fc_variant,
      transportOpen: status.transport_open,
    }),
  );
  // A drone's delivered fleet slot waiting for landing, or a failed radio
  // restart onto it: the cockpit spec's fleet slot alerts.
  const fleetSlot = profile === "ground-station" ? null : fleetSlotAlert(status.radio_fleet_apply);
  const radioStackState = useAgentCapabilitiesStore((s) => s.radioStackState);
  // Control-plane RTT to the agent, null before the first measurement. A stale
  // or offline agent has no current round trip.
  const controlRttMs = useAgentConnectionStore((s) => s.controlRttMs);
  const freshness = useFreshness();
  const isStale = freshness.state !== "live" && freshness.state !== "unknown";
  const rtt = freshness.state === "live" ? controlRttMs : null;
  const board = status.board;
  const remediation =
    showsFc && deriveMavlinkLink(status).state === "silent" ? fcLinkRemediation(status) : null;

  return (
    <Card
      title={t("status")}
      state={isStale ? "stale" : "ready"}
      trailing={<span className="font-mono text-xs text-text-tertiary">v{status.version}</span>}
      bodyClassName="gap-2"
    >
      <div className="@container">
        <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
          <StatRow text label={t("board")} value={board?.name} />
          <StatRow label={t("soc")} value={board?.soc} />
          <StatRow label={t("arch")} value={board?.arch} />
          <StatRow label={t("cores")} value={board?.cpu_cores || null} />
          <StatRow label={t("memory")} value={formatRamGb(board?.ram_mb)} />
          <StatRow label={t("tier")} value={board?.tier} />
          <StatRow
            label={t("uptime")}
            value={status.uptime_seconds == null ? null : formatDurationSeconds(status.uptime_seconds)}
          />
          <StatRow
            label={tq("roundTrip")}
            help={tq("controlPlaneRoundTripTime")}
            value={rtt}
            unit="ms"
            tone={rtt == null || rtt < 80 ? "default" : rtt < 250 ? "warning" : "error"}
          />
          {showsFc && <FcRows status={status} stale={isStale} />}
        </div>
      </div>

      {remediation && <Notice icon={AlertTriangle}>{t(remediation.key, remediation.values)}</Notice>}
      {showsFc && status.fc_command_down_gated === true && (
        <Notice icon={AlertTriangle} role="alert">
          {t("fcCommandGated")}
        </Notice>
      )}
      {fleetSlot && (
        <Notice icon={Radio} role="status" error={fleetSlot.level === "warning"}>
          {t(fleetSlot.id === "fleet_slot_failed" ? "fleetSlotFailed" : "fleetSlotPending", {
            slot: status.radio_fleet_apply?.fleetSlot ?? "",
          })}
        </Notice>
      )}
      {radioStackState !== undefined && RADIO_STACK_DEGRADED[radioStackState] && (
        <Notice icon={Radio} error title={t("radioStack.hint")}>
          {t("radioStack.label")}: {t(`radioStack.state.${radioStackState}`)}
        </Notice>
      )}
    </Card>
  );
}

/**
 * The flight controller link, from the gated truth the agent ships: a bare
 * `fc_connected` cannot tell an open port with no MAVLink from a live link. An
 * identified MSP flight controller reads as connected, labelled by firmware;
 * it never sends a MAVLink heartbeat.
 */
function FcRows({ status, stale }: { status: AgentStatus; stale: boolean }) {
  const t = useTranslations("agent");
  const tq = useTranslations("command.agentStatusCard");
  const link = deriveMavlinkLink(status);
  const up = link.state === "alive" || link.state === "msp";
  const value =
    link.state === "alive"
      ? t("fcConnected")
      : link.state === "msp"
        ? mspFcLabel(link.state, status.fc_firmware)
        : link.state === "silent"
          ? t("fcLink.portOpenNoMavlink")
          : t("fcDisconnected");
  const tone: StatTone = up ? "default" : link.state === "silent" ? "warning" : "error";
  return (
    <>
      <StatRow
        text
        label={tq("flightController")}
        value={value}
        tone={tone}
        stale={stale}
        hint={
          link.transportOpen && status.fc_port ? `${status.fc_port} @ ${status.fc_baud}` : undefined
        }
      />
      {link.hasGatedTruth && link.state !== "msp" && (
        <StatRow
          label={tq("lastHeartbeat")}
          help={tq("timeSinceTheLastDecoded")}
          value={!stale && link.mavlinkAlive ? heartbeatAgeLabel(link.heartbeatAgeS) : null}
        />
      )}
    </>
  );
}

function Notice({
  icon: Icon,
  error = false,
  role,
  title,
  children,
}: {
  icon: LucideIcon;
  error?: boolean;
  role?: "alert" | "status";
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role={role}
      title={title}
      className={cn(
        "flex items-start gap-1.5 rounded-md px-2 py-1.5 text-2xs",
        error ? "bg-status-error/10 text-status-error" : "bg-status-warning/10 text-status-warning",
      )}
    >
      <Icon size={12} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </div>
  );
}

/** Whole gigabytes, or null when the board reports none. */
function formatRamGb(ramMb: number | undefined): string | null {
  return ramMb && Number.isFinite(ramMb) ? `${Math.round(ramMb / 1024)} GB` : null;
}
