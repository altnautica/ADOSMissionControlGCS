"use client";

/**
 * @module fc/pid/PidTools
 * @description What the PID page does besides editing gains: ready-made
 * starting points and autotune for ArduCopter, the log analysis with its
 * suggestions, and a comparison with the gains as they were.
 * @license GPL-3.0-only
 */

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { AgentSetupStep } from "@/components/fc/calibration/AgentSetupStep";
import { FcGroups } from "@/components/fc/workbench/FcPage";
import type { FcValues, FcVisualProps } from "@/components/fc/workbench/page-spec";
import { useVehicleParams } from "@/components/fc/workbench/use-vehicle-params";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import type { TuningVehicleType } from "@/lib/analysis/types";
import { useAgentFcSetup } from "@/lib/fc-setup/use-fc-setup";
import type { FirmwareType, VehicleClass } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import { selectSelectedDrone, selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { usePidAnalysisStore, type SuggestionTarget } from "@/stores/pid-analysis-store";
import { isHelicopter } from "../visuals/airframe-geometry";
import { PidAnalysisSection } from "./PidAnalysisSection";
import { COPTER_PRESETS } from "./pid-presets";

/** The gains and filters on the page, which the analysis and the comparison are about. */
const TUNED = /^(ATC_RAT_|Q_A_RAT_|RLL_RATE_|PTCH_RATE_|YAW_RATE_|YAW2SRV_|ATC_STR_RAT_|ATC_SPEED_|MC_(ROLL|PITCH|YAW)RATE_[PIDFK]|INS_(GYRO|ACCEL)_FILTER$|INS_HNTCH_(FREQ|BW)$)/;

function tuningVehicle(vehicleClass: VehicleClass | null | undefined, firmware: FirmwareType | null): TuningVehicleType {
  if (vehicleClass === "rover") return "rover";
  // A PX4 VTOL's rates here are the hover ones; its wing has a page of its own.
  if (vehicleClass === "plane" || (vehicleClass === "vtol" && firmware !== "px4")) return "plane";
  return "copter";
}

export function PidTools({ values, dirty, set }: FcVisualProps) {
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const bindAnalysisDrone = usePidAnalysisStore((s) => s.bindDrone);
  const connected = useDroneManager(selectSelectedProtocol) !== null;
  const { firmwareType, vehicleClass } = useFirmwareCapabilities();
  const arduCopter = firmwareType === "ardupilot-copter";
  const setup = useAgentFcSetup(arduCopter ? droneId : null);
  const { values: known } = useVehicleParams();
  const vehicleType = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo?.vehicleType);
  // A helicopter runs the same firmware with gains several times smaller, so these would shake it apart.
  const presets = arduCopter && !isHelicopter(vehicleType, known);
  const tuned = useMemo(() => [...(known?.keys() ?? [])].filter((name) => TUNED.test(name)), [known]);

  // An analysis describes one vehicle; another drone's never paints here.
  useLayoutEffect(() => {
    bindAnalysisDrone(droneId ?? null);
  }, [droneId, bindAnalysisDrone]);

  // Suggestions are checked against what the vehicle confirmed: a gain with
  // an unsaved edit has no confirmed value.
  const target: SuggestionTarget = useMemo(() => ({
    vehicleType: tuningVehicle(vehicleClass, firmwareType),
    fcParams: new Map(tuned.flatMap((name) => {
      const value = values.get(name);
      return value === undefined || dirty.has(name) ? [] : [[name, value] as const];
    })),
    setLocalValue: set,
  }), [vehicleClass, firmwareType, tuned, values, dirty, set]);

  return (
    <>
      <FcGroups count={1 + (arduCopter ? 1 : 0) + (presets ? 1 : 0)}>
        {presets && <Presets set={set} />}
        {arduCopter && (
          <AgentSetupStep setup={setup} wizard="air" step="autotune">
            <Autotune />
          </AgentSetupStep>
        )}
        <Snapshot names={tuned} values={values} />
      </FcGroups>
      <PidAnalysisSection target={target} connected={connected} />
    </>
  );
}

function Presets({ set }: Pick<FcVisualProps, "set">) {
  const t = useTranslations("fcPanels.pidTools");
  const { toast } = useToast();
  return (
    <Card title={t("presets")} help={t("presetsHelp")} className="h-auto">
      {COPTER_PRESETS.map((preset) => (
        <div key={preset.id} className="flex min-h-9 items-center gap-3 text-ui">
          <span className="text-text-primary">{t(`preset.${preset.id}`)}</span>
          <span className="min-w-0 truncate text-xs text-text-tertiary">{t(`presetAbout.${preset.id}`)}</span>
          <Button
            variant="secondary"
            size="sm"
            className="ml-auto shrink-0"
            onClick={() => {
              for (const [param, value] of Object.entries(preset.values)) set(param, value);
              toast(t("presetStaged", { name: t(`preset.${preset.id}`) }), "info");
            }}
          >
            {t("usePreset")}
          </Button>
        </div>
      ))}
    </Card>
  );
}

/** Log lines kept while autotune runs. */
const LOG_LINES = 20;

/**
 * ArduCopter's AUTOTUNE mode. "In progress" is the mode the vehicle reports,
 * not the press: leaving it on the sticks or losing the link ends it here too.
 */
function Autotune() {
  const t = useTranslations("fcPanels.pidTools");
  const protocol = useDroneManager(selectSelectedProtocol);
  const active = useDroneStore((s) => s.flightMode) === "AUTOTUNE" && protocol !== null;
  const [requesting, setRequesting] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const listening = requesting || active;

  useEffect(() => {
    if (!listening || !protocol) return;
    return protocol.onStatusText(({ text }) => setLog((lines) => [...lines.slice(1 - LOG_LINES), text]));
  }, [listening, protocol]);

  const start = async () => {
    if (!protocol) return;
    setRequesting(true);
    setLog([]);
    let line: string;
    try {
      const result = await protocol.setFlightMode("AUTOTUNE");
      line = result.success ? t("autotuneAccepted") : t("autotuneRefused", { reason: result.message || t("noReason") });
    } catch {
      line = t("autotuneRefused", { reason: t("noReason") });
    }
    setLog((lines) => [...lines, line]);
    setRequesting(false);
  };

  return (
    <Card title={t("autotune")} help={t("autotuneHelp")} className="h-auto">
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        icon={<Play size={14} aria-hidden />}
        disabled={!protocol || active}
        loading={requesting}
        onClick={() => void start()}
      >
        {active ? t("autotuneActive") : t("startAutotune")}
      </Button>
      {log.length > 0 && (
        <div role="log" className="mt-2 max-h-32 overflow-y-auto rounded-md bg-bg-tertiary/50 p-2 text-xs text-text-secondary">
          {log.map((text, i) => <div key={i}>{text}</div>)}
        </div>
      )}
    </Card>
  );
}

function Snapshot({ names, values }: { names: readonly string[]; values: FcValues }) {
  const t = useTranslations("fcPanels.pidTools");
  const [before, setBefore] = useState<ReadonlyMap<string, number> | null>(null);
  const take = () => setBefore(new Map(names.flatMap((name) => {
    const value = values.get(name);
    return value === undefined ? [] : [[name, value] as const];
  })));
  const changed = [...(before ?? [])].flatMap(([name, was]) => {
    const now = values.get(name);
    return now === undefined || now === was ? [] : [{ name, was, now }];
  });
  return (
    <Card
      title={t("compare")}
      help={t("compareHelp")}
      className="h-auto"
      trailing={<Button variant="ghost" size="sm" icon={<Copy size={14} aria-hidden />} onClick={take}>{t("remember")}</Button>}
    >
      {changed.length === 0 ? (
        <p className="py-1 text-xs text-text-tertiary">{t(before ? "noChanges" : "nothingRemembered")}</p>
      ) : (
        <table className="w-full text-xs tabular-nums">
          <thead className="text-text-tertiary">
            <tr>{["param", "before", "now", "difference"].map((key, i) => <th key={key} className={cn("py-1 font-normal", i === 0 ? "text-left" : "text-right")}>{t(key)}</th>)}</tr>
          </thead>
          <tbody>
            {changed.map(({ name, was, now }) => (
              <tr key={name} className="border-t border-border-default">
                <td className="py-1 font-mono text-text-secondary">{name}</td>
                <td className="py-1 text-right text-text-tertiary">{was.toFixed(4)}</td>
                <td className="py-1 text-right text-text-primary">{now.toFixed(4)}</td>
                <td className="py-1 text-right text-text-primary">{now > was ? "+" : ""}{(now - was).toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
