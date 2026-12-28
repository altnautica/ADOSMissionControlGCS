/**
 * @module command/settings/settings-nav
 * @description The node configuration page registry: every settings page, its
 * label, icon, availability gate and body. Each item carries the gate its page
 * already enforces internally (profile fit, the node advertising a feature
 * block), so the sidebar never offers an empty page, and renders the exact same
 * section component one level down.
 *
 * These pages have no sidebar of their own. They are hoisted into the Agent
 * page's single sidebar beside the live surface for the same subsystem —
 * ordering and section headers live in
 * `dashboard/node-detail/agent/agent-nav-sections`, which is also what supplies
 * the `SettingsPageContext` below from one `useNodeConfig()` call.
 * @license GPL-3.0-only
 */
// Exempt from 300 LOC soft rule: sub-page registry data file.

import type { ReactNode } from "react";
import {
  BatteryMedium,
  Fingerprint,
  Gauge,
  Globe,
  HeartPulse,
  Info,
  Layers,
  Monitor,
  Network,
  Radar,
  RadioTower,
  Route,
  ShieldCheck,
  Signal,
  SlidersHorizontal,
  Video,
  Waypoints,
  Wifi,
} from "lucide-react";

import type { NodeProfile } from "@/lib/nodes/node-profile";
import type { RelayReach } from "@/lib/nodes/relay-reach";
import type { SetConfigValue } from "./use-node-config";
import type { HostKind } from "./use-node-host";
import { RegulatoryRegionPanel } from "@/components/command/system/RegulatoryRegionPanel";
import { AboutSection } from "./AboutSection";
import { RemoteAccessPage } from "./remote-access/RemoteAccessPage";
import { VideoSection } from "./VideoSection";
import { RadioSection } from "./RadioSection";
import { VisionPerceptionSection } from "./VisionPerceptionSection";
import { SwarmSection } from "./SwarmSection";
import { DisplaySection } from "./DisplaySection";
import { WifiClientSection } from "./WifiClientSection";
import { CellularSection } from "./CellularSection";
import { MacPinSection } from "./MacPinSection";
import { DiscoverySection } from "./DiscoverySection";
import { SelfHealSection } from "./SelfHealSection";
import { MavlinkRoutingSection } from "./MavlinkRoutingSection";
import { SecuritySection } from "./SecuritySection";
import { BatterySection } from "./BatterySection";
import { FleetPolicySection } from "./FleetPolicySection";
import { AllSettingsSection } from "./AllSettingsSection";
import { ALL_SETTINGS_PAGE } from "./setting-places";

/** The setting a search result named. A new object for each request, so the
 * same setting can be asked for twice. */
export interface SettingFocus {
  key: string;
}

/** Everything a settings page (or its availability gate) needs.
 *
 * `nodeDeviceId` / `relayReach` identify the node the page is rendered for. A
 * page that resolves its own transport (the operating-region panel, the
 * security page's PIN posture read, the Wi-Fi / cellular / uplink / discovery
 * / signing reads and writes through `useNodeDirectAgent`) MUST resolve it
 * from these and never from `agent-connection-store` directly, which tracks
 * the focused node and lags this render — that is how a write lands on the
 * previously connected drone. */
export interface SettingsPageContext {
  droneId: string;
  /** The node's agent device id (direct reach), or the relayed drone's own
   * peer id. Null when the GCS has no identity for it. */
  nodeDeviceId: string | null;
  /** The relaying ground station's reach for a WFB-relayed drone, else null.
   * Identity-stable, so a page may depend on it in an effect. */
  relayReach: RelayReach | null;
  profile: NodeProfile;
  /** What kind of machine the node runs on. `"personal"` means somebody's own
   * laptop or desktop: it has no access point, HDMI kiosk, status panel or
   * uplink router, so those pages are not offered. Null on a node that has not
   * said, which the gates treat like a dedicated box. */
  hostKind: HostKind | null;
  config: Record<string, unknown> | null;
  readOnly: boolean;
  setValue: SetConfigValue;
  /** Demo mode is on (reactive; demo shows every capability-gated page). */
  demoMode: boolean;
  /** The setting a search result named, for the page that has to unfold it. */
  focus?: SettingFocus | null;
}

export interface SettingsNavItem {
  /** Stable page id. */
  id: string;
  /** Full i18n path for the sidebar label. */
  labelKey: string;
  icon: ReactNode;
  /** Full i18n path for the explanation behind the page title's info icon. */
  helpKey?: string;
  /** The page lives on this top-level tab of the node: the row opens the tab
   * instead of a body of its own, so one setting never has two pages. */
  opensTab?: string;
  /** Whether the page's body reads the node configuration. The Agent page shows
   * the config loading / read-only / read-failure banners only while such a page
   * is open: Wi-Fi scans the radio and Operating region writes the regulatory
   * domain, each over its own endpoint, so a "could not read the node
   * configuration" banner over either would be a false alarm. */
  readsConfig: boolean;
  /** Availability gate. Absent = always shown. Mirrors the page's own
   * internal render-nothing gate so the sidebar never offers an empty page. */
  when?: (ctx: SettingsPageContext) => boolean;
  /**
   * The live sub-page this configuration page is the Setup half of. A merged
   * page gets no sidebar row of its own: it renders as the second segment of
   * the named live page.
   *
   * Two subsystems used to be four adjacent rows whose labels the registry
   * itself admitted "would otherwise read as the same thing" (Link / Radio,
   * Perception / Perception setup). The suffix was carrying the whole
   * information architecture.
   */
  mergeInto?: string;
  render?: (ctx: SettingsPageContext) => ReactNode;
}

const isRadioProfile = (ctx: SettingsPageContext) =>
  ctx.profile === "drone" || ctx.profile === "ground-station";
const isDroneProfile = (ctx: SettingsPageContext) => ctx.profile === "drone";

export const SETTINGS_NAV_ITEMS: SettingsNavItem[] = [
  {
    id: "about",
    labelKey: "nodeSettings.about.title",
    icon: <Info size={14} />,
    readsConfig: true,
    render: (ctx) => <AboutSection hostKind={ctx.hostKind} />,
  },
  {
    id: "network",
    labelKey: "nodeSettings.network.title",
    icon: <Network size={14} />,
    readsConfig: false,
    opensTab: "network",
    // Uplinks, failover and the access point belong to the uplink router, which
    // only a dedicated ground station runs: a personal computer's Wi-Fi and
    // routes are its owner's.
    when: (ctx) => ctx.profile === "ground-station" && ctx.hostKind !== "personal",
  },
  {
    id: "wifi",
    labelKey: "nodeSettings.wifi.title",
    helpKey: "nodeSettings.wifi.blurb",
    icon: <Wifi size={14} />,
    // Scans and joins networks over the agent's own Wi-Fi endpoints; it never
    // reads the persisted config, so the config banners do not apply.
    readsConfig: false,
    render: (ctx) => <WifiClientSection nodeDeviceId={ctx.nodeDeviceId} />,
  },
  {
    id: "cellular",
    labelKey: "nodeSettings.cellular.title",
    helpKey: "nodeSettings.cellular.blurb",
    icon: <Signal size={14} />,
    // The modem view, usage and writes ride the ground station's own modem
    // route; the page never opens the config document.
    readsConfig: false,
    // Only a ground station runs a modem manager. No drone or workstation
    // service reads a cellular setting, so the page is not offered there.
    when: (ctx) => ctx.profile === "ground-station",
    render: (ctx) => <CellularSection nodeDeviceId={ctx.nodeDeviceId} />,
  },
  {
    id: "mac-pin",
    labelKey: "nodeSettings.macPin.title",
    helpKey: "nodeSettings.macPin.blurb",
    icon: <Fingerprint size={14} />,
    readsConfig: true,
    render: (ctx) => <MacPinSection nodeDeviceId={ctx.nodeDeviceId} />,
  },
  {
    id: "discovery",
    labelKey: "nodeSettings.discovery.title",
    helpKey: "nodeSettings.discovery.blurb",
    icon: <Radar size={14} />,
    readsConfig: true,
    render: (ctx) => <DiscoverySection nodeDeviceId={ctx.nodeDeviceId} />,
  },
  {
    id: "mavlink",
    labelKey: "nodeSettings.mavlinkRouting.title",
    helpKey: "nodeSettings.mavlinkRouting.blurb",
    icon: <Route size={14} />,
    readsConfig: true,
    // MAVLink routing (FC transport, router identity, signing, relay rates) is
    // the FC-connected drone's surface — a ground station or workstation has no
    // MAVLink router to configure, so the page never appears there.
    when: isDroneProfile,
    render: (ctx) => <MavlinkRoutingSection nodeDeviceId={ctx.nodeDeviceId} />,
  },
  {
    // `radio-config`, not `radio`: the live air-side Link page owns `radio`,
    // which is a retired top-level surface id a deep link still resolves
    // through. The two now sit next to each other in one sidebar, so the ids
    // can no longer collide.
    id: "radio-config",
    labelKey: "nodeSettings.radio.title",
    helpKey: "nodeSettings.radio.blurb",
    mergeInto: "radio",
    icon: <RadioTower size={14} />,
    readsConfig: true,
    // Fleet addressing, the link switches and the modulation rung — the WFB
    // radio's own page. A workstation carries no radio, so it never appears
    // there; it sits directly under the live Link page it configures.
    when: isRadioProfile,
    render: (ctx) => <RadioSection nodeDeviceId={ctx.nodeDeviceId} profile={ctx.profile} />,
  },
  {
    id: "swarm",
    labelKey: "nodeSettings.swarm.title",
    helpKey: "nodeSettings.swarm.blurb",
    icon: <Waypoints size={14} />,
    readsConfig: true,
    // Swarm coordination is a drone-fleet surface — it does not apply to a
    // ground station or workstation even when their stored config carries the
    // block. Every agent config carries the `swarm` block (schema defaults).
    when: (ctx) => isDroneProfile(ctx),
    render: (ctx) => <SwarmSection droneId={ctx.droneId} />,
  },
  {
    // `battery-config`, not `battery`: the live Battery page owns that id in
    // `agent-nav-items.tsx`. This page is the threshold setup behind it and
    // renders as its Setup segment.
    id: "battery-config",
    labelKey: "nodeSettings.battery.title",
    helpKey: "nodeSettings.battery.blurb",
    mergeInto: "battery",
    icon: <BatteryMedium size={14} />,
    readsConfig: true,
    // The battery engine reads the flight controller's battery reports, so
    // only a drone runs it, the same profile gate the swarm page uses.
    when: (ctx) => isDroneProfile(ctx),
    render: () => <BatterySection />,
  },
  {
    id: "video",
    labelKey: "nodeSettings.video.title",
    helpKey: "nodeSettings.video.blurb",
    mergeInto: "cameras",
    icon: <Video size={14} />,
    readsConfig: true,
    // The camera and encode config of a node that actually encodes. A ground
    // station relays video it never encodes and a workstation runs no
    // pipeline, so neither is offered the page; the radio half that used to
    // live here moved to the Radio page above.
    when: isDroneProfile,
    render: () => <VideoSection />,
  },
  {
    // How the station shares its hotspots between its drones. Only a ground
    // station carries a fleet.
    id: "fleet-policy",
    labelKey: "nodeSettings.fleetPolicy.title",
    helpKey: "nodeSettings.fleetPolicy.blurb",
    icon: <Gauge size={14} />,
    readsConfig: true,
    when: (ctx) => ctx.profile === "ground-station",
    render: () => <FleetPolicySection />,
  },
  // `vision-perception`, not `vision`: the live Perception dashboard (engine
  // tier, session health, usage, detection overlay) owns that id in
  // `agent-nav-items.tsx`. This page is the detector-model *config* behind it —
  // hence the distinct "Perception setup" label, so two adjacent sidebar rows
  // can never read as the same thing.
  {
    id: "vision-perception",
    labelKey: "nodeSettings.perception.title",
    helpKey: "nodeSettings.perception.blurb",
    mergeInto: "vision",
    icon: <Layers size={14} />,
    readsConfig: false,
    when: isDroneProfile,
    render: (ctx) => <VisionPerceptionSection droneId={ctx.droneId} nodeDeviceId={ctx.nodeDeviceId} />,
  },
  {
    id: "remote-access",
    labelKey: "remoteAccess.title",
    icon: <Globe size={14} />,
    readsConfig: true,
    render: (ctx) => <RemoteAccessPage nodeDeviceId={ctx.nodeDeviceId} />,
  },
  {
    id: "region",
    labelKey: "operatingRegion.title",
    icon: <Globe size={14} />,
    // Writes the regulatory domain straight to the agent's own region endpoint
    // with its own read-back; it never touches the persisted config document.
    readsConfig: false,
    // Operating region governs the RF radio; a radio-less workstation has no
    // regulatory domain, so the (otherwise blank) page never appears there.
    when: isRadioProfile,
    render: (ctx) => <RegulatoryRegionPanel nodeDeviceId={ctx.nodeDeviceId} relayReach={ctx.relayReach} />,
  },
  {
    // The ground station's boot-critical local renderer + the HDMI kiosk it
    // feeds. `ground_station.*` had no settings page at all, so the one key
    // that can leave a box with no local UI lived only on a hardware card.
    id: "display",
    labelKey: "nodeSettings.display.title",
    helpKey: "nodeSettings.display.rendererBlurb",
    icon: <Monitor size={14} />,
    readsConfig: true,
    // The local display renderer and the HDMI kiosk are the box's console. A
    // personal computer keeps its own, so the page is not offered there.
    when: (ctx) =>
      ctx.profile === "ground-station" && ctx.hostKind !== "personal",
    render: (ctx) => <DisplaySection nodeDeviceId={ctx.nodeDeviceId} />,
  },
  {
    id: "self-heal",
    labelKey: "nodeSettings.selfHeal.title",
    helpKey: "nodeSettings.selfHeal.blurb",
    icon: <HeartPulse size={14} />,
    readsConfig: true,
    render: (ctx) => <SelfHealSection nodeDeviceId={ctx.nodeDeviceId} />,
  },
  {
    id: "security",
    labelKey: "nodeSettings.security.title",
    helpKey: "nodeSettings.security.blurb",
    icon: <ShieldCheck size={14} />,
    readsConfig: true,
    render: (ctx) => <SecuritySection nodeDeviceId={ctx.nodeDeviceId} hostKind={ctx.hostKind} />,
  },
  {
    id: ALL_SETTINGS_PAGE,
    labelKey: "nodeSettings.all.title",
    helpKey: "nodeSettings.all.blurb",
    icon: <SlidersHorizontal size={14} />,
    readsConfig: true,
    render: (ctx) => <AllSettingsSection focus={ctx.focus ?? null} />,
  },
];
