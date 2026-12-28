/**
 * @module command/settings/setting-places
 * @description Which page explains a config key, and what it calls it, so a
 * search result opens the page made for it. A key without an entry, or whose
 * page this node does not offer, is found on All settings instead; so are the
 * keys a page draws only in some states.
 * @license GPL-3.0-only
 */

import { SWARM_CONFIG_KEYS } from "@/lib/swarm/config-keys";

/** The page every key of the schema is on. */
export const ALL_SETTINGS_PAGE = "all-settings";

export interface SettingPlace {
  page: string;
  /** Full i18n path of the field's label. */
  label: string;
}

const at = (page: string, scope: string, fields: Record<string, string>): [string, SettingPlace][] =>
  Object.entries(fields).map(([key, label]) => [key, { page, label: `${scope}.${label}` }]);

export const SETTING_PLACES: ReadonlyMap<string, SettingPlace> = new Map([
  ...at("about", "nodeSettings", {
    "agent.name": "about.nameLabel",
    "agent.device_id": "about.deviceIdLabel",
    "logging.level": "advanced.logLevelLabel",
  }),
  ...at("battery-config", "nodeSettings.battery", {
    "battery.enabled": "enabledLabel",
    "battery.low_cell_mv": "lowCellMvLabel",
    "battery.critical_cell_mv": "criticalCellMvLabel",
    "battery.cell_divergence_mv": "cellDivergenceMvLabel",
    "battery.voltage_drop_mv_per_s": "voltageDropMvPerSLabel",
    "battery.temp_spike_dc_per_s": "tempSpikeDcPerSLabel",
    "battery.predictive_window_s": "predictiveWindowSLabel",
    "battery.reserve_percent": "reservePercentLabel",
  }),
  ...at("mac-pin", "nodeSettings.macPin", {
    "network.mac_pin.enabled": "enabledLabel",
    "network.mac_pin.apply_live_allowed": "applyLiveLabel",
  }),
  ...at("discovery", "nodeSettings.discovery", { "discovery.mdns_enabled": "mdnsLabel" }),
  ...at("mavlink", "nodeSettings.mavlinkRouting", {
    "mavlink.source": "sourceLabel",
    "mavlink.serial_port": "portLabel",
    "mavlink.baud_rate": "baudLabel",
    "mavlink.system_id": "systemIdLabel",
    "mavlink.component_id": "componentIdLabel",
  }),
  ...at("radio-config", "nodeSettings.radio", {
    "video.wfb.fleet_id": "fleetIdLabel",
    "video.wfb.fleet_slot": "fleetSlotLabel",
    "video.wfb.channel": "channelLabel",
    "video.wfb.tx_power_dbm": "txPowerLabel",
    "video.wfb.wfb_link_preset": "presetLabel",
    "video.wfb.band": "bandLabel",
    "video.wfb.auto_hop_enabled": "autoHopLabel",
    "video.wfb.adaptive_bitrate_enabled": "adaptiveLabel",
  }),
  ...at("swarm", "nodeSettings.swarm", {
    [SWARM_CONFIG_KEYS.enabled]: "enabledLabel",
    [SWARM_CONFIG_KEYS.mode]: "modeLabel",
    [SWARM_CONFIG_KEYS.formation]: "formationLabel",
    [SWARM_CONFIG_KEYS.spacing]: "spacingLabel",
    [SWARM_CONFIG_KEYS.separationRadiusM]: "sepRadiusLabel",
    [SWARM_CONFIG_KEYS.separationHardM]: "sepHardLabel",
    [SWARM_CONFIG_KEYS.returnBaseM]: "returnBaseLabel",
    [SWARM_CONFIG_KEYS.returnStepM]: "returnStepLabel",
    [SWARM_CONFIG_KEYS.returnMaxM]: "returnMaxLabel",
    [SWARM_CONFIG_KEYS.flockCohesion]: "cohesionLabel",
    [SWARM_CONFIG_KEYS.flockAlignment]: "alignmentLabel",
    [SWARM_CONFIG_KEYS.flockSeparationGain]: "separationGainLabel",
    [SWARM_CONFIG_KEYS.flockRadiusM]: "flockRadiusLabel",
    [SWARM_CONFIG_KEYS.flockNeighbors]: "flockNeighborsLabel",
  }),
  ...at("fleet-policy", "nodeSettings.fleetPolicy", {
    "fleet.policy.grid_tier": "gridTierLabel",
    "fleet.policy.max_focus": "maxFocusLabel",
    "fleet.policy.busy_high_pct": "busyHighLabel",
    "fleet.policy.busy_low_pct": "busyLowLabel",
  }),
  ...at("remote-access", "remoteAccess.cloudflare", {
    "remote_access.provider": "providerLabel",
    "remote_access.cloudflare.enabled": "enabledLabel",
  }),
  ...at("display", "nodeSettings.display", {
    "ground_station.kiosk.enabled": "kioskEnabledLabel",
    "ground_station.kiosk.resolution": "kioskResolutionLabel",
    "ground_station.kiosk.target_url": "kioskTargetUrl",
  }),
  ...at("self-heal", "nodeSettings.selfHeal", {
    "network.wifi_selfheal.enabled": "wifiSelfHealLabel",
    "video.usb_recovery.enabled": "cameraRecoveryLabel",
    "network.reg_reconciler.enabled": "reconcilerTitle",
  }),
  ...at("security", "nodeSettings.security", {
    "mavlink.ws_proxy_enforce_auth": "wsEnforceLabel",
    "security.setup_token_required": "setupTokenLabel",
    "api.mission_control_url": "missionControlUrlLabel",
  }),
]);
