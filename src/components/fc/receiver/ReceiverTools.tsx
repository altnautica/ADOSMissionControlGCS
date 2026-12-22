"use client";

/**
 * @module fc/receiver/ReceiverTools
 * @description Under the channel table: the received signal strength, taking
 * the sticks' present position as their centre, and the travel calibration.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Crosshair } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { confirmArmedParamWrite, describeParamBatch, writeParamBatch } from "@/lib/fc/param-write";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { RcCalibrationWizard } from "../calibration/RcCalibrationWizard";
import type { FcActionsProps, FcVisualProps } from "../workbench/page-spec";
import { firstOf } from "../visuals/VisualFrame";
import { useVehicleParams } from "../workbench/use-vehicle-params";
import { rssiPercent } from "./rssi";

/** Throttle has no centre, so its trim is left to the travel calibration. */
const CENTRED = [
  { axis: "roll", params: ["RCMAP_ROLL", "RC_MAP_ROLL"] },
  { axis: "pitch", params: ["RCMAP_PITCH", "RC_MAP_PITCH"] },
  { axis: "yaw", params: ["RCMAP_YAW", "RC_MAP_YAW"] },
] as const;

export function ReceiverTools({ values, reload }: FcVisualProps & FcActionsProps) {
  const tr = useTranslations("fcPanels.receiverTools");
  const t = useTranslations("fcToasts.receiver");
  const { toast } = useToast();
  const protocol = useDroneManager(selectSelectedProtocol);
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const { isHardBlocked } = useArmedLock();
  const vehicle = useVehicleParams();
  const rc = useFreshTelemetry("rc");
  const [saving, setSaving] = useState(false);

  // Only channels the vehicle maps to an axis: a guessed one would take the
  // position of some other control as its centre.
  const sticks = CENTRED.flatMap(({ axis, params }) => {
    const channel = firstOf(values, ...params)?.value;
    return channel ? [{ axis, channel, trim: `RC${channel}_TRIM`, now: rc?.channels[channel - 1] || null }] : [];
  });
  const read = sticks.filter((s) => s.now !== null);
  const strength = rc ? rssiPercent(rc.rssi) : null;

  async function centreHere() {
    if (!protocol || !droneId) return;
    const entries = read.map(({ trim, now }) => ({ name: trim, value: now!, oldValue: values.get(trim) }));
    if (entries.length === 0) return;
    setSaving(true);
    try {
      if (!(await confirmArmedParamWrite(droneId, "receiver", entries.map((e) => e.name)))) {
        toast(t("trimsArmed"), "error");
        return;
      }
      const outcome = await writeParamBatch(protocol, entries, "receiver");
      if (outcome.written.size > 0) reload();
      const { message, level } = describeParamBatch(outcome);
      if (outcome.failures.length > 0) toast(t("trimsFailed", { message, failures: outcome.failures.join(", ") }), "error");
      else toast(message, level);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="@container mb-3">
      <div className="grid items-start gap-3 @min-[760px]:grid-cols-2">
        <Card title={tr("sticksNow")} help={tr("sticksNowHelp")} className="h-auto">
          <StatRow
            label={tr("signal")}
            value={strength === null ? null : Math.round(strength)}
            unit="%"
            hint={rc && strength === null ? tr("signalNotReported") : undefined}
          />
          {sticks.map(({ axis, channel, trim, now }) => (
            <StatRow key={axis} label={tr("stickRow", { stick: tr(axis), channel })} value={now} unit="µs" hint={tr("centredAt", { us: values.get(trim) ?? "—" })} />
          ))}
          <Button
            className="mt-2 self-start"
            variant="secondary"
            icon={<Crosshair size={14} />}
            loading={saving}
            disabled={read.length === 0 || isHardBlocked || saving}
            onClick={centreHere}
          >
            {tr("useAsCentre")}
          </Button>
        </Card>
        <RcCalibrationWizard connected={protocol !== null} current={vehicle.values ?? values} onWritten={reload} />
      </div>
    </div>
  );
}
