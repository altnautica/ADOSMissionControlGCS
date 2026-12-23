/**
 * Shared full-state shape for the ground-station store. Sub-slice creators
 * type their `set`/`get` against this shape so cross-slice reads and writes
 * keep their existing semantics.
 *
 * @license GPL-3.0-only
 */

import type {
  ApView,
  ApUpdate,
  DisplayConfig,
  DisplayUpdate,
  EthernetConfig,
  EthernetConfigUpdate,
  GroundStationApi,
  GroundStationLinkHealth,
  GroundStationRole,
  GroundStationStatus,
  WfbConfig,
  MeshGatewayPreferenceUpdate,
  ModemView,
  NetworkStatus,
  OledUpdate,
  PeripheralDetail,
  RoleInfo,
  ScreensUpdate,
  UiConfig,
  WifiScanResult,
} from "@/lib/api/ground-station-api";
import type {
  ApApplyOutcome,
  BluetoothSlice,
  DistributedRxSlice,
  EthernetApplyOutcome,
  GamepadsSlice,
  MeshSlice,
  PairSlice,
  PeripheralsSlice,
  PicSlice,
  RoleSlice,
  UplinkSlice,
  WifiJoinOutcome,
  WifiScanCache,
} from "./types";
import type { ArmedOverrideOptions } from "@/lib/agent/agent-client/transport";

export interface GroundStationState {
  // link slice
  linkHealth: GroundStationLinkHealth;
  wfbConfig: WfbConfig | null;
  status: GroundStationStatus;
  loading: boolean;
  lastError: string | null;
  lastFetchedAt: number | null;
  /** Epoch ms `status` was last refreshed (LAN status read or cloud
   * heartbeat). Separate from `lastFetchedAt`, which is the LAN link-health
   * stamp the radio source picker keys on. */
  statusFetchedAt: number | null;
  /** Epoch ms `linkHealth` was last refreshed, by a LAN status read or a
   * cloud heartbeat's radio block. The link card ages the reading on this. */
  linkHealthAt: number | null;

  // pair / network slice
  network: NetworkStatus | null;
  ap: ApView | null;
  pair: PairSlice;
  ui: UiConfig | null;
  /** Agent origin `ui` belongs to (see pair-store). */
  uiFor: string | null;

  // peripherals slice (PIC, gamepads, bluetooth, display, peripheral manager)
  pic: PicSlice;
  gamepads: GamepadsSlice;
  bluetooth: BluetoothSlice;
  display: DisplayConfig | null;
  peripherals: PeripheralsSlice;

  // uplink slice (wifi client, modem, priority, ethernet)
  wifiScan: WifiScanCache;
  modem: ModemView | null;
  uplink: UplinkSlice;
  ethernetConfig: EthernetConfig | null;
  /** Agent origin the network slices belong to (see `uplink-origin`). */
  uplinkFor: string | null;

  // mesh slice (role, distributed rx, batman-adv mesh, gateways)
  role: RoleSlice;
  distributedRx: DistributedRxSlice;
  mesh: MeshSlice;
  /** Agent origin the role, mesh and distributed-RX slices belong to (see
   * mesh-store). */
  meshFor: string | null;

  // link actions
  loadStatus: (
    status: GroundStationStatus,
    linkHealth?: Partial<GroundStationLinkHealth>,
  ) => void;
  loadWfb: (wfb: WfbConfig) => void;
  setWfbConfig: (partial: Partial<WfbConfig>) => void;
  setLoading: (loading: boolean) => void;
  setError: (message: string | null) => void;
  /** Drop the link-health snapshot after a failed poll (see link-store). */
  invalidateLinkHealth: (message: string | null) => void;
  reset: () => void;

  // pair / network actions
  loadNetwork: (api: GroundStationApi) => Promise<void>;
  applyAp: (
    api: GroundStationApi,
    update: ApUpdate,
    opts?: ArmedOverrideOptions,
  ) => Promise<ApApplyOutcome>;
  loadUi: (api: GroundStationApi) => Promise<UiConfig | null>;
  applyOled: (api: GroundStationApi, update: OledUpdate) => Promise<UiConfig | null>;
  applyButtons: (
    api: GroundStationApi,
    mapping: Record<string, string>,
  ) => Promise<UiConfig | null>;
  applyScreens: (
    api: GroundStationApi,
    update: ScreensUpdate,
  ) => Promise<UiConfig | null>;
  startPair: (
    api: GroundStationApi,
    blobB64: string,
    droneDeviceId: string,
    sharedKeyB64?: string,
  ) => Promise<void>;
  unpair: (api: GroundStationApi, opts?: ArmedOverrideOptions) => Promise<boolean>;
  clearPair: () => void;

  // peripherals actions
  loadPic: (api: GroundStationApi) => Promise<void>;
  claimPic: (
    api: GroundStationApi,
    clientId: string,
    opts?: { confirmToken?: string; force?: boolean },
  ) => Promise<boolean>;
  releasePic: (api: GroundStationApi, clientId: string) => Promise<boolean>;
  pollPicHeartbeat: (api: GroundStationApi, clientId: string) => () => void;
  subscribePicWs: (api: GroundStationApi) => () => void;
  loadGamepads: (api: GroundStationApi) => Promise<void>;
  applyPrimaryGamepad: (
    api: GroundStationApi,
    deviceId: string,
    opts?: ArmedOverrideOptions,
  ) => Promise<boolean>;
  scanBluetooth: (api: GroundStationApi, durationS?: number) => Promise<void>;
  pairBluetooth: (api: GroundStationApi, mac: string) => Promise<boolean>;
  forgetBluetooth: (api: GroundStationApi, mac: string, opts?: ArmedOverrideOptions) => Promise<boolean>;
  loadPairedBluetooth: (api: GroundStationApi) => Promise<void>;
  loadDisplay: (api: GroundStationApi) => Promise<void>;
  applyDisplay: (
    api: GroundStationApi,
    update: DisplayUpdate,
  ) => Promise<DisplayConfig | null>;
  loadPeripherals: (api: GroundStationApi) => Promise<void>;
  loadPeripheralDetail: (
    api: GroundStationApi,
    id: string,
  ) => Promise<PeripheralDetail | null>;

  // uplink actions
  scanWifiNetworks: (
    api: GroundStationApi,
    timeoutS?: number,
  ) => Promise<WifiScanResult[]>;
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

  // mesh actions
  loadRole: (api: GroundStationApi) => Promise<void>;
  applyRole: (
    api: GroundStationApi,
    role: GroundStationRole,
    opts?: ArmedOverrideOptions,
  ) => Promise<RoleInfo | null>;
  loadDistributedRx: (api: GroundStationApi) => Promise<void>;
  loadMesh: (api: GroundStationApi) => Promise<void>;
  pinMeshGateway: (
    api: GroundStationApi,
    update: MeshGatewayPreferenceUpdate,
    opts?: ArmedOverrideOptions,
  ) => Promise<boolean>;
  openPairingWindow: (
    api: GroundStationApi,
    duration_s?: number,
  ) => Promise<boolean>;
  closePairingWindow: (api: GroundStationApi) => Promise<boolean>;
  approvePairing: (
    api: GroundStationApi,
    device_id: string,
  ) => Promise<boolean>;
  revokeRelay: (api: GroundStationApi, device_id: string) => Promise<boolean>;
  loadPairingPending: (api: GroundStationApi) => Promise<void>;
  subscribeMeshWs: (api: GroundStationApi) => () => void;

  resetAll: () => void;
}

/**
 * Slice creator signature shared by every ground-station slice file. Each
 * slice receives the full `set`/`get` so cross-slice reads and writes keep
 * their existing semantics.
 */
export type GroundStationSliceCreator<TSlice extends Partial<GroundStationState>> =
  (
    set: (
      partial:
        | Partial<GroundStationState>
        | ((state: GroundStationState) => Partial<GroundStationState>),
    ) => void,
    get: () => GroundStationState,
  ) => TSlice;
