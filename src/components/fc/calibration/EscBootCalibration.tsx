"use client";

/**
 * @module fc/calibration/EscBootCalibration
 * @description ArduCopter calibrates its speed controllers at the next start,
 * by driving every motor output to full throttle. This sets that up or takes it
 * back. It never restarts the vehicle: the propellers have to be off and the
 * battery has to be connected by hand.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { writeParamToFc } from "@/lib/fc/param-write";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { useVehicleParams } from "../workbench/use-vehicle-params";
import { CalibrationStep } from "./CalibrationStep";

const PARAM = "ESC_CALIBRATION";
const NORMAL_START = 0;
const CALIBRATE_AT_START = 3;
/** Start normally, whatever the throttle stick does. */
const NEVER = 9;

export function EscBootCalibration({ blockedReason }: { blockedReason?: string }) {
  const t = useTranslations("fcPanels.escBootCalibration");
  const { toast } = useToast();
  const protocol = useDroneManager(selectSelectedProtocol);
  const held = useVehicleParams().values?.get(PARAM);
  const [propsOff, setPropsOff] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The last change that was not confirmed, so what the next start does is not known. */
  const [unconfirmed, setUnconfirmed] = useState<"prepare" | "cancel" | null>(null);
  const waiting = unconfirmed !== null || (held !== undefined && held !== NORMAL_START && held !== NEVER);

  /** Writes, then reads it back from the vehicle: a wrong belief here starts motors. */
  const write = async (value: number): Promise<boolean> => {
    if (!protocol) return false;
    try {
      const result = await writeParamToFc({ writer: protocol, name: PARAM, value, oldValue: held, panelId: "esc-calibration" });
      if (!result.success) return false;
      return (await protocol.getParameter(PARAM, { fresh: true })).value === value;
    } catch {
      return false;
    }
  };
  const change = async (action: "prepare" | "cancel") => {
    setBusy(true);
    const confirmed = await write(action === "prepare" ? CALIBRATE_AT_START : NORMAL_START);
    setBusy(false);
    setPropsOff(false);
    setUnconfirmed(confirmed ? null : action);
    if (!confirmed) toast(t(`${action}Unconfirmed`), "error");
    else if (action === "cancel") toast(t("cancelled"), "success");
  };

  return (
    <CalibrationStep
      title={t("title")}
      description={t("description")}
      status={t(waiting ? "waiting" : "ready")}
      tone={waiting ? "warning" : "neutral"}
      busy={waiting}
    >
      {waiting ? (
        <>
          <p role="alert" className="flex gap-2 rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">
            <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
            {t(unconfirmed ? `${unconfirmed}Unconfirmed` : "fullThrottleNext")}
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-text-secondary">
            {["propellers", "disconnect", "connect", "again"].map((step) => <li key={step}>{t(`step.${step}`)}</li>)}
          </ol>
          <p className="text-xs text-text-tertiary">{t("radioNeeded")}</p>
          <Button variant="danger" size="sm" className="self-start" loading={busy} disabled={!protocol} onClick={() => void change("cancel")}>
            {t("cancel")}
          </Button>
        </>
      ) : (
        <>
          <p className="text-xs text-text-tertiary">{t("ownTool")}</p>
          <label className="flex items-center gap-2 text-ui text-text-primary">
            <input type="checkbox" className="accent-accent-primary" checked={propsOff} onChange={(e) => setPropsOff(e.target.checked)} />
            {t("propsOff")}
          </label>
          {blockedReason && <p className="text-xs text-status-warning">{blockedReason}</p>}
          <Button variant="primary" size="sm" className="self-start" loading={busy} disabled={!protocol || !propsOff || !!blockedReason} onClick={() => void change("prepare")}>
            {t("prepare")}
          </Button>
        </>
      )}
    </CalibrationStep>
  );
}
