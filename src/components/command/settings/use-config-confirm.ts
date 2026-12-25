"use client";

/**
 * @module command/settings/use-config-confirm
 * @description What the operator is asked before a config key takes a value
 * that can cut a link, open the node up or change how it flies. Kept per key,
 * so a setting asks the same question on every page that offers it.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { SWARM_CONFIG_KEYS } from "@/lib/swarm/config-keys";
import type { WriteConfirm } from "./SettingsForm";

type Prompt = [scope: string, stem: string];

/** Asked for any new value. */
const ON_CHANGE: Record<string, Prompt> = {
  "video.wfb.fleet_id": ["radio", "fleetIdConfirm"],
  "video.wfb.wfb_link_preset": ["radio", "linkConfirm"],
  "video.wfb.band": ["radio", "restartConfirm"],
  "video.wfb.width_mhz": ["radio", "restartConfirm"],
  [SWARM_CONFIG_KEYS.separationRadiusM]: ["swarm", "separationConfirm"],
  [SWARM_CONFIG_KEYS.separationHardM]: ["swarm", "separationConfirm"],
  "ground_station.display.type": ["display", "rendererConfirm"],
  "agent.profile": ["all", "profileConfirm"],
  "ground_station.role": ["all", "profileConfirm"],
  "security.api.api_key": ["all", "apiKeyConfirm"],
};

/** Asked only when a switch is turned on. */
const ON_ENABLE: Record<string, Prompt> = {
  [SWARM_CONFIG_KEYS.enabled]: ["swarm", "enableConfirm"],
  "network.mac_pin.apply_live_allowed": ["macPin", "applyLiveConfirm"],
};

/** Asked only when a switch is turned off. */
const ON_DISABLE: Record<string, Prompt> = {
  "host.share_on_lan": ["security", "shareOffConfirm"],
  "mavlink.ws_proxy_enforce_auth": ["security", "wsEnforceConfirm"],
  "security.setup_token_required": ["security", "setupTokenConfirm"],
};

/** The question before `key` takes `next`. A swarm mode asks unless it is the
 * one that stops the swarm moving. */
function promptFor(key: string, next: string): Prompt | undefined {
  if (key === SWARM_CONFIG_KEYS.mode) return next === "hold" ? undefined : ["swarm", "modeConfirm"];
  return ON_CHANGE[key] ?? (next === "true" ? ON_ENABLE : ON_DISABLE)[key];
}

export function useConfigConfirm(): (key: string, next: string) => WriteConfirm | null {
  const t = useTranslations("nodeSettings");
  const tTunnel = useTranslations("remoteAccess.cloudflare");
  return (key, next) => {
    if (key === "remote_access.cloudflare.enabled" && next === "false") {
      return {
        title: tTunnel("offConfirmTitle"),
        message: tTunnel("offConfirmMessage"),
        confirmLabel: tTunnel("offConfirmAction"),
      };
    }
    const prompt = promptFor(key, next);
    if (!prompt) return null;
    const path = prompt.join(".");
    return { title: t(`${path}Title`), message: t(`${path}Message`), confirmLabel: t(`${path}Action`) };
  };
}
