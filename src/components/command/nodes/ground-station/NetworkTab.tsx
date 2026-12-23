"use client";

/**
 * @module NetworkTab
 * @description Command-tab home for the ground-station uplink
 * configuration. Composes per-uplink sections (WiFi AP + client,
 * Ethernet, 4G modem) and the uplink priority + share-uplink
 * panel. Polls /network every 2 s. The Overview tab owns the uplink
 * WS subscription. Renders the networking surface for a ground-station node.
 * In demo mode there is no REST endpoint, so every write says it is inert.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Page } from "@/components/ui/page";
import { CardPairs } from "../CardPairs";
import { openAgentPage } from "../open-agent-page";
import { LinkUpPlaceholder } from "@/components/shared/link-up/LinkUpPlaceholder";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { isDemoMode } from "@/lib/utils";
import { AgentArmedRefusal, type ArmedOverrideOptions } from "@/lib/agent/agent-client/transport";
import { groundStationApiFromAgent, type ApUpdate } from "@/lib/api/ground-station-api";
import { useGroundStationPoll } from "./use-gs-poll";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { useDemoMode } from "@/hooks/use-demo-mode";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { INITIAL_UPLINK } from "@/stores/ground-station/initial-state";
import { AccessPointCard } from "@/components/hardware/network/AccessPointCard";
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

  const handleSaveAp = async (update: ApUpdate): Promise<boolean> => {
    const client = writeClient();
    if (!client) return false;
    const res = await guarded((opts) => applyAp(client, update, opts));
    if (res?.error) toast(res.error, "error");
    else if (res) toast(tk("accessPointSaved"), "success");
    return res?.ap != null;
  };

  const handleConfirmLeaveWifi = async () => {
    setLeaveWifiConfirmOpen(false);
    const client = writeClient();
    if (!client) return;
    const ok = await guarded((opts) => leaveWifi(client, opts));
    if (ok) toast(tk("disconnectedFromWiFiNetwork"), "info");
  };

  const handlePriorityChange = async (next: string[]) => {
    const client = writeClient();
    if (!client) return;
    const res = await applyPriority(client, next);
    if (res == null) {
      toast(tk("failedToUpdateUplinkPriority"), "error");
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

  if (direct === null) {
    return (
      <Page
        variant="wide"
        title={tk("network")}
        help={tk("manageEveryUplinkPathWiFi")}
      >
        <LinkUpPlaceholder variant="loading" />
      </Page>
    );
  }

  return (
    <Page
      variant="wide"
      title={tk("network")}
      help={tk("manageEveryUplinkPathWiFi")}
      actions={
        <Button variant="secondary" size="sm" onClick={() => setPairOpen(true)}>
          {tk("pairWithDrone")}
        </Button>
      }
    >
      <CardPairs>
        <AccessPointCard ap={ap} lastError={lastError} onSave={handleSaveAp} />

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

        <CellularSection modem={modem} onOpenSettings={() => openAgentPage("cellular")} />

        <UplinkPriorityPanel
          uplink={uplink}
          shareEnabled={Boolean(network?.share_uplink)}
          onPriorityChange={handlePriorityChange}
          onShareToggle={handleShareToggle}
        />

        <AdapterStabilityCard />

        <WifiPowersaveCard />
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
    </Page>
  );
}
