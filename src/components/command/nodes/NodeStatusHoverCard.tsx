"use client";

/**
 * @module nodes/NodeStatusHoverCard
 * @description The profile-aware status card shown when the operator hovers a
 * whole sidebar node row (not just a badge). It reads the honest per-node
 * `CommandNodeStatus` (keyed by deviceId) and renders only what is logical for
 * the node's profile:
 *   - drone            → flight-controller link + onboard-computer (SBC) status,
 *                        or an "add a companion" hint on an FC-only drone.
 *   - ground-station   → role + host metrics + services + WFB peer.
 *   - workstation, visor, or a profile this build does not know
 *                      → host metrics + services + cores/RAM.
 * It never fabricates flight data on a non-drone node, and it reads only the
 * per-node cloud status (never the ground-station / compute singleton stores,
 * which reflect only the *selected* node) so a hovered row can't show another
 * node's data (no fabricated reading).
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  useCommandFleetStore,
  type CommandNodeStatus,
} from "@/stores/command-fleet-store";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import type { StatusLevel } from "@/lib/status-level";
import { StatusDot } from "@/components/ui/status-dot";
import { droneLiveness } from "../fleet/types";
import {
  deriveMavlinkLink,
  heartbeatAgeLabel,
  mspFcLabel,
} from "@/lib/agent/mavlink-link";
import { fcFlavorLabel } from "@/lib/protocol/fc-firmware-label";
import { agentEffProfile, groundRoleKey } from "@/lib/nodes/node-profile";
import {
  useNodeDisplayName,
  useReachedViaName,
} from "@/lib/nodes/reach-provenance";
import { countRunning } from "@/lib/agent/service-state";
import {
  selectDeviceCapabilities,
  useAgentCapabilitiesStore,
} from "@/stores/agent-capabilities";

/** The hover-card label key for each host-only profile. */
const HOST_LABEL = {
  workstation: "computeNode",
  visor: "visor",
  unknown: "agentNode",
} as const;

function fmtPct(v?: number | null): string {
  return v != null ? `${Math.round(v)}%` : "—";
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-bg-tertiary/50 px-1.5 py-1 text-center">
      <p className="text-2xs text-text-tertiary">{label}</p>
      <p className="font-mono text-2xs text-text-primary">{value}</p>
    </div>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded bg-bg-tertiary px-1.5 py-0.5 text-2xs text-text-secondary">
      {children}
    </span>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="text-2xs text-text-tertiary">{children}</p>
  );
}

/** CPU / MEM / TEMP grid, shown only when the node reports host metrics. */
function HostMetrics({
  cpu,
  mem,
  temp,
}: {
  cpu?: number;
  mem?: number;
  temp?: number | null;
}) {
  const t = useTranslations("telemetryStrip");
  return (
    <div className="grid grid-cols-3 gap-1.5">
      <Metric label="CPU" value={fmtPct(cpu)} />
      <Metric label="MEM" value={fmtPct(mem)} />
      <Metric label={t("temp")} value={temp != null ? `${Math.round(temp)}°` : "—"} />
    </div>
  );
}

/** The FC link state for this card, from the per-node camelCase cloud fields.
 * The state itself comes from the canonical derivation (which takes the agent's
 * snake_case status), so this only maps it onto a label and a dot. */
function fcLinkState(status: {
  fcVariant?: string;
  fcFirmware?: string;
  transportOpen?: boolean;
  mavlinkAlive?: boolean;
  fcConnected?: boolean;
}, tq: (key: string) => string): { label: string; level: StatusLevel; msp?: boolean } {
  const link = deriveMavlinkLink({
    transport_open: status.transportOpen,
    // An agent that does not split the link into layers still reports whether
    // its flight controller is connected.
    mavlink_alive: status.mavlinkAlive ?? status.fcConnected,
    fc_variant: status.fcVariant,
  });
  switch (link.state) {
    case "alive":
      return { label: tq("fcConnected"), level: "good" };
    case "msp":
      return {
        label: mspFcLabel(link.state, status.fcFirmware) ?? tq("fcMsp"),
        level: "good",
        msp: true,
      };
    case "silent":
      return { label: tq("fcSilent"), level: "warning" };
    case "down":
      return { label: tq("fcDisconnected"), level: "offline" };
  }
}

export function NodeStatusHoverCard({ node }: { node: FleetNodeEntry }) {
  const status = useCommandFleetStore((s) => s.nodeStatuses[node.deviceId]);
  const profile = agentEffProfile(node.profile);
  const live = droneLiveness(node);
  const tq = useTranslations("command.nodeStatusHoverCard");

  const typeLabel = tq(
    profile === "ground-station"
      ? "groundStation"
      : profile === "drone" || profile === "flight-controller"
        ? "drone"
        : HOST_LABEL[profile],
  );

  // Offline: an honest single line, never a fabricated fresh reading (no fabricated reading).
  if (live === "offline") {
    return (
      <div className="w-56 space-y-1">
        <p className="text-xs font-medium text-text-primary">{node.name}</p>
        <p className="flex items-center gap-1.5 text-2xs text-text-tertiary">
          <StatusDot status="offline" size="xs" /> {typeLabel} · {tq("offline")}
        </p>
      </div>
    );
  }

  const stale = live === "stale";
  const running = status?.services ? countRunning(status.services) : 0;
  const total = status?.services?.length ?? 0;
  const hasHostMetrics =
    status != null &&
    (status.cpuPercent != null ||
      status.memoryPercent != null ||
      status.temperature != null);

  return (
    <div className={`w-64 space-y-2.5 text-left ${stale ? "opacity-70" : ""}`}>
      {stale && (
        <p className="flex items-center gap-1.5 text-2xs text-status-serious">
          <StatusDot status="serious" size="xs" /> {tq("stale")}
        </p>
      )}

      {profile === "drone" && (
        <DroneBody node={node} status={status} running={running} total={total} />
      )}

      {profile === "ground-station" && (
        <GroundStationBody
          node={node}
          status={status}
          running={running}
          total={total}
          hasHostMetrics={hasHostMetrics}
        />
      )}

      {(profile === "workstation" || profile === "visor" || profile === "unknown") && (
        <HostBody
          label={typeLabel}
          node={node}
          status={status}
          running={running}
          total={total}
          hasHostMetrics={hasHostMetrics}
        />
      )}
    </div>
  );
}

/** The WFB reach hop for a transitively-enrolled drone: which ground node it is
 * linked through, and the WFB `-p1` RSSI the ground node heard it at. Honest:
 * an unknown hop / RSSI reads as such, never a confident value (no fabricated reading). */
function RelayReachSection({
  node,
  status,
}: {
  node: FleetNodeEntry;
  status: CommandNodeStatus | undefined;
}) {
  const t = useTranslations("nodeConsole");
  const gsName = useReachedViaName(node.reachedVia);
  const rssi = status?.peerRssiDbm;
  const gsDisplay =
    gsName ??
    (node.reachedVia?.startsWith("node:")
      ? node.reachedVia.slice("node:".length)
      : (node.reachedVia ?? "—"));
  return (
    <section className="space-y-1 border-b border-border-default pb-2">
      <SectionLabel>{t("provenance.reach")}</SectionLabel>
      <p className="flex items-center gap-1.5 text-2xs text-text-primary">
        <StatusDot status="idle" size="xs" />
        {t("provenance.linkedViaWfb", { node: gsDisplay })}
      </p>
      <p className="font-mono text-2xs text-text-tertiary">
        {typeof rssi === "number"
          ? t("provenance.wfbRssi", { rssi })
          : t("provenance.wfbUnverified")}
      </p>
    </section>
  );
}

function DroneBody({
  node,
  status,
  running,
  total,
}: {
  node: FleetNodeEntry;
  status: CommandNodeStatus | undefined;
  running: number;
  total: number;
}) {
  const tq = useTranslations("command.nodeStatusHoverCard");
  const link = fcLinkState({
    fcVariant: node.fcVariant,
    fcFirmware: node.fcFirmware,
    transportOpen: node.transportOpen,
    fcConnected: node.fcConnected,
    mavlinkAlive: status?.mavlinkAlive,
  }, tq);
  const flav = fcFlavorLabel(node.fcFirmware, node.frameType);
  const portBaud =
    status?.transportOpen !== false && status?.fcPort
      ? `${status.fcPort}${status.fcBaud ? ` @ ${status.fcBaud}` : ""}`
      : null;
  const hbGated = status?.transportOpen !== undefined || status?.mavlinkAlive !== undefined;
  const showHeartbeat = hbGated && link.level !== "warning" && !link.msp;

  const hasCompanion = !!node.board;
  // Capability chips come from what this node has described about itself; a
  // node never heard from shows none.
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, node.deviceId));
  const chips = [
    caps && caps.cameras.length > 0 ? tq("chipVideo") : null,
    caps?.visionAvailable === true ? tq("chipVision") : null,
    caps && (caps.compute.npu_available || caps.compute.gpu_available) ? tq("chipCompute") : null,
  ].filter((c): c is string => c !== null);

  return (
    <>
      {node.reachedVia && <RelayReachSection node={node} status={status} />}
      <section className="space-y-1">
        <SectionLabel>{tq("flightController")}</SectionLabel>
        <p className="flex items-center gap-1.5 text-2xs text-text-primary">
          <StatusDot status={link.level} size="xs" /> {link.label}
        </p>
        {flav && <p className="text-2xs text-text-tertiary">{flav}</p>}
        {portBaud && (
          <p className="font-mono text-2xs text-text-tertiary">{portBaud}</p>
        )}
        {showHeartbeat && (
          <p className="font-mono text-2xs text-text-tertiary">
            MAVLink {heartbeatAgeLabel(status?.heartbeatAgeS ?? null)}
          </p>
        )}
      </section>

      {hasCompanion ? (
        <section className="space-y-2 border-t border-border-default pt-2">
          <div>
            <SectionLabel>{tq("onboardComputer")}</SectionLabel>
            <p className="text-2xs text-text-tertiary">
              {node.board ?? tq("companion")}
              {node.tier != null ? ` · ${tq("tier", { tier: node.tier })}` : ""}
            </p>
          </div>
          <HostMetrics
            cpu={status?.cpuPercent}
            mem={status?.memoryPercent}
            temp={status?.temperature}
          />
          {(total > 0 || status?.videoState) && (
            <p className="text-2xs text-text-tertiary">
              {[
                total > 0 ? tq("services", { running, total }) : null,
                status?.videoState ? tq("videoState", { state: status.videoState }) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {chips.map((chip) => (
                <Chip key={chip}>{chip}</Chip>
              ))}
            </div>
          )}
        </section>
      ) : (
        <p className="border-t border-border-default pt-2 text-2xs text-text-tertiary">
          {tq("noCompanion")}
        </p>
      )}
    </>
  );
}

function GroundStationBody({
  node,
  status,
  running,
  total,
  hasHostMetrics,
}: {
  node: FleetNodeEntry;
  status: CommandNodeStatus | undefined;
  running: number;
  total: number;
  hasHostMetrics: boolean;
}) {
  const tq = useTranslations("command.nodeStatusHoverCard");
  const t = useTranslations("nodeConsole");
  const roleLabel = t(`role.${groundRoleKey(node.role)}`);
  const peer = status?.peerDeviceId;
  const peerRssi = status?.peerRssiDbm;
  const peerName = useNodeDisplayName(peer ?? null);
  const peerDisplay =
    peerName ?? (peer ? `${peer.slice(0, 8)}` : null);

  return (
    <section className="space-y-2">
      <div>
        <SectionLabel>{tq("groundStation")}</SectionLabel>
        <p className="text-2xs text-text-primary">
          {roleLabel}
          {node.board ? ` · ${node.board}` : ""}
          {node.tier != null ? ` · ${tq("tier", { tier: node.tier })}` : ""}
        </p>
      </div>
      {hasHostMetrics && (
        <HostMetrics
          cpu={status?.cpuPercent}
          mem={status?.memoryPercent}
          temp={status?.temperature}
        />
      )}
      {total > 0 && (
        <p className="text-2xs text-text-tertiary">
          {tq("services", { running, total })}
        </p>
      )}
      {peerDisplay && (
        <p className="font-mono text-2xs text-text-tertiary">
          {t("provenance.relaying", { node: peerDisplay })}
          {peerRssi != null
            ? ` · ${t("provenance.wfbRssi", { rssi: peerRssi })}`
            : ""}
        </p>
      )}
      <p className="text-2xs text-text-tertiary">
        {tq("openRadio")}
      </p>
    </section>
  );
}

/** A node without flight or radio identity of its own (workstation, Visor, or
 * an unrecognised profile): board, host metrics, services. */
function HostBody({
  label,
  node,
  status,
  running,
  total,
  hasHostMetrics,
}: {
  label: string;
  node: FleetNodeEntry;
  status: CommandNodeStatus | undefined;
  running: number;
  total: number;
  hasHostMetrics: boolean;
}) {
  const tq = useTranslations("command.nodeStatusHoverCard");
  const cores = status?.cpuCores;
  const ramGb = status?.boardRamMb != null ? Math.round(status.boardRamMb / 1024) : null;

  return (
    <section className="space-y-2">
      <div>
        <SectionLabel>{label}</SectionLabel>
        <p className="text-2xs text-text-primary">
          {node.board ?? label}
          {node.tier != null ? ` · ${tq("tier", { tier: node.tier })}` : ""}
        </p>
      </div>
      {hasHostMetrics && (
        <HostMetrics
          cpu={status?.cpuPercent}
          mem={status?.memoryPercent}
          temp={status?.temperature}
        />
      )}
      {(cores != null || ramGb != null) && (
        <p className="font-mono text-2xs text-text-tertiary">
          {cores != null ? tq("cores", { count: cores }) : ""}
          {cores != null && ramGb != null ? " · " : ""}
          {ramGb != null ? `${ramGb} GB RAM` : ""}
        </p>
      )}
      {total > 0 && (
        <p className="text-2xs text-text-tertiary">
          {tq("services", { running, total })}
        </p>
      )}
      <p className="text-2xs text-text-tertiary">
        {tq("openAgent")}
      </p>
    </section>
  );
}
