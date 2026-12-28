"use client";

/**
 * @module ground-station/SelectDroneButton
 * @description Puts the ground station's own controls on one drone: its cockpit
 * screen, the controller plugged into it and its front panel. It changes no
 * drone's video and nothing in this browser. Taking a controller off an armed
 * drone it is flying asks first.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Gamepad2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { describeAgentError } from "@/lib/agent/agent-client/transport";
import { asksToLeaveSticks, selectFleetDrone } from "@/lib/api/ground-station/fleet-members";
import { fleetContext, useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";

export function SelectDroneButton({ groundDeviceId, deviceId, name }: { groundDeviceId: string; deviceId: string; name: string }) {
  const t = useTranslations("groundStationOverview.carriedDrones.select");
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const selected = useFleetMembersStore((s) => s.byGround[groundDeviceId]?.doc.selected === deviceId);

  if (selected) {
    return (
      <span className="flex items-center gap-1 text-2xs text-accent-primary">
        <Gamepad2 size={12} aria-hidden="true" />
        {t("current")}
      </span>
    );
  }

  const select = async (confirm: boolean) => {
    const ctx = fleetContext(groundDeviceId);
    if (!ctx || busy) return;
    setBusy(true);
    setAsking(false);
    try {
      const answer = await selectFleetDrone(ctx, deviceId, confirm);
      useFleetMembersStore.getState().putSelected(groundDeviceId, answer.device_id);
    } catch (err) {
      if (!confirm && asksToLeaveSticks(err)) setAsking(true);
      else toast(t("failed", { reason: describeAgentError(err, t("noAnswer")) }), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button size="sm" variant="secondary" disabled={busy} title={t("hint")} onClick={() => void select(false)}>
        {t("take")}
      </Button>
      <ConfirmDialog
        open={asking}
        title={t("confirmTitle", { name })}
        message={t("confirmBody", { name })}
        confirmLabel={t("confirmGo", { name })}
        variant="danger"
        onConfirm={() => void select(true)}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
