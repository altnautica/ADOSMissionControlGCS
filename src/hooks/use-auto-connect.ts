/**
 * @module use-auto-connect
 * @description Opens the operator's last direct link once on page load, when
 * the setting asks for it. Best-effort: a link that does not open stays silent.
 * @license GPL-3.0-only
 */

"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/toast";
import type { ConnectionMeta } from "@/lib/connection-meta";
import { dialDirect } from "@/lib/fc/session/direct-link";
import { pairedAgentDeviceIdForUrl } from "@/lib/agent/paired-agent-match";
import { resolveNodeId } from "@/lib/agent/node-id";
import { getRecentConnections, type RecentConnection } from "@/lib/recent-connections";
import { useDroneManager } from "@/stores/drone-manager";
import { useSettingsStore } from "@/stores/settings-store";

/** Where `last` goes, or null when it is not one to open unasked. */
function endpointOf(last: RecentConnection | undefined): ConnectionMeta | null {
  const firmwareType = last?.firmwareType;
  if (last?.type === "websocket" && last.url) {
    // A paired agent's own host: its agent link carries that FC, and dialling
    // it here as well would add a second card for one aircraft.
    if (pairedAgentDeviceIdForUrl(last.url)) return null;
    return { type: "websocket", url: last.url, firmwareType };
  }
  if (last?.type === "serial") {
    const { baudRate, portVendorId, portProductId } = last;
    return { type: "serial", baudRate, portVendorId, portProductId, firmwareType };
  }
  return null;
}

export function useAutoConnect(): void {
  const { toast } = useToast();
  const t = useTranslations("fleet.reconnecting");
  const settingsHydrated = useSettingsStore((s) => s._hasHydrated);
  const attempted = useRef(false);

  // Once, after the persisted settings (the opt-in toggle) are known. Marked
  // attempted only when it actually runs, so a StrictMode double mount or an
  // early render cannot skip it.
  useEffect(() => {
    if (!settingsHydrated || attempted.current) return;
    attempted.current = true;
    void (async () => {
      if (!useSettingsStore.getState().autoConnectOnLoad) return;
      if (useDroneManager.getState().drones.size > 0) return;
      const endpoint = endpointOf((await getRecentConnections())[0]);
      if (!endpoint) return;
      const opened = await dialDirect(endpoint).catch(() => null);
      if (!opened) return;
      const { protocol, transport, vehicleInfo, meta } = opened;
      const name = vehicleInfo.firmwareVersionString;
      useDroneManager.getState().addDrone(resolveNodeId(), name, protocol, transport, vehicleInfo, meta);
      toast(t("autoConnected", { name }), "success");
    })();
  }, [settingsHydrated, toast, t]);
}
