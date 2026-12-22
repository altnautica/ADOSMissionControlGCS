/**
 * @module SimulationControls
 * @description Past runs and the keyboard reference of the simulation panel.
 * A history row replays a past run by loading its saved plan; unsaved work in
 * the shared workspace is offered a save or an explicit discard first.
 * @license GPL-3.0-only
 */

"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import type { SimHistoryEntry } from "@/lib/types";
import { formatDuration } from "@/lib/utils";
import { timeAgo } from "@/lib/plan-library";
import { computeFlightPlan } from "@/lib/flight-plan";
import { useFlightPlanOptions } from "@/hooks/use-rtl-return-context";
import { usePlanLibraryStore } from "@/stores/plan-library-store";
import { usePlannerStore } from "@/stores/planner-store";
import { applyPlanToWorkspace, saveActivePlanFromWorkspace, workspaceHasUnsavedChanges } from "@/lib/plan-workspace";
import { useSimHistoryStore } from "@/stores/simulation-history-store";
import { useSimulationStore } from "@/stores/simulation-store";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PropertySection } from "@/components/ui/property-section";
import { useToast } from "@/components/ui/toast";
import { UnsavedChangesDialog } from "@/components/library/UnsavedChangesDialog";

/** Every simulate shortcut, with its text under `simulate.shortcut.*`. */
const SHORTCUTS = [
  ["Space", "playPause"],
  ["←", "stepBack"],
  ["→", "stepForward"],
  ["Home", "toStart"],
  ["End", "toEnd"],
  ["1–9", "seekTenths"],
  ["[", "slower"],
  ["]", "faster"],
  ["R", "rewind"],
  ["Esc", "stop"],
  ["T", "topDown"],
  ["F", "follow"],
  ["O", "orbit"],
  ["X", "free"],
  ["L", "library"],
] as const;

export function SimulationControls() {
  const t = useTranslations("simulate");
  return (
    <>
      <RunHistory />
      <PropertySection title={t("keyboardShortcuts")} collapsible defaultOpen={false}>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-xs">
          {SHORTCUTS.map(([key, action]) => (
            <div key={key} className="col-span-full grid grid-cols-subgrid items-center">
              <dt>
                <kbd className="inline-block min-w-7 rounded-sm bg-bg-tertiary px-1.5 py-0.5 text-center font-mono text-2xs text-text-secondary">
                  {key}
                </kbd>
              </dt>
              <dd className="text-text-secondary">{t(`shortcut.${action}`)}</dd>
            </div>
          ))}
        </dl>
      </PropertySection>
    </>
  );
}

function RunHistory() {
  const t = useTranslations("simulate");
  const { toast } = useToast();
  const entries = useSimHistoryStore((s) => s.entries);
  const clearHistory = useSimHistoryStore((s) => s.clearHistory);
  const [confirmClear, setConfirmClear] = useState(false);
  // The viewer times playback with the same launch point and return altitude.
  const planOptions = useFlightPlanOptions();

  // A history row whose replay waits on the unsaved-changes decision.
  const [pendingReplay, setPendingReplay] = useState<SimHistoryEntry | null>(null);

  // Load a past run's plan back into the workspace and restart playback.
  const startReplay = useCallback(
    (entry: SimHistoryEntry) => {
      const plan = usePlanLibraryStore.getState().plans.find((p) => p.id === entry.planId);
      if (!plan || plan.waypoints.length < 2) {
        toast(t("planNotFound"), "error");
        return;
      }

      // Full workspace load: waypoints + the plan's geofence + rally.
      applyPlanToWorkspace(plan);

      const defaultSpeed = usePlannerStore.getState().defaultSpeed;
      const expected = computeFlightPlan(plan.waypoints, defaultSpeed, planOptions).totalDuration;

      // Start playback once the 3D viewer has re-timed the store to the loaded
      // plan (it resets + sets totalDuration in its own effect on mission change).
      // Wait a couple of frames so that reset lands before play, then poll until
      // the store's duration matches this plan before restarting.
      let frames = 0;
      const startWhenReady = () => {
        frames += 1;
        const sim = useSimulationStore.getState();
        const ready =
          sim.totalDuration > 0 && Math.abs(sim.totalDuration - expected) < 0.001;
        if (ready && frames >= 2) {
          sim.resetPlayback();
          sim.play();
          return;
        }
        if (frames < 60) requestAnimationFrame(startWhenReady);
      };
      requestAnimationFrame(startWhenReady);
    },
    [toast, t, planOptions],
  );

  // Replaying replaces the mission and restores or clears the fence, rally
  // points and POIs, so unsaved work is offered a save or an explicit discard
  // first, the same choice the plan library gives when switching plans.
  const handleReplay = useCallback(
    (entry: SimHistoryEntry) => {
      const plan = usePlanLibraryStore.getState().plans.find((p) => p.id === entry.planId);
      if (!plan || plan.waypoints.length < 2) {
        toast(t("planNotFound"), "error");
        return;
      }
      if (workspaceHasUnsavedChanges()) {
        setPendingReplay(entry);
        return;
      }
      startReplay(entry);
    },
    [startReplay, toast, t],
  );

  const replayPending = (save: boolean) => {
    const entry = pendingReplay;
    setPendingReplay(null);
    if (!entry) return;
    if (save) saveActivePlanFromWorkspace();
    startReplay(entry);
  };

  return (
    <>
      {entries.length > 0 && (
        <PropertySection title={t("runHistory", { count: entries.length })} collapsible defaultOpen={false}>
          <ul className="-mx-1.5 flex flex-col">
            {entries.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => handleReplay(entry)}
                  title={t("replayRun")}
                  className="flex h-7 w-full cursor-pointer items-center gap-3 rounded-md px-1.5 text-left text-xs transition-colors duration-press hover:bg-bg-tertiary focus-ring"
                >
                  <span className="min-w-0 flex-1 truncate text-text-primary">{entry.planName}</span>
                  <span className="font-mono text-text-secondary tabular-nums">{formatDuration(entry.duration)}</span>
                  <span className="w-8 text-right font-mono text-text-tertiary tabular-nums">{timeAgo(entry.timestamp)}</span>
                </button>
              </li>
            ))}
          </ul>
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 -ml-1.5"
            icon={<Trash2 size={12} />}
            onClick={() => setConfirmClear(true)}
          >
            {t("clearHistory")}
          </Button>
        </PropertySection>
      )}
      <ConfirmDialog
        open={confirmClear}
        variant="danger"
        title={t("clearHistory")}
        message={t("clearHistoryConfirm", { count: entries.length })}
        confirmLabel={t("clearHistory")}
        onConfirm={() => {
          clearHistory();
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />
      <UnsavedChangesDialog
        open={pendingReplay !== null}
        onSaveAndSwitch={() => replayPending(true)}
        onDiscardAndSwitch={() => replayPending(false)}
        onCancel={() => setPendingReplay(null)}
      />
    </>
  );
}
