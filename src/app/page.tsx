"use client";

import { Suspense, useCallback, useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Tabs, tabButtonId } from "@/components/ui/tabs";
import { selectDroneAsOperator, useDroneManager } from "@/stores/drone-manager";
import { resolveFleetRowId } from "@/lib/nodes/fleet-row";
import { useReconnectStore } from "@/stores/reconnect-store";
import { useUiStore } from "@/stores/ui-store";
import { DASHBOARD_VIEWS, useUiPrefsStore } from "@/stores/ui-prefs-store";
import { useConnectDialogStore } from "@/stores/connect-dialog-store";
import { useFleetNodes } from "@/hooks/use-fleet-nodes";
import { DroneListPanel } from "@/components/dashboard/DroneListPanel";
import { FleetDrawerButton } from "@/components/dashboard/FleetDrawerButton";
import { SwarmStopControl } from "@/components/command/swarm-view/SwarmStopControl";
import { withLocale } from "@/components/layout/LocaleGroup";
import { cn } from "@/lib/utils";

/** Holds a view's place while its code downloads, so nothing beside it moves. */
const LOADING_PANE = <div className="min-w-0 flex-1" />;

// One of these shows at a time, so each loads when it is first opened.
const EmptyFleetState = dynamic(
  withLocale(["agent"], () => import("@/components/dashboard/EmptyFleetState").then((m) => m.EmptyFleetState)),
);
const CommandFleetOverview = dynamic(() =>
  import("@/components/command/CommandFleetOverview").then((m) => m.CommandFleetOverview),
);
const DashboardOverview = dynamic(() =>
  import("@/components/dashboard/DashboardOverview").then((m) => m.DashboardOverview),
);
const NodesView = dynamic(
  withLocale(["agent"], () => import("@/components/command/nodes-view/NodesView").then((m) => m.NodesView)),
);
const SwarmView = dynamic(
  withLocale(["agent"], () => import("@/components/command/swarm-view/SwarmView").then((m) => m.SwarmView)),
);
const NodeDetailPanel = dynamic(
  withLocale(["agent"], () =>
    import("@/components/dashboard/node-detail/NodeDetailPanel").then((m) => m.NodeDetailPanel),
  ),
);

/**
 * Consumes a Settings "Install on a node…" hand-off (`/?preselect=<pluginId>`):
 * opens the selected node's Agent → Extensions page with that plugin revealed
 * in its catalog, then drops the parameter so a reload does not repeat it.
 * Its own component under a Suspense boundary because reading search params
 * opts the subtree out of static rendering.
 */
function PreselectHandoff() {
  const preselect = useSearchParams()?.get("preselect") ?? null;
  const router = useRouter();
  useEffect(() => {
    if (!preselect) return;
    const ui = useUiStore.getState();
    ui.setPendingDetailTab("agent");
    ui.setPendingAgentPanel("plugins");
    ui.setPendingRegistryPluginId(preselect);
    router.replace("/");
  }, [preselect, router]);
  return null;
}

const DASHBOARD_VIEW_PANEL = "dashboard-view-panel";

export default function DashboardPage() {
  const t = useTranslations("dashboard");
  const tFleet = useTranslations("fleet");
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const selectDrone = useDroneManager((s) => s.selectDrone);
  const fleetNodes = useFleetNodes();
  const reconnecting = useReconnectStore((s) => s.entries.size > 0);
  const dashboardView = useUiPrefsStore((s) => s.dashboardView);
  const setDashboardView = useUiPrefsStore((s) => s.setDashboardView);
  const immersiveMode = useUiStore((s) => s.immersiveMode);
  const exitImmersiveMode = useUiStore((s) => s.exitImmersiveMode);

  // A grid tile's expand/open maps the agent deviceId back to its registry-
  // projected fleet row and selects it, opening the NodeDetailPanel — same as
  // a sidebar click.
  function handleOpenAgent(deviceId: string) {
    const rowId = resolveFleetRowId(deviceId);
    if (rowId) selectDrone(rowId);
  }

  // Reuse the sidebar's Add-a-Node dialog (local-first pairing).
  function handleOpenPairing() {
    useConnectDialogStore.getState().openDialog();
  }
  const panelCollapsed = useUiPrefsStore((s) => s.collapsedPanels.fleetSidebar === true);
  const togglePanel = useUiPrefsStore((s) => s.togglePanel);
  // Below md the fleet sidebar is a drawer over the page, closed by default,
  // so a node's detail (or the fleet views) gets the phone's full width. From
  // md up the sidebar is always in the row and this flag is unused.
  const [fleetOpen, setFleetOpen] = useState(false);
  const closeFleet = useCallback(() => setFleetOpen(false), []);
  const openFleet = useCallback(() => setFleetOpen(true), []);

  // The Flight Logs rail moved into the global right-hand RightRail (shell-wide,
  // alongside the MCP activity watch), so the Dashboard no longer owns it.

  // The fleet sidebar stays EXPANDED by default (and when a drone is opened) —
  // the operator collapses it manually via the chevron when they want the room.

  // Exit immersive mode if drone is deselected
  useEffect(() => {
    if (immersiveMode && selectedDroneId === null) {
      exitImmersiveMode();
    }
  }, [selectedDroneId, immersiveMode, exitImmersiveMode]);

  // Membership is the single unified hook (paired identities + live direct FCs),
  // so a directly-connected board and an offline paired node both keep the
  // dashboard non-empty and appear in the sidebar/grid. A direct flight
  // controller whose link just dropped may be in the air: it is being re-dialled,
  // and its row in the sidebar says so, where the first-run page would hide it.
  if (fleetNodes.length === 0 && !reconnecting) {
    return (
      <Suspense>
        <EmptyFleetState />
      </Suspense>
    );
  }

  return (
    <div className="relative flex-1 flex h-full min-h-0 overflow-clip">
      <Suspense fallback={null}>
        <PreselectHandoff />
      </Suspense>
      {!immersiveMode && (
        <>
          {fleetOpen && (
            <button
              type="button"
              aria-label={tFleet("collapsePanel")}
              onClick={closeFleet}
              className="md:hidden absolute inset-0 z-30 bg-black/50"
            />
          )}
          <div
            data-testid="fleet-sidebar"
            className={cn(
              "h-full md:flex",
              fleetOpen
                ? "flex max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:shadow-xl"
                : "hidden",
            )}
          >
            <DroneListPanel
              collapsed={panelCollapsed && !fleetOpen}
              onToggleCollapse={fleetOpen ? closeFleet : () => togglePanel("fleetSidebar")}
              onPicked={closeFleet}
            />
          </div>
        </>
      )}
      {selectedDroneId ? (
        <Suspense fallback={LOADING_PANE}>
          <NodeDetailPanel
            droneId={selectedDroneId}
            onClose={() => selectDroneAsOperator(null)}
            fleetToggle={<FleetDrawerButton open={fleetOpen} onOpen={openFleet} />}
          />
        </Suspense>
      ) : (
        <div className="flex-1 flex flex-col overflow-clip min-w-0">
          {/* View switch: node grid (live video tiles), map + status cards,
              node table, swarm. Below md it leads with the fleet drawer. Stop
              swarm leads the strip, so it is one press away in every view. */}
          <div className="flex items-stretch bg-bg-secondary">
            <div className="md:hidden pl-2 border-b border-border-default self-stretch flex items-center">
              <FleetDrawerButton open={fleetOpen} onOpen={openFleet} />
            </div>
            <div className="flex items-center self-stretch border-b border-border-default pl-3 empty:pl-0">
              <SwarmStopControl surface="dashboard" always={dashboardView === "swarm"} />
            </div>
            <Tabs
              label={t("viewSwitchLabel")}
              activeTab={dashboardView}
              onChange={(id) => {
                const view = DASHBOARD_VIEWS.find((v) => v === id);
                if (view) setDashboardView(view);
              }}
              tabs={[
                { id: "grid", label: t("viewGrid"), panelId: DASHBOARD_VIEW_PANEL },
                { id: "overview", label: t("viewOverview"), panelId: DASHBOARD_VIEW_PANEL },
                { id: "nodes", label: t("viewNodes"), panelId: DASHBOARD_VIEW_PANEL },
                { id: "swarm", label: t("viewSwarm"), panelId: DASHBOARD_VIEW_PANEL },
              ]}
              className="flex-1 min-w-0 justify-end px-3 bg-bg-secondary"
            />
          </div>
          <div
            role="tabpanel"
            id={DASHBOARD_VIEW_PANEL}
            aria-labelledby={tabButtonId(dashboardView)}
            className="flex-1 flex flex-col overflow-clip min-h-0"
          >
          <Suspense fallback={LOADING_PANE}>
          {dashboardView === "grid" && (
            <CommandFleetOverview
              fleetNodes={fleetNodes}
              onOpenAgent={handleOpenAgent}
              onOpenPairing={handleOpenPairing}
            />
          )}
          {dashboardView === "overview" && <DashboardOverview />}
          {dashboardView === "nodes" && (
            <NodesView
              fleetNodes={fleetNodes}
              onOpenAgent={handleOpenAgent}
              onOpenPairing={handleOpenPairing}
            />
          )}
          {dashboardView === "swarm" && (
            <SwarmView
              fleetNodes={fleetNodes}
              onOpenAgent={handleOpenAgent}
              onOpenPairing={handleOpenPairing}
            />
          )}
          </Suspense>
          </div>
        </div>
      )}
    </div>
  );
}
