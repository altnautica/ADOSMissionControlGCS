"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useTranslations } from "next-intl";

import { CardPairs } from "@/components/command/nodes/CardPairs";
import { ConfigPage } from "@/components/config/ConfigPage";
import { Card } from "@/components/ui/card";
import { SettingRow, SettingSwitch } from "@/components/ui/setting-row";
import { useSettingsStore } from "@/stores/settings-store";
import { RegistryPluginGrid } from "@/components/dashboard/drone-plugins/RegistryPluginGrid";
import { useLocalPluginInstallsStore } from "@/stores/local-plugin-installs-store";
import { useLanNodePluginLists } from "@/hooks/use-node-plugin-list";
import { useFleetNodes } from "@/hooks/use-fleet-nodes";
import { useDemoModule } from "@/lib/demo/load";
import { useDemoMode } from "@/hooks/use-demo-mode";
import { InstalledItem, type InstalledRow } from "./installed-item";

/** All installs on one node (or the GCS-only bucket), for the fleet-wide
 * "what is installed where" table below. */
interface NodeInstallGroup {
  deviceId: string | null;
  nodeName: string;
  rows: InstalledRow[];
}

/**
 * Settings -> Extensions: a READ-ONLY fleet-wide overview. Extensions
 * install per node, from that node's own Agent -> Extensions tab
 * (`command/PluginsTab.tsx`) — this page answers "what is installed where"
 * across the fleet and hosts the registry browser + the
 * permission-management detail page (`/config/plugins/[id]`), but it never
 * kicks off an install itself. A registry card's primary action instead
 * opens a node picker that routes the operator to the right node
 * (`RegistryNodePicker.tsx`, `surface="settings"`).
 */
export default function PluginsIndexPage() {
  const t = useTranslations("plugins");
  const developerMode = useSettingsStore((s) => s.pluginDeveloperMode);
  const setDeveloperMode = useSettingsStore((s) => s.setPluginDeveloperMode);
  const localInstalls = useLocalPluginInstallsStore((s) => s.installs);
  const { lists: nodeLists, reading } = useLanNodePluginLists();
  const fleetNodes = useFleetNodes();
  // Demo fixtures: null outside demo mode and until they have loaded.
  const demo = useDemoMode();
  const demoDrones = useDemoModule("drones", demo)?.DEMO_DRONES;
  const demoPlugins = useDemoModule("plugins", demo);

  // Node display name for a device id, so the table reads "Hangar Quad A7S",
  // not a bare wire id.
  const nodeNameByDeviceId = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of demoDrones ?? []) m.set(d.id, d.name);
    for (const n of fleetNodes) m.set(n.deviceId, n.name ?? n.deviceId);
    return m;
  }, [demoDrones, fleetNodes]);

  // Merge node-reported and local installs into one list. A directly
  // reached node's own install list covers whatever is on it, however it got
  // there; a GCS-only local install renders with a neutral pill.
  const installs = useMemo<InstalledRow[]>(() => {
    const byKey = new Map<string, InstalledRow>();
    const keyOf = (deviceId: string | null, pluginId: string) =>
      `${deviceId ?? "fleet"}::${pluginId}`;
    for (const i of localInstalls) {
      const key = keyOf(i.deviceId, i.pluginId);
      byKey.set(key, {
        key,
        pluginId: i.pluginId,
        name: i.name,
        version: i.version,
        status: "installed",
        deviceId: i.deviceId,
      });
    }
    for (const [deviceId, rows] of Object.entries(nodeLists)) {
      for (const r of rows) {
        const key = keyOf(deviceId, r.plugin_id);
        byKey.set(key, {
          key,
          pluginId: r.plugin_id,
          name: r.plugin_id,
          version: r.version,
          status: r.status,
          deviceId,
        });
      }
    }
    // Demo nodes are not LAN-paired, so their install lists come from the
    // same fixtures the per-node Extensions tab shows.
    if (demoDrones && demoPlugins) {
      for (const d of demoDrones) {
        for (const p of demoPlugins.getDemoDronePluginInstalls(d.id)) {
          const key = keyOf(d.id, p.pluginId);
          byKey.set(key, {
            key,
            pluginId: p.pluginId,
            name: p.name,
            version: p.version,
            status: p.status,
            deviceId: d.id,
          });
        }
      }
    }
    return Array.from(byKey.values());
  }, [localInstalls, nodeLists, demoDrones, demoPlugins]);

  // Group by node so the fleet-wide table answers "what is installed
  // where" rather than a flat, node-agnostic list.
  const groups = useMemo<NodeInstallGroup[]>(() => {
    const byDevice = new Map<string | null, InstalledRow[]>();
    for (const row of installs) {
      const list = byDevice.get(row.deviceId) ?? [];
      list.push(row);
      byDevice.set(row.deviceId, list);
    }
    return Array.from(byDevice.entries())
      .map(([deviceId, rows]) => ({
        deviceId,
        nodeName: deviceId
          ? (nodeNameByDeviceId.get(deviceId) ?? deviceId)
          : t("scopeGcs"),
        rows: rows.sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .sort((a, b) => a.nodeName.localeCompare(b.nodeName));
  }, [installs, nodeNameByDeviceId, t]);

  // A node that has not answered may hold extensions: it says so, and nothing
  // claims that none are installed.
  const silent = demo ? [] : fleetNodes.filter((n) => !nodeLists[n.deviceId]);

  return (
    <ConfigPage titleKey="plugins" help={t("pageBlurb")}>
      {groups.length === 0 && silent.length === 0 ? (
        <Card state="empty" emptyText={`${t("emptyTitle")} ${t("emptyBlurb")}`} />
      ) : (
        <CardPairs>
          {groups.map((group) => (
            <Card key={group.deviceId ?? "fleet"} title={group.nodeName} bodyClassName="gap-1">
              {group.rows.map((install) => <InstalledItem key={install.key} install={install} />)}
            </Card>
          ))}
          {silent.map((n) => (
            <Card
              key={n.deviceId}
              title={n.name ?? n.deviceId}
              state={reading.includes(n.deviceId) ? "loading" : "empty"}
              emptyText={t("listUnreachable")}
            />
          ))}
        </CardPairs>
      )}

      {/* Discover extensions in the registry; each card routes the operator
          to a node's own Extensions tab to install. This page never installs
          anything itself. */}
      <RegistryPluginGrid target={null} surface="settings" />

      <Card>
        <SettingSwitch
          label={t("developerModeLabel")}
          help={t("developerModeDescription")}
          checked={developerMode}
          onChange={setDeveloperMode}
        />
        <SettingRow label={t("preview.openHint")}>
          <Link
            href="/config/plugins/preview"
            className="focus-ring inline-flex h-7 items-center rounded-md border border-border-default bg-bg-tertiary px-2.5 text-xs font-medium text-text-primary hover:border-border-strong"
          >
            {t("preview.open")}
          </Link>
        </SettingRow>
      </Card>
    </ConfigPage>
  );
}
