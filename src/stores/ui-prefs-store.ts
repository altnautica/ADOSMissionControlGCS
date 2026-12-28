/**
 * Per-user UI preferences that are not part of the settings store: the last
 * node-detail tab visited per node (first open falls back to the per-profile
 * default), and how the dashboard is arranged: its view, the video wall's
 * layout and pinned tiles, and the panels folded away. Node keys are the
 * stable deviceId. Local-first, per browser.
 *
 * @module ui-prefs-store
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { guardedLocalStorage } from "@/lib/storage/persistence-gate";

export const DASHBOARD_VIEWS = ["grid", "overview", "nodes", "swarm"] as const;
export type DashboardView = (typeof DASHBOARD_VIEWS)[number];

/** Arrangements of the video wall; "auto" picks one by how many tiles there are. */
export const WALL_LAYOUTS = ["auto", "1+7", "3x3", "4x4", "6x4"] as const;
export type WallLayout = (typeof WALL_LAYOUTS)[number];

/** Dashboard panels that fold away. */
export type DashboardPanel = "fleetSidebar" | "meshMap" | "swarmMap";
const DASHBOARD_PANELS: Record<DashboardPanel, true> = { fleetSidebar: true, meshMap: true, swarmMap: true };

interface UiPrefsState {
  dashboardView: DashboardView;
  setDashboardView: (view: DashboardView) => void;
  wallLayout: WallLayout;
  setWallLayout: (layout: WallLayout) => void;
  /** Nodes that lead the video wall, in the order they were pinned, by deviceId. */
  pinnedNodeIds: readonly string[];
  togglePinnedNode: (deviceId: string) => void;
  /** Panels the operator folded away; one that is absent is open. */
  collapsedPanels: Partial<Record<DashboardPanel, true>>;
  togglePanel: (panel: DashboardPanel) => void;
  /** Last node-detail tab id, keyed by node deviceId. */
  lastTabByNode: Record<string, string>;
  setLastTab: (deviceId: string, tabId: string) => void;
  getLastTab: (deviceId: string) => string | undefined;
  /** Last Agent-page sub-page id, keyed by node deviceId, so re-opening the
   * Agent tab returns to where you left off (independent of the top-level tab). */
  lastAgentPanelByNode: Record<string, string>;
  setLastAgentPanel: (deviceId: string, panelId: string) => void;
  getLastAgentPanel: (deviceId: string) => string | undefined;
}

export const useUiPrefsStore = create<UiPrefsState>()(
  persist(
    (set, get) => ({
      dashboardView: "grid",
      setDashboardView: (dashboardView) => set({ dashboardView }),
      wallLayout: "auto",
      setWallLayout: (wallLayout) => set({ wallLayout }),
      pinnedNodeIds: [],
      togglePinnedNode: (deviceId) =>
        set((s) => ({
          pinnedNodeIds: s.pinnedNodeIds.includes(deviceId)
            ? s.pinnedNodeIds.filter((id) => id !== deviceId)
            : [...s.pinnedNodeIds, deviceId],
        })),
      collapsedPanels: {},
      togglePanel: (panel) =>
        set((s) => {
          const { [panel]: collapsed, ...rest } = s.collapsedPanels;
          return { collapsedPanels: collapsed ? rest : { ...rest, [panel]: true } };
        }),
      lastTabByNode: {},
      setLastTab: (deviceId, tabId) =>
        set((s) => ({
          lastTabByNode: { ...s.lastTabByNode, [deviceId]: tabId },
        })),
      getLastTab: (deviceId) => get().lastTabByNode[deviceId],
      lastAgentPanelByNode: {},
      setLastAgentPanel: (deviceId, panelId) =>
        set((s) => ({
          lastAgentPanelByNode: {
            ...s.lastAgentPanelByNode,
            [deviceId]: panelId,
          },
        })),
      getLastAgentPanel: (deviceId) => get().lastAgentPanelByNode[deviceId],
    }),
    {
      name: "altcmd:ui-prefs",
      storage: createJSONStorage(() => guardedLocalStorage),
      version: 3,
      // Every value is checked rather than cast: each is read during the first
      // render, so a hand-edited or half-written record has to degrade to the
      // default instead of throwing. Version 1 carried only the two tab
      // maps, version 2 no wall layout.
      migrate: (persisted) => migrateUiPrefs(persisted) as UiPrefsState,
    },
  ),
);

type PersistedUiPrefs = Pick<
  UiPrefsState,
  "dashboardView" | "wallLayout" | "pinnedNodeIds" | "collapsedPanels" | "lastTabByNode" | "lastAgentPanelByNode"
>;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function stringMap(value: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(record(value)).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

function migrateUiPrefs(persisted: unknown): PersistedUiPrefs {
  const prev = record(persisted);
  const collapsed = record(prev.collapsedPanels);
  return {
    dashboardView: DASHBOARD_VIEWS.find((v) => v === prev.dashboardView) ?? "grid",
    wallLayout: WALL_LAYOUTS.find((l) => l === prev.wallLayout) ?? "auto",
    pinnedNodeIds: Array.isArray(prev.pinnedNodeIds)
      ? prev.pinnedNodeIds.filter((id): id is string => typeof id === "string")
      : [],
    collapsedPanels: Object.fromEntries(
      Object.keys(DASHBOARD_PANELS)
        .filter((panel) => collapsed[panel] === true)
        .map((panel) => [panel, true]),
    ),
    lastTabByNode: stringMap(prev.lastTabByNode),
    lastAgentPanelByNode: stringMap(prev.lastAgentPanelByNode),
  };
}
