 * @description Per-node overview for the `ground-station` profile.
 * Renders mesh role, paired-drone summary, RX link quality, uplink
 * status — the surface a ground-station operator needs at a glance.
 * The node's own ground-station tabs carry the full hardware configuration;
 * this is the landing summary.
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { AgentStatusCard } from "../shared/AgentStatusCard";
import { Sparkline } from "../shared/Sparkline";
import { LogViewer } from "../shared/LogViewer";
import { ServiceTable } from "../shared/ServiceTable";
import { AgentDisconnectedPage } from "../AgentDisconnectedPage";
import { OverviewGrid, OverviewTile } from "./OverviewGrid";
import { NodeReachBlock } from "../shared/NodeReachBlock";
import { NodeNotAttachedNotice } from "./NodeNotAttachedNotice";
  name?: string;
export function GroundStationOverview({ name, nodeDeviceId }: GroundStationOverviewProps) {
  const t = useTranslations("agent");
  const attachedConnected = useAgentConnectionStore((s) => s.connected);
  const connected = direct !== null && attachedConnected;
  const attachedStatus = useAgentSystemStore((s) => s.status);
  const status = direct !== null ? attachedStatus : null;
  const services = useAgentSystemStore((s) => s.services);
  const resources = useAgentSystemStore((s) => s.resources);
  const logs = useAgentSystemStore((s) => s.logs);
  const fetchServices = useAgentSystemStore((s) => s.fetchServices);
  const fetchResources = useAgentSystemStore((s) => s.fetchResources);
  const fetchLogs = useAgentSystemStore((s) => s.fetchLogs);
  const restartService = useAgentSystemStore((s) => s.restartService);
  const restartAll = useAgentSystemStore((s) => s.restartAll);
  useEffect(() => {
    if (connected) {
      fetchServices();
      fetchResources();
      fetchLogs();
    }
  }, [connected, fetchServices, fetchResources, fetchLogs]);

  if (!direct) {
    return (
      <div className="p-4 space-y-4">
        <NodeReachBlock deviceId={nodeDeviceId} />
        <NodeNotAttachedNotice />
      </div>
    );
  }
  if (!status) {
    if (!connected) {
      return (
        <>
          {/* Why this browser cannot use the node, when the reason is known
              (secure page, refused key, address taken by another agent). */}
          <div className="px-4 pt-4">
            <NodeReachBlock deviceId={nodeDeviceId} />
          </div>
          <AgentDisconnectedPage />
        </>
      );
    }
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <div className="w-5 h-5 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-text-secondary">{t("waitingForStatus")}</p>
      </div>
    );
  }
  const title =
    name ||
    status.board?.name ||
    status.board?.model ||
    t("groundStationFallbackTitle");
    <div className="p-4 space-y-4">
      {loraAdvertised ? (
        <div className="flex flex-wrap gap-2">
          <GroundStationLoraChip agentUrl={agentUrl} apiKey={apiKey} />
        </div>
      ) : null}
      <OverviewGrid>
        <OverviewTile span="half">
          <AgentStatusCard status={status} profile="ground-station" />
        </OverviewTile>
        <OverviewTile span="half">
          <GroundStationLinkCard />
        </OverviewTile>
        <OverviewTile span="third">
          <PairedDroneCard />
        </OverviewTile>
        <OverviewTile span="third">
          <GroundStationUplinkCard />
        </OverviewTile>
        <OverviewTile span="third">
          <GroundStationMeshCard />
        </OverviewTile>
        <OverviewTile span="half">
          <GroundStationVideoCard />
        </OverviewTile>
        <OverviewTile span="half">
          <div className="space-y-3">
            {resources && <SystemResourceGauges resources={resources} />}
            <Sparkline series="cpuHistory" tokenColor="--color-accent-primary" />
            <Sparkline series="memoryHistory" tokenColor="--color-text-secondary" />
          </div>
        </OverviewTile>
        <OverviewTile span="half">
          <ServiceTable
            services={services}
            onRestart={restartService}
            onRestartAll={restartAll}
          />
        </OverviewTile>
        <OverviewTile span="half">
          <LogViewer logs={logs} onRefresh={fetchLogs} />
        </OverviewTile>
      </OverviewGrid>
    </div>