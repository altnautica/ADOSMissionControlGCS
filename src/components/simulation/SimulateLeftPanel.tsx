/**
 * @module SimulateLeftPanel
 * @description Left panel for the Simulate tab: the plan library, with the
 * flown-log comparison under it while the library is open.
 * @license GPL-3.0-only
 */
"use client";

import { usePlanLibraryStore } from "@/stores/plan-library-store";
import { FlightPlanLibrary } from "@/components/library/FlightPlanLibrary";
import { saveActivePlanFromWorkspace } from "@/lib/plan-workspace";
import { SimReplayControl } from "./SimReplayControl";

export function SimulateLeftPanel() {
  const collapsed = usePlanLibraryStore((s) => s.libraryCollapsed);
  return (
    <div className="flex h-full shrink-0 flex-col bg-bg-secondary">
      <div className="min-h-0 flex-1">
        <FlightPlanLibrary context="simulate" onSave={saveActivePlanFromWorkspace} />
      </div>
      {!collapsed && (
        <div className="w-64 shrink-0 border-t border-r border-border-default">
          <SimReplayControl />
        </div>
      )}
    </div>
  );
}
