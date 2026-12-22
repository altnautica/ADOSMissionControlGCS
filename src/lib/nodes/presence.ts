/**
 * Per-node presence and telemetry sourcing, shared by every surface that asks
 * what one fleet node is reporting and whether anything is still hearing from
 * it.
 *
 * Two maps carry a node's telemetry. The heartbeat row
 * (`nodeStatuses[deviceId].telemetry`) is filled by the LAN status poll; the
 * live stream (`telemetryByDeviceId`) is filled by the demo engine's
 * simulated nodes. So a consumer that reads only the heartbeat row would miss
 * streamed readings. `telemetryValue` is the single merge
 * rule — the fresher of the two, with a stream that has gone quiet treated as
 * absent — and both the display cells and the command gates read through it,
 * so the two can never disagree about whether a node's flight state is known.
 *
 * Presence is the other half of the same honesty rule: a persisted telemetry
 * value is only worth anything while the node is still being heard from, so
 * `selectNodeLiveness` derives live/stale/offline for a fleet id from the
 * newest moment any source heard from it. The grid counters, the sidebar, the
 * Nodes and Swarm boards and the command gates all read it, so one node is
 * never live in one place and offline in another, and a row whose readings
 * have gone dark never keeps enabled flight controls beside them.
 *
 * @module nodes/presence
 * @license GPL-3.0-only
 */

import {
  STALE_THRESHOLD_MS,
  OFFLINE_THRESHOLD_MS,
} from "@/lib/agent/freshness";
import { TELEMETRY_STALE_MS } from "@/lib/telemetry/freshness";
import {
  useCommandFleetStore,
  type CommandNodeStatus,
  type CommandTelemetrySnapshot,
  type StreamedTelemetry,
} from "@/stores/command-fleet-store";
import { useNodeRegistryStore } from "@/stores/node-registry/node-registry-store";

/** How current a node's last contact is. */
export type CommandAgentLiveness = "live" | "stale" | "offline";

/** The membership fields presence is judged from. A fleet node entry fits. */
export interface NodePresence {
  /** Newest heard-from timestamp the membership entry carries. */
  lastSeen?: number | null;
  /** A direct-connect FC is live by presence — it is removed on disconnect. */
  isDirectFc?: boolean;
}

/**
 * Classify a heard-from timestamp against the shared freshness thresholds. The
 * one liveness rule: every surface and gate that asks whether a node is still
 * being heard from judges it here. `now` is injectable so a pure projection
 * can tick on the shared clock.
 */
export function livenessFromTimestamp(
  ts: number | null,
  now: number = Date.now(),
): CommandAgentLiveness {
  if (!ts) return "offline";
  const elapsed = now - ts;
  if (elapsed < STALE_THRESHOLD_MS) return "live";
  if (elapsed < OFFLINE_THRESHOLD_MS) return "stale";
  return "offline";
}

/** The newest moment this node was heard from, across both presence sources. */
export function nodeLastSeen(
  node: NodePresence,
  status: CommandNodeStatus | undefined,
): number | null {
  const candidates = [node.lastSeen, status?.updatedAt].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );
  return candidates.length > 0 ? Math.max(...candidates) : null;
}

const NODE_ID_PREFIX = "node:";

/**
 * How live the node with this fleet id is, read from the registry and the
 * status rows. `member` is the caller's own membership row, when it holds one:
 * a node paired a moment ago is in the list before the registry has it.
 *
 * A flight controller's heartbeat is left out: the readings these surfaces show
 * come from the agent, and a live FC link does not make the agent's last
 * snapshot current.
 */
export function selectNodeLiveness(
  id: string,
  member?: NodePresence,
  now: number = Date.now(),
): CommandAgentLiveness {
  if (member?.isDirectFc === true) return "live";
  const entry = useNodeRegistryStore.getState().nodes[id];
  // A directly connected flight controller has no agent presence; its registry
  // row exists only while its transport is open.
  if (entry && entry.presence.sources.length === 0 && entry.fc.managedId !== null) return "live";
  const deviceId = id.startsWith(NODE_ID_PREFIX) ? id.slice(NODE_ID_PREFIX.length) : id;
  const heard = Math.max(
    member?.lastSeen ?? 0,
    entry?.presence.lastHeartbeat ?? 0,
    useCommandFleetStore.getState().nodeStatuses[deviceId]?.updatedAt ?? 0,
  );
  return livenessFromTimestamp(heard, now);
}

/**
 * The one rule for reading a node's telemetry from the fleet store: whichever
 * of the live stream and the heartbeat row's snapshot is fresher. A stream
 * snapshot older than the telemetry staleness window is absent: a broker that
 * stopped forwarding must not keep a node's last armed state and mode on
 * screen, or behind the flight controls, while its heartbeat carries on.
 */
export function telemetryValue(
  stream: StreamedTelemetry | undefined,
  status: CommandNodeStatus | undefined,
  now: number = Date.now(),
): CommandTelemetrySnapshot | undefined {
  const heartbeat = status?.telemetry;
  if (!stream || now - stream.receivedAt >= TELEMETRY_STALE_MS) return heartbeat;
  if (!heartbeat || !status) return stream;
  return stream.receivedAt >= status.updatedAt ? stream : heartbeat;
}
