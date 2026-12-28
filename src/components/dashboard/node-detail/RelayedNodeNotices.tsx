"use client";

/**
 * @module node-detail/RelayedNodeNotices
 * @description The node-detail notices that come from a ground station's
 * fleet tables and from the relay itself:
 *
 * - that aircraft in a fleet share one MAVLink system id, on the ground station
 *   and on each of them. Nothing here is affected; programs that address
 *   aircraft by that id are;
 * - "Waiting for vehicle identity" on a relayed drone whose flight controller
 *   the station has not heard yet (no flight link is opened until it has);
 * - a drone whose station lists no fleet, which this app cannot fly through it;
 * - the drone's relay credential state when it is not `held`, unless the drone
 *   is on the station's hotspot or router, where no credential is needed;
 * - why the last relayed connect was refused (relay ticket or the drone's own
 *   API), from the relay's own answer.
 *
 * Reads the tables `RelayedDroneBridge` and `FleetMembersBridge` poll; renders
 * nothing when no notice applies.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { AlertOctagon, Info } from "lucide-react";
import {
  slotRowFor,
  useFleetSlotsStore,
} from "@/stores/ground-station/fleet-slots-store";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import type { RelayReach } from "@/lib/nodes/relay-reach";

export interface RelayedNodeNoticesProps {
  /** The node's bare agent device id. */
  deviceId: string;
  profile: string | undefined;
  /** `node:<groundDeviceId>` this drone is reached through, when relayed. */
  reachedVia: string | null | undefined;
  /** The relay-proxy reach, when this browser can reach the drone through
   * its ground station. */
  relayReach: RelayReach | null;
}

const BANNER = "flex items-start gap-2 border-b px-3 py-2 text-xs";

export function RelayedNodeNotices({ deviceId, profile, reachedVia, relayReach }: RelayedNodeNoticesProps) {
  const t = useTranslations("nodeNotices");
  const byGround = useFleetSlotsStore((s) => s.byGround);
  const fleets = useFleetMembersStore((s) => s.byGround);
  const relayRefusal = useAgentConnectionStore((s) => (s.relay ? s.relayRefusal : null));

  const groundDeviceId = reachedVia ? deviceIdFromNodeId(reachedVia) : null;
  const slot = groundDeviceId ? slotRowFor(byGround, groundDeviceId, deviceId) : null;
  const member = groundDeviceId ? fleets[groundDeviceId]?.doc.members.find((m) => m.device_id === deviceId) : undefined;
  const sharing =
    profile === "ground-station"
      ? (fleets[deviceId]?.doc.members ?? []).filter((m) => m.system_id_conflict)
      : member?.system_id_conflict
        ? [member]
        : [];
  const sharedIds = new Set(sharing.flatMap((m) => (m.system_id === null ? [] : [m.system_id])));

  const notices: ReactNode[] = [];
  for (const id of sharedIds) {
    notices.push(
      <div
        key={`sysid-${id}`}
        role="status"
        className={`${BANNER} border-border-default bg-bg-secondary text-text-secondary`}
      >
        <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{t("sysidConflict", { id })}</span>
      </div>,
    );
  }

  if (slot || member) {
    if (!member || member.system_id === null) {
      const [title, detail] = member
        ? (["waitingIdentity", "waitingIdentityDetail"] as const)
        : (["noFleetTable", "noFleetTableDetail"] as const);
      notices.push(
        <div
          key="identity"
          role="status"
          className={`${BANNER} border-border-default bg-bg-secondary text-text-secondary`}
        >
          <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-medium text-text-primary">{t(title)}</span>{" "}
            {t(detail)}
          </span>
        </div>,
      );
    }
    if (slot && slot.relay_credential !== "held" && member?.bearer !== "wifi") {
      notices.push(
        <div
          key="credential"
          role="status"
          className={`${BANNER} border-status-warning/40 bg-status-warning/10 text-status-warning`}
        >
          <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {slot.relay_credential === "conflict" ? t("credentialConflict") : t("credentialPending")}
          </span>
        </div>,
      );
    }
  }

  if (relayReach && relayRefusal) {
    notices.push(
      <div
        key="refusal"
        role="alert"
        className={`${BANNER} border-status-error/40 bg-status-error/10 text-status-error`}
      >
        <AlertOctagon size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          {relayRefusal.kind === "peerApi"
            ? t("relayRefusal.peerApi", { detail: relayRefusal.detail ?? "—" })
            : t(`relayRefusal.${relayRefusal.reason}`)}
        </span>
      </div>,
    );
  }

  if (notices.length === 0) return null;
  return <div className="flex flex-col flex-shrink-0">{notices}</div>;
}
