"use client";

/**
 * @module MeshTab
 * @description Renders the "Mesh & RX" surface for a ground-station node: the
 * role picker, then batman-adv mesh health / neighbours / gateways, then the
 * distributed-receive data plane.
 *
 * The two halves used to be separate tabs, each polling `/role` on its own
 * cadence and each rendering its own role picker, and both were gated on the
 * node ALREADY being a relay or receiver. A freshly-imaged box is `unset` and
 * a solo box is `direct`, so the only role picker in node detail was hidden
 * from exactly the nodes that needed it. This tab is therefore always present:
 * control plane and data plane for one mesh, with one role poll and one
 * picker, reachable at any role.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { meshApiFromAgent } from "@/lib/api/ground-station/mesh-source";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { MeshHealthCard } from "@/components/hardware/MeshHealthCard";
import { MeshNeighborsTable } from "@/components/hardware/MeshNeighborsTable";
import { MeshGatewaysTable } from "@/components/hardware/MeshGatewaysTable";
import { RoleChangeCard } from "@/components/hardware/RoleChangeCard";
import { DistributedRxPanel } from "@/components/hardware/DistributedRxPanel";
import { Page } from "@/components/ui/page";
import { CardPairs } from "../CardPairs";
import { Button } from "@/components/ui/button";
import { LinkUpPlaceholder } from "@/components/shared/link-up/LinkUpPlaceholder";
import { useGroundStationPoll } from "./use-gs-poll";

const POLL_INTERVAL_MS = 3000;

export interface MeshTabProps {
  /** The node this tab is rendered for; its reads and the role write go to
   * this node's own connection, never the (lagging) focused one. */
  nodeDeviceId: string | null;
}

export function MeshTab({ nodeDeviceId }: MeshTabProps) {
  const tq = useTranslations("command.meshTab");
  const direct = useNodeDirectAgent(nodeDeviceId);
  const agentUrl = direct?.agentUrl ?? null;
  const apiKey = direct?.apiKey ?? null;
  const target = meshApiFromAgent(agentUrl, apiKey)?.baseUrl ?? null;
  // The role and mesh slices are shown only when they were read from this node.
  const owned = useGroundStationStore((s) => target !== null && s.meshFor === target);
  const loadRole = useGroundStationStore((s) => s.loadRole);
  const loadMesh = useGroundStationStore((s) => s.loadMesh);
  const loadDistributedRx = useGroundStationStore((s) => s.loadDistributedRx);
  // Read the role INFO, not a `?? "direct"` collapse. A failed `/role` fetch
  // leaves `info` null, and reporting that as "this node is in direct mode" is
  // an affirmative, wrong statement that also buried the error naming the fix.
  const storeRoleInfo = useGroundStationStore((s) => s.role.info);
  const storeRoleError = useGroundStationStore((s) => s.role.error);
  const storeMeshError = useGroundStationStore((s) => s.mesh.error);
  const roleInfo = owned ? storeRoleInfo : null;
  const roleError = owned ? storeRoleError : null;
  const meshError = owned ? storeMeshError : null;

  useGroundStationPoll(
    agentUrl,
    apiKey,
    POLL_INTERVAL_MS,
    async (api) => {
      await loadRole(api);
      await loadMesh(api);
      await loadDistributedRx(api);
    },
    meshApiFromAgent,
  );

  const retry = () => {
    const api = meshApiFromAgent(agentUrl, apiKey);
    if (api) void loadMesh(api);
  };

  const role = roleInfo?.current ?? null;
  const meshCarriesTraffic = role === "relay" || role === "receiver";
  const noDirect = direct === null;

  return (
    <Page
      variant="wide"
      title={tq("meshRX")}
      help={
        <>
          <p>{tq("selfHealingWirelessMeshBetween")}</p>
          <p className="mt-1.5">{tq("roleHint")}</p>
        </>
      }
    >
      {noDirect ? <LinkUpPlaceholder variant="loading" /> : null}
      {roleError && <ErrorLine text={roleError} />}
      {meshCarriesTraffic && meshError && <ErrorLine text={meshError} onRetry={retry} />}

      <CardPairs>
        {/* The role picker leads: it is the control that makes the rest of this
            page meaningful, and on a direct or unset node the only thing to do. */}
        <RoleChangeCard nodeDeviceId={nodeDeviceId} variant={meshCarriesTraffic ? "switch" : "empty"} />
        {meshCarriesTraffic && (
          <>
            <MeshHealthCard />
            <MeshNeighborsTable />
            <MeshGatewaysTable />
          </>
        )}
      </CardPairs>
      {meshCarriesTraffic && <DistributedRxPanel role={role} />}
    </Page>
  );
}

function ErrorLine({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const t = useTranslations("command.meshTab");
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 rounded-lg bg-status-error/10 px-3 py-2 text-xs text-status-error"
    >
      <span>{text}</span>
      {onRetry && (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          {t("retry")}
        </Button>
      )}
    </div>
  );
}
