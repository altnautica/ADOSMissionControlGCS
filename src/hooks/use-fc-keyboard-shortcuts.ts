"use client";

import { useEffect, useCallback } from "react";
import { useTranslations } from "next-intl";
import { guardLeave } from "@/stores/dirty-panels-store";
import { useDroneManager } from "@/stores/drone-manager";
import { paramRecordsOf, useParamSafetyStore } from "@/stores/param-safety-store";
import type { PanelSaveOutcome } from "@/stores/fc-panel-actions-store";
import { useToast } from "@/components/ui/toast";

/**
 * Global keyboard shortcuts for FC configuration panels.
 *
 * - Ctrl+S: Save all dirty params to RAM
 * - Ctrl+Shift+S: Commit all RAM writes to flash
 * - Ctrl+R: Refresh current panel params, asking about unsaved edits first
 *
 * @param onSaveToRam - Called when Ctrl+S is pressed. Reports how many dirty
 *   parameters it tried to write and whether every write landed, so the toast
 *   states what happened instead of asserting a save unconditionally.
 * @param onRefresh - Called when Ctrl+R is pressed
 */
export function useFcKeyboardShortcuts(
  onSaveToRam?: () => Promise<PanelSaveOutcome>,
  onRefresh?: () => Promise<void>,
) {
  const { toast } = useToast();
  const t = useTranslations("panelCommit.shortcuts");

  const handleKeyDown = useCallback(
    async (e: KeyboardEvent) => {
      const isCtrl = e.ctrlKey || e.metaKey;

      // Ctrl+S — Save to RAM
      if (isCtrl && !e.shiftKey && e.key === "s") {
        e.preventDefault();
        if (onSaveToRam) {
          const { attempted, ok, message } = await onSaveToRam();
          if (attempted === 0) toast(t("noUnsaved"), "info");
          else if (ok) toast(t("savedToRam", { count: attempted }), "success");
          else toast(message ?? t("partialSave"), "error");
        }
        return;
      }

      // Ctrl+Shift+S — Flash commit
      if (isCtrl && e.shiftKey && e.key === "S") {
        e.preventDefault();
        const { getSelectedProtocol, selectedDroneId } = useDroneManager.getState();
        const protocol = getSelectedProtocol();
        const store = useParamSafetyStore.getState();
        if (paramRecordsOf(store, selectedDroneId).pendingWrites.size === 0) {
          toast(t("noPending"));
        } else if (protocol && selectedDroneId) {
          const result = await protocol.commitParamsToFlash();
          if (result.success) {
            store.commitFlash(selectedDroneId);
            // PREFLIGHT_STORAGE is fire-and-forget; `acknowledged === false`
            // means the command reached the wire and nothing confirmed the
            // write. Never render that as "committed to flash".
            if (result.acknowledged === false) {
              toast(t("flashUnacknowledged"), "warning");
            } else {
              toast(t("flashCommitted"), "success");
            }
          } else {
            toast(t("flashFailed", { message: result.message ?? "" }), "error");
          }
        }
        return;
      }

      // Ctrl+R — Refresh
      if (isCtrl && e.key === "r") {
        e.preventDefault();
        if (onRefresh) guardLeave(() => void onRefresh().then(() => toast(t("refreshed"))));
        return;
      }
    },
    [onSaveToRam, onRefresh, toast, t],
  );

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);
}
