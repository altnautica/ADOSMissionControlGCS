/**
 * Uplink slice for the ground-station store. Owns the WiFi-client / Ethernet
 * / 4G modem uplink matrix, priority order, data-cap throttle ladder, share-
 * uplink toggle, ethernet static-IP config, and the uplink WebSocket bridge
 * that streams active / health / failover / data-cap events.
 *
 * @license GPL-3.0-only
 */

import type { GroundStationSliceCreator } from "./state";
import { errorMessage } from "./error-handler";
import { INITIAL_UPLINK, INITIAL_WIFI_SCAN } from "./initial-state";
import { claimUplink, ownsUplink } from "./uplink-origin";
import { dataCapFromModem, subscribeUplinkWs } from "./uplink-ws";
import type {
  EthernetApplyOutcome,
  UplinkSlice as UplinkSliceShape,
  WifiJoinOutcome,
  WifiScanCache,
} from "./types";
import type {
  EthernetConfig,
  EthernetConfigUpdate,
  GroundStationApi,
  ModemView,
  WifiScanResult,
} from "@/lib/api/ground-station-api";
import {
  AgentArmedRefusal,
  AgentHttpError,
  agentRefusal,
  type ArmedOverrideOptions,
} from "@/lib/agent/agent-client/transport";

export interface UplinkSlice {
  wifiScan: WifiScanCache;
  modem: ModemView | null;
  uplink: UplinkSliceShape;
  ethernetConfig: EthernetConfig | null;
  /** Agent origin the network slices belong to (see `uplink-origin`). */
  uplinkFor: string | null;

  scanWifiNetworks: (
    api: GroundStationApi,
    timeoutS?: number,
  ) => Promise<WifiScanResult[]>;
  /** Join a network. `needsForce` is the node saying its access point holds the
   * Wi-Fi radio: only then may the caller ask and repeat with `takeRadio`. It
   * and every other write here rejects only with `AgentArmedRefusal` (the
   * vehicle is armed and `opts.force` is unset). */
  joinWifi: (
    api: GroundStationApi,
    ssid: string,
    passphrase?: string,
    takeRadio?: boolean,
    opts?: ArmedOverrideOptions,
  ) => Promise<WifiJoinOutcome>;
  leaveWifi: (api: GroundStationApi, opts?: ArmedOverrideOptions) => Promise<boolean>;
  loadModem: (api: GroundStationApi) => Promise<void>;
  loadPriority: (api: GroundStationApi) => Promise<void>;
  applyPriority: (
    api: GroundStationApi,
    priority: string[],
  ) => Promise<string[] | null>;
  toggleShareUplink: (
    api: GroundStationApi,
    enabled: boolean,
    opts?: ArmedOverrideOptions,
  ) => Promise<boolean | null>;
  subscribeUplinkWs: (api: GroundStationApi) => () => void;
  loadEthernetConfig: (
    api: GroundStationApi,
  ) => Promise<EthernetConfig | null>;
  applyEthernetConfig: (
    api: GroundStationApi,
    update: EthernetConfigUpdate,
    opts?: ArmedOverrideOptions,
  ) => Promise<EthernetApplyOutcome>;
}

export const createUplinkSlice: GroundStationSliceCreator<UplinkSlice> = (
  set,
  get,
) => {
  const claim = (api: GroundStationApi) => claimUplink(api, set, get);
  const owns = (api: GroundStationApi) => ownsUplink(api, get);

  return {
    wifiScan: INITIAL_WIFI_SCAN,
    modem: null,
    uplink: INITIAL_UPLINK,
    ethernetConfig: null,
    uplinkFor: null,

    scanWifiNetworks: async (api, timeoutS) => {
      claim(api);
      set({
        wifiScan: { ...get().wifiScan, scanning: true, error: null },
      });
      try {
        const res = await api.scanWifiClient(timeoutS ?? 10);
        const results = [...res.networks].sort((a, b) => b.signal - a.signal);
        if (!owns(api)) return results;
        set({
          wifiScan: {
            results,
            scanning: false,
            scannedAt: Date.now(),
            error: null,
          },
        });
        return results;
      } catch (err) {
        const { message } = errorMessage(err);
        if (!owns(api)) return [];
        set({
          wifiScan: { ...get().wifiScan, scanning: false, error: message },
        });
        return [];
      }
    },

    joinWifi: async (api, ssid, passphrase, takeRadio, opts) => {
      try {
        const res = await api.joinWifiClient(ssid, passphrase, takeRadio, opts);
        if (res.joined) {
          try {
            const net = await api.getNetwork();
            if (!owns(api)) return { joined: true, needsForce: false, error: null };
            const modemFromNet = net.modem_4g ?? null;
            set({
              network: net,
              ap: net.ap,
              modem: modemFromNet,
            });
          } catch {
            // non-fatal
          }
        }
        return { joined: res.joined, needsForce: Boolean(res.needs_force), error: res.error ?? null };
      } catch (err) {
        if (err instanceof AgentArmedRefusal) throw err;
        const needsForce = err instanceof AgentHttpError && agentRefusal(err.body)?.needsForce === true;
        return { joined: false, needsForce, error: errorMessage(err).message };
      }
    },

    leaveWifi: async (api, opts) => {
      try {
        await api.leaveWifiClient(opts);
        try {
          const net = await api.getNetwork();
          if (owns(api)) set({ network: net, ap: net.ap });
        } catch {
          // non-fatal
        }
        return true;
      } catch (err) {
        if (err instanceof AgentArmedRefusal) throw err;
        const { message } = errorMessage(err);
        set({ lastError: message });
        return false;
      }
    },

    loadModem: async (api) => {
      claim(api);
      try {
        const m = await api.getModem();
        if (!owns(api)) return;
        const currentUplink = get().uplink;
        set({
          modem: m,
          uplink: {
            ...currentUplink,
            data_cap: dataCapFromModem(m) ?? currentUplink.data_cap,
          },
        });
      } catch (err) {
        const { message } = errorMessage(err);
        if (owns(api)) set({ lastError: message });
      }
    },

    loadPriority: async (api) => {
      claim(api);
      try {
        const res = await api.getPriority();
        if (!owns(api)) return;
        const currentUplink = get().uplink;
        set({
          uplink: { ...currentUplink, priority: res.priority },
        });
      } catch (err) {
        const { message } = errorMessage(err);
        if (owns(api)) set({ lastError: message });
      }
    },

    applyPriority: async (api, priority) => {
      claim(api);
      const prevUplink = get().uplink;
      set({ uplink: { ...prevUplink, priority } });
      try {
        const res = await api.setPriority(priority);
        if (!owns(api)) return res.priority;
        set({
          uplink: { ...get().uplink, priority: res.priority },
        });
        return res.priority;
      } catch (err) {
        const { message } = errorMessage(err);
        if (owns(api)) {
          set({ uplink: { ...get().uplink, priority: prevUplink.priority, error: message } });
        }
        return null;
      }
    },

    toggleShareUplink: async (api, enabled, opts) => {
      claim(api);
      try {
        const res = await api.setShareUplink(enabled, opts);
        if (!owns(api)) return res.enabled;
        const prev = get().network;
        if (prev) {
          set({ network: { ...prev, share_uplink: res.enabled } });
        }
        // Surface whether the firewall/NAT rule actually applied. The agent
        // always reports `applied` (`gs_network_write/share_uplink.rs`).
        const applied = res.applied === true;
        set({
          uplink: {
            ...get().uplink,
            shareUplinkApplied: applied,
            shareUplinkAppliedReason: applied ? null : res.apply_error ?? null,
          },
        });
        return res.enabled;
      } catch (err) {
        if (err instanceof AgentArmedRefusal) throw err;
        const { message } = errorMessage(err);
        set({ lastError: message });
        return null;
      }
    },

    subscribeUplinkWs: (api) => subscribeUplinkWs(api, set, get),

    loadEthernetConfig: async (api) => {
      claim(api);
      try {
        const cfg = await api.getEthernetConfig();
        if (!owns(api)) return null;
        set({ ethernetConfig: cfg });
        return cfg;
      } catch (err) {
        const { message, status } = errorMessage(err);
        if (status === 404) {
          return null;
        }
        set({ lastError: message });
        return null;
      }
    },

    applyEthernetConfig: async (api, update, opts) => {
      try {
        const cfg = await api.setEthernetConfig(update, opts);
        const prev = get().ethernetConfig;
        const merged = prev ? { ...prev, ...cfg } : cfg;
        if (owns(api)) set({ ethernetConfig: merged });
        return { config: merged, error: null };
      } catch (err) {
        if (err instanceof AgentArmedRefusal) throw err;
        return { config: null, error: errorMessage(err).message };
      }
    },
  };
};

