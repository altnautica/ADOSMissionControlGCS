"use client";

/**
 * @module NetworkTab
 * @description Command-tab home for the ground-station uplink
 * configuration. Composes per-uplink sections (WiFi AP + client,
 * Ethernet, 4G modem), the operator's own router for the fleet and the uplink priority + share-uplink
 * panel. Polls /network every 2 s. The Overview tab owns the uplink
 * WS subscription. Renders the networking surface for a ground-station node.
 * The access point, the router and the uplink order wait in the change bar until
 * Save. In demo mode only the router answers a write; every other says it is
 * inert.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { GsPage } from "./GsPage";
import { CardPairs } from "../CardPairs";
import { openAgentPage } from "../open-agent-page";
import { LinkUpPlaceholder } from "@/components/shared/link-up/LinkUpPlaceholder";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { isDemoMode } from "@/lib/utils";
import { AgentArmedRefusal, AgentWriteRefusal, type ArmedOverrideOptions } from "@/lib/agent/agent-client/transport";
import { groundStationApiFromAgent, type ApUpdate, type FleetRouterUpdate } from "@/lib/api/ground-station-api";
import { useGroundStationPoll } from "./use-gs-poll";
import { useFleetRouter } from "./use-fleet-router";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { useDemoMode } from "@/hooks/use-demo-mode";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { INITIAL_UPLINK } from "@/stores/ground-station/initial-state";
import { AccessPointCard } from "@/components/hardware/network/AccessPointCard";
import { FleetRouterCard } from "@/components/hardware/network/FleetRouterCard";
import { WifiClientCard } from "@/components/hardware/network/WifiClientCard";
import { EthernetSection } from "@/components/hardware/network/EthernetSection";
import { CellularSection } from "@/components/hardware/network/CellularSection";
import { UplinkPriorityPanel } from "@/components/hardware/network/UplinkPriorityPanel";
import { AdapterStabilityCard } from "@/components/hardware/network/AdapterStabilityCard";
import { WifiPowersaveCard } from "@/components/hardware/network/WifiPowersaveCard";
import { NetworkPageModals } from "@/components/hardware/network/NetworkPageModals";

const POLL_INTERVAL_MS = 2000;

export interface NetworkTabProps {
  /** The node this tab is rendered for; its reads and writes go to this node's
   * own connection, never the (lagging) focused one. */
  nodeDeviceId: string | null;
}

export function NetworkTab({ nodeDeviceId }: NetworkTabProps) {
  const tk = useTranslations("command.networkTab");
  const direct = useNodeDirectAgent(nodeDeviceId);
  const agentUrl = direct?.agentUrl ?? null;
  const apiKey = direct?.apiKey ?? null;
  // The network slices are shown only when they were read from this node. The
  // demo's are seeded for the node on screen and name no address.
  const demo = useDemoMode();
  const target = groundStationApiFromAgent(agentUrl, apiKey)?.baseUrl ?? null;
  const uplinkOwned = useGroundStationStore((s) => demo || (target !== null && s.uplinkFor === target));

  const storeAp = useGroundStationStore((s) => s.ap);
  const ap = uplinkOwned ? storeAp : null;
  const storeNetwork = useGroundStationStore((s) => s.network);
  const network = uplinkOwned ? storeNetwork : null;
  const storeModem = useGroundStationStore((s) => s.modem);
  const modem = uplinkOwned ? storeModem : null;
  const storeUplink = useGroundStationStore((s) => s.uplink);
  const uplink = uplinkOwned ? storeUplink : INITIAL_UPLINK;
  const storeEthernetConfig = useGroundStationStore((s) => s.ethernetConfig);
  const ethernetConfig = uplinkOwned ? storeEthernetConfig : null;
  const loadEthernetConfig = useGroundStationStore((s) => s.loadEthernetConfig);
  const lastError = useGroundStationStore((s) => s.lastError);
  const loadNetwork = useGroundStationStore((s) => s.loadNetwork);
  const applyAp = useGroundStationStore((s) => s.applyAp);
  const leaveWifi = useGroundStationStore((s) => s.leaveWifi);
  const loadModem = useGroundStationStore((s) => s.loadModem);
  const loadPriority = useGroundStationStore((s) => s.loadPriority);
  const applyPriority = useGroundStationStore((s) => s.applyPriority);
  const toggleShareUplink = useGroundStationStore((s) => s.toggleShareUplink);

  const { toast } = useToast();
  const t = useTranslations("hardware");
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();
  const fleetRouter = useFleetRouter(nodeDeviceId, direct);

  // The client for a write. Demo mode has a truthy agent URL but no REST
  // endpoint, so a write there says it is inert instead of doing nothing.
  const writeClient = () => {
    const client = groundStationApiFromAgent(agentUrl, apiKey);
    if (!client && isDemoMode()) toast(t("demoReadOnly"), "info");
    return client;
  };

  // Modals / dialogs
  const [pairOpen, setPairOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [ethernetOpen, setEthernetOpen] = useState(false);
  const [leaveWifiConfirmOpen, setLeaveWifiConfirmOpen] = useState(false);
  const [shareUplinkConfirmOpen, setShareUplinkConfirmOpen] = useState(false);

  // One in-flight request at a time at a fixed cadence (see use-gs-poll).
  useGroundStationPoll(agentUrl, apiKey, POLL_INTERVAL_MS, loadNetwork);

  // Load modem and priority once on mount (they change infrequently).
  useEffect(() => {
    const client = groundStationApiFromAgent(agentUrl, apiKey);
    if (!client) return;
    void loadModem(client);
    void loadPriority(client);
    void loadEthernetConfig(client);
  }, [agentUrl, apiKey, loadModem, loadPriority, loadEthernetConfig]);

  /** Run a write the node refuses while the vehicle is armed. Resolves
   * undefined when the operator declines to override: nothing was sent. */
  const guarded = async <T,>(attempt: (opts: ArmedOverrideOptions) => Promise<T>): Promise<T | undefined> => {
    try {
      return await withArmedOverride((force) => attempt({ force }));
    } catch (err) {
      if (err instanceof AgentArmedRefusal) return undefined;
      throw err;
    }
  };

  /** The client for a write the change bar sends, which reports why it failed. */
  const saveClient = () => {
    const client = groundStationApiFromAgent(agentUrl, apiKey);
    if (!client) throw new AgentWriteRefusal(t("demoReadOnly"));
    return client;
  };

  const saveAp = async (update: ApUpdate) => {
    const client = saveClient();
    const res = await withArmedOverride((force) => applyAp(client, update, { force }));
    if (res.ap === null) throw new AgentWriteRefusal(res.error ?? tk("accessPointFailed"));
    if (res.error) toast(res.error, "warning");
  };

  const saveRouter = (update: FleetRouterUpdate) =>
    withArmedOverride((force) => fleetRouter.save(update, { force }));

  const handleConfirmLeaveWifi = async () => {
    setLeaveWifiConfirmOpen(false);
    const client = writeClient();
    if (!client) return;
    const ok = await guarded((opts) => leaveWifi(client, opts));
    if (ok) toast(tk("disconnectedFromWiFiNetwork"), "info");
  };

  const savePriority = async (next: string[]) => {
    if ((await applyPriority(saveClient(), next)) === null) {
      throw new AgentWriteRefusal(tk("failedToUpdateUplinkPriority"));
    }
  };

  const applyShareUplink = async (next: boolean) => {
    const client = writeClient();
    if (!client) return;
    const res = await guarded((opts) => toggleShareUplink(client, next, opts));
    if (res === null) toast(tk("failedToUpdateShareSetting"), "error");
  };

  const handleShareToggle = (next: boolean) => {
    if (next) {
      setShareUplinkConfirmOpen(true);
      return;
    }
    void applyShareUplink(false);
  };

  const handleConfirmShareUplink = () => {
    setShareUplinkConfirmOpen(false);
    void applyShareUplink(true);
  };

  const page = { id: "network", nodeDeviceId, title: tk("network"), help: tk("manageEveryUplinkPathWiFi") };
  if (direct === null) {
    return (
      <GsPage {...page}>
        <LinkUpPlaceholder variant="loading" />
      </GsPage>
    );
  }

  return (
    <GsPage
      {...page}
      actions={
        <Button variant="secondary" size="sm" onClick={() => setPairOpen(true)}>
          {tk("pairWithDrone")}
        </Button>
      }
    >
      <CardPairs>
        <AccessPointCard ap={ap} lastError={fleetRouter.restarting ? null : lastError} onSave={saveAp} />

        {/* Short cards beside a tall one: stacked, each at its own height. */}
        <div className="flex flex-col gap-3 [&>*]:h-auto">
          {fleetRouter.supported && <FleetRouterCard router={fleetRouter.router} onSave={saveRouter} />}

          <WifiClientCard
            wifiClient={network?.wifi_client}
            onScan={() => setScanOpen(true)}
            onLeave={() => setLeaveWifiConfirmOpen(true)}
          />

          <EthernetSection
            ethernet={network?.ethernet}
            ethernetConfig={ethernetConfig}
            onConfigure={() => setEthernetOpen(true)}
          />
        </div>

        <CellularSection modem={modem} onOpenSettings={() => openAgentPage("cellular")} />

        <UplinkPriorityPanel
          uplink={uplink}
          shareEnabled={Boolean(network?.share_uplink)}
          onSavePriority={savePriority}
          onShareToggle={handleShareToggle}
        />

        <AdapterStabilityCard nodeDeviceId={nodeDeviceId} />

        <WifiPowersaveCard nodeDeviceId={nodeDeviceId} />
      </CardPairs>

      <NetworkPageModals
        nodeDeviceId={nodeDeviceId}
        pairOpen={pairOpen}
        setPairOpen={setPairOpen}
        scanOpen={scanOpen}
        setScanOpen={setScanOpen}
        ethernetOpen={ethernetOpen}
        setEthernetOpen={setEthernetOpen}
        ethernetConfig={ethernetConfig}
        leaveWifiConfirmOpen={leaveWifiConfirmOpen}
        setLeaveWifiConfirmOpen={setLeaveWifiConfirmOpen}
        onConfirmLeaveWifi={handleConfirmLeaveWifi}
        shareUplinkConfirmOpen={shareUplinkConfirmOpen}
        setShareUplinkConfirmOpen={setShareUplinkConfirmOpen}
        onConfirmShareUplink={handleConfirmShareUplink}
      />
      {armedOverrideDialog}
    </GsPage>
  );
}
