"use client";

import { useState, useCallback } from "react";
import { useTranslations } from "next-intl";
import { paramRecordsOf, useParamSafetyStore } from "@/stores/param-safety-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { useNodeRegistryStore } from "@/stores/node-registry/node-registry-store";
import { useToast } from "@/components/ui/toast";
import type { CommandResult } from "@/lib/protocol/types";
import type { ArmState } from "@/lib/types/drone";

/** A managed drone's arm state: the selected drone's live arm state, else
 * that node's registry entry; unknown when neither holds one. */
function armStateOf(droneId: string): ArmState {
  const state =
    useDroneManager.getState().selectedDroneId === droneId
      ? useDroneStore.getState().armState
      : useNodeRegistryStore.getState().getEntry(droneId)?.fc.armState;
  return state ?? "unknown";
}

/** A drone the operator asked to disconnect while it may be armed. */
export interface ArmedDisconnect {
  id: string;
  name: string;
  /** "armed", or "unknown" (after a link drop it may still be flying). */
  armState: Exclude<ArmState, "disarmed">;
}

export function useDisconnectGuard() {
  const { toast } = useToast();
  const t = useTranslations("panelCommit.disconnectGuard");
  // The drone whose pending writes are being asked about.
  const [guardDroneId, setGuardDroneId] = useState<string | null>(null);
  // A possibly armed drone the operator asked to disconnect, awaiting confirmation.
  const [armedDrone, setArmedDrone] = useState<ArmedDisconnect | null>(null);

  // Past the armed check: stop for pending parameter writes, else disconnect.
  const disconnectUnlessWritesPending = useCallback((droneId: string) => {
    if (paramRecordsOf(useParamSafetyStore.getState(), droneId).pendingWrites.size > 0) {
      setGuardDroneId(droneId);
    } else {
      // No pending writes, disconnect immediately. disconnectDrone marks the
      // drone intentional BEFORE it closes the protocol, so the transport's
      // close is never mistaken for a dropped link and re-dialled.
      useDroneManager.getState().disconnectDrone(droneId);
    }
  }, []);

  const requestDisconnect = useCallback(
    (droneId: string) => {
      // Cutting the link of a possibly armed aircraft asks first.
      const armState = armStateOf(droneId);
      if (armState !== "disarmed") {
        const name = useDroneManager.getState().drones.get(droneId)?.name ?? droneId;
        setArmedDrone({ id: droneId, name, armState });
        return;
      }
      disconnectUnlessWritesPending(droneId);
    },
    [disconnectUnlessWritesPending],
  );

  const confirmArmedDisconnect = useCallback(() => {
    if (!armedDrone) return;
    setArmedDrone(null);
    disconnectUnlessWritesPending(armedDrone.id);
  }, [armedDrone, disconnectUnlessWritesPending]);

  const cancelArmedDisconnect = useCallback(() => setArmedDrone(null), []);

  const commitAndDisconnect = useCallback(async () => {
    if (!guardDroneId) return;
    const droneId = guardDroneId;
    setGuardDroneId(null);
    const drone = useDroneManager.getState().drones.get(droneId);
    if (!drone) {
      // The link is already gone, so nothing was committed: the writes stay
      // in the FC's RAM, still pending, and are lost on its next reboot.
      toast(t("lostBeforeCommit"), "error");
      return;
    }
    // The commit rides the link, so the link stays up until the flight
    // controller has answered it (or refused).
    let result: CommandResult;
    try {
      result = await drone.protocol.commitParamsToFlash();
    } catch (err) {
      result = { success: false, resultCode: -1, message: err instanceof Error ? err.message : String(err) };
    }
    if (!result.success) {
      // Disconnecting now would drop RAM-only changes the operator asked to
      // keep. Stay connected with the writes still pending so they can retry.
      toast(t("commitFailedStillConnected", { message: result.message ?? "" }), "error");
      return;
    }
    if (result.acknowledged === false) {
      toast(t("flashUnacknowledged"), "warning");
    }
    useParamSafetyStore.getState().commitFlash(droneId);
    useDroneManager.getState().disconnectDrone(droneId);
  }, [guardDroneId, toast, t]);

  const discardAndDisconnect = useCallback(() => {
    if (!guardDroneId) return;
    useParamSafetyStore.getState().clearDrone(guardDroneId);
    useDroneManager.getState().disconnectDrone(guardDroneId);
    setGuardDroneId(null);
  }, [guardDroneId]);

  const cancelDisconnect = useCallback(() => setGuardDroneId(null), []);

  return {
    guardDroneId,
    commitAndDisconnect,
    discardAndDisconnect,
    cancelDisconnect,
    requestDisconnect,
    armedDrone,
    confirmArmedDisconnect,
    cancelArmedDisconnect,
  };
}
