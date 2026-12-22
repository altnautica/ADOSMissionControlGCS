"use client";

/**
 * @module indicators/PilotLeaveDialog
 * @description Asks before the operator leaves a drone that would act on the
 * loss of this station. Mounted once by the shell; `selectDrone` opens it.
 * The page keeps running while it is open, so sticks and heartbeats do too.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useDroneManager } from "@/stores/drone-manager";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { usePilotLeaveStore } from "@/stores/pilot-leave-store";

export function PilotLeaveDialog() {
  const t = useTranslations("panelCommit.pilotLeave");
  const { toast } = useToast();
  const pending = usePilotLeaveStore((s) => s.pending);
  const confirm = usePilotLeaveStore((s) => s.confirm);
  const cancel = usePilotLeaveStore((s) => s.cancel);
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  // The drone was removed or left another way: nothing is left to ask about.
  const stale = pending !== null && pending.droneId !== selectedDroneId;
  useEffect(() => {
    if (stale) cancel();
  }, [stale, cancel]);
  if (!pending || stale) return null;

  const name =
    useDroneManager.getState().drones.get(pending.droneId)?.name ??
    useNodeRegistryStore.getState().getEntry(pending.droneId)?.presence.name ??
    pending.droneId;

  return (
    <ConfirmDialog
      open
      onConfirm={() => {
        if (!confirm()) toast(t("changed"), "warning");
      }}
      onCancel={cancel}
      title={t("title", { name })}
      message={pending.text}
      confirmLabel={t("confirm")}
      variant="danger"
    />
  );
}
