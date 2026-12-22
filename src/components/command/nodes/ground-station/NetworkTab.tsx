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
import { LinkUpPlaceholder } from "@/components/shared/link-up/LinkUpPlaceholder";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { isDemoMode } from "@/lib/utils";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import { useGroundStationPoll } from "./use-gs-poll";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { useDemoMode } from "@/hooks/use-demo-mode";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { INITIAL_UPLINK } from "@/stores/ground-station/initial-state";
import { WifiSection } from "@/components/hardware/network/WifiSection";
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
  const applyModem = useGroundStationStore((s) => s.applyModem);
  const loadPriority = useGroundStationStore((s) => s.loadPriority);
  const applyPriority = useGroundStationStore((s) => s.applyPriority);
  const toggleShareUplink = useGroundStationStore((s) => s.toggleShareUplink);

  const { toast } = useToast();
  const t = useTranslations("hardware");

  // The client for a write. Demo mode has a truthy agent URL but no REST
  // endpoint, so a write there says it is inert instead of doing nothing.
  const writeClient = () => {
    const client = groundStationApiFromAgent(agentUrl, apiKey);
    if (!client && isDemoMode()) toast(t("demoReadOnly"), "info");
    return client;
  };

  // AP form state
  const [ssid, setSsid] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [channel, setChannel] = useState<number>(6);
  // Null while the agent cannot say whether the AP is enabled.
  const [enabled, setEnabled] = useState<boolean | null>(true);
  const [revealPass, setRevealPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Modals / dialogs
  const [pairOpen, setPairOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [modemOpen, setModemOpen] = useState(false);
  const [ethernetOpen, setEthernetOpen] = useState(false);
  const [leaveWifiConfirmOpen, setLeaveWifiConfirmOpen] = useState(false);
  const [shareUplinkConfirmOpen, setShareUplinkConfirmOpen] = useState(false);

  // Modem form state
  const [apnDraft, setApnDraft] = useState("");
  const [capGbDraft, setCapGbDraft] = useState(5);
  const [modemEnabledDraft, setModemEnabledDraft] = useState(true);
  const [savingModem, setSavingModem] = useState(false);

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

  // Sync AP form from store on first load.
  useEffect(() => {
    if (!ap || dirty) return;
    setSsid(ap.ssid);
    setPassphrase(ap.passphrase);
    setChannel(ap.channel);
    setEnabled(ap.enabled);
  }, [ap, dirty]);

  // Sync modem modal defaults when opened.
  useEffect(() => {
    if (!modemOpen || !modem) return;
    setApnDraft(modem.apn ?? "");
    const capMb = modem.cap_mb ?? 0;
    setCapGbDraft(capMb > 0 ? Math.max(1, Math.round(capMb / 1024)) : 5);
    setModemEnabledDraft(modem.enabled);
  }, [modemOpen, modem]);

  const handleSave = async () => {
    const client = writeClient();
    if (!client || !ap) return;
    setSaving(true);
    const update: { enabled?: boolean; ssid?: string; passphrase?: string; channel?: number } = {};
    if (enabled !== null && enabled !== ap.enabled) update.enabled = enabled;
    if (ssid !== ap.ssid) update.ssid = ssid;
    if (passphrase !== ap.passphrase) update.passphrase = passphrase;
    if (channel !== ap.channel) update.channel = channel;
    const res = await applyAp(client, update);
    setSaving(false);
    // A failed write keeps the edits so the operator can retry or revert.
    if (res) setDirty(false);
  };

  const handleConfirmLeaveWifi = async () => {
    setLeaveWifiConfirmOpen(false);
    const client = writeClient();
    if (!client) return;
    const ok = await leaveWifi(client);
    if (ok) toast(tk("disconnectedFromWiFiNetwork"), "info");
  };

  const handleApplyModem = async () => {
    const client = writeClient();
    if (!client) return;
    setSavingModem(true);
    const res = await applyModem(client, {
      apn: apnDraft.trim() || undefined,
      cap_gb: capGbDraft,
      enabled: modemEnabledDraft,
    });
    setSavingModem(false);
    if (res) {
      toast(tk("modemConfigurationSaved"), "success");
      setModemOpen(false);
    } else {
      toast(tk("failedToSaveModemConfiguration"), "error");
    }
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
    const res = await toggleShareUplink(client, next);
    if (res == null) toast(tk("failedToUpdateShareSetting"), "error");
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

  const hasAgent = direct !== null;
  const clients = network?.ap.connected_clients?.length ?? null;
  const wifiClient = network?.wifi_client;
  const ethernet = network?.ethernet;
  const shareEnabled = Boolean(network?.share_uplink);

  if (!hasAgent) {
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
        <WifiSection
          ap={ap}
          wifiClient={wifiClient}
          clients={clients}
          lastError={lastError}
          form={{ ssid, passphrase, channel, enabled, revealPass, saving, dirty }}
          setSsid={(v) => { setSsid(v); setDirty(true); }}
          setPassphrase={(v) => { setPassphrase(v); setDirty(true); }}
          setChannel={(v) => { setChannel(v); setDirty(true); }}
          setEnabled={(v) => { setEnabled(v); setDirty(true); }}
          setRevealPass={setRevealPass}
          onSave={handleSave}
          onScan={() => setScanOpen(true)}
          onLeave={() => setLeaveWifiConfirmOpen(true)}
        />

        <EthernetSection
          ethernet={ethernet}
          ethernetConfig={ethernetConfig}
          onConfigure={() => setEthernetOpen(true)}
        />

        <CellularSection
          modem={modem}
          onConfigure={() => setModemOpen(true)}
        />

        <UplinkPriorityPanel
          uplink={uplink}
          shareEnabled={shareEnabled}
          onPriorityChange={handlePriorityChange}
          onShareToggle={handleShareToggle}
        />

        <AdapterStabilityCard />

        <WifiPowersaveCard />
      </CardPairs>

      <NetworkPageModals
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
        modemOpen={modemOpen}
        modemEnabled={modem?.enabled ?? null}
        setModemOpen={setModemOpen}
        apnDraft={apnDraft}
        capGbDraft={capGbDraft}
        modemEnabledDraft={modemEnabledDraft}
        savingModem={savingModem}
        setApnDraft={setApnDraft}
        setCapGbDraft={setCapGbDraft}
        setModemEnabledDraft={setModemEnabledDraft}
        onApplyModem={handleApplyModem}
      />
    </Page>
  );
}
