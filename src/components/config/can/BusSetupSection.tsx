"use client";

/**
 * @module config/can/BusSetupSection
 * @description The CAN ports of an ArduPilot vehicle and the USB bridge onto
 * them. Starting the bridge hands the USB port to CAN: the arbiter writes the
 * parameters, reboots the flight controller when the port changed and opens
 * the session; the banner at the top of the window ends it.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ShieldAlert } from "lucide-react";
import { FcGroups, FIELD_GRID } from "@/components/fc/workbench/FcPage";
import { FieldRow } from "@/components/fc/workbench/FieldRow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { enterSlcanMode, SLCAN_TIMEOUT_MAX_S } from "@/lib/fc/slcan-flash-arbiter";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { useSlcanModeStore } from "@/stores/slcan-mode-store";
import type { BusGroup, BusSetup } from "./use-bus-setup";

export function BusSetupSection({ setup: { model, fields } }: { setup: BusSetup }) {
  const t = useTranslations("canConfig.busSetup");
  const tBridge = useTranslations("canConfig.bridgeError");
  const [asking, setAsking] = useState(false);
  const drone = useDroneManager(selectSelectedDrone);
  const slcanState = useSlcanModeStore((s) => s.state);
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const onUsb = drone?.transport?.type === "webserial";

  const start = async () => {
    setAsking(false);
    // Starting the bridge drops the MAVLink link. Read again at send time: the
    // vehicle may have armed while the question was open, and an unknown arm
    // state may be airborne.
    if (!drone || useDroneStore.getState().armState !== "disarmed") return;
    try {
      await enterSlcanMode({ protocol: drone.protocol, transport: drone.transport, droneId: drone.id, bus: 1, bitrate: 1_000_000, timeoutSec: SLCAN_TIMEOUT_MAX_S, words: tBridge });
    } catch {
      // The arbiter has put the reason in the store the banner reads.
    }
  };

  const groups = (["can1", "can2", "bridge"] as const satisfies readonly BusGroup[]).filter((id) => fields[id].length > 0);
  if (groups.length === 0) {
    return <p className="py-12 text-center text-ui text-text-secondary">{model.hasLoaded ? t("noCan") : t("loading")}</p>;
  }
  return (
    <>
      <FcGroups count={groups.length}>
        {groups.map((id) => (
          <Card key={id} title={t(id)} help={id === "bridge" ? t("bridgeHelp") : undefined} className="h-auto">
            <div className={FIELD_GRID}>{fields[id].map((field) => <FieldRow key={field.param} field={field} model={model} />)}</div>
            {id === "bridge" && (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <Button variant="secondary" icon={<ShieldAlert size={14} aria-hidden />} disabled={!onUsb || isHardBlocked || slcanState !== "IDLE"} onClick={() => setAsking(true)}>
                  {t("start")}
                </Button>
                {isHardBlocked
                  ? <span className="text-xs text-status-warning">{hardBlockMessage}</span>
                  : !onUsb && <span className="text-xs text-text-tertiary">{t("needsUsb")}</span>}
              </div>
            )}
          </Card>
        ))}
      </FcGroups>
      <ConfirmDialog
        open={asking}
        onConfirm={() => void start()}
        onCancel={() => setAsking(false)}
        confirmDisabled={isHardBlocked}
        title={t("startTitle")}
        message={t("startBody")}
        confirmLabel={t("start")}
        variant="danger"
      />
    </>
  );
}
