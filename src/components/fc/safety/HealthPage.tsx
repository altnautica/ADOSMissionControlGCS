"use client";

/**
 * @module fc/safety/HealthPage
 * @description What the vehicle says about itself now: the arming check, each
 * sensor, the estimator, vibration and the satellite fix. Betaflight and iNav
 * also say in one word what stops them from arming.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AttitudeVisual } from "@/components/fc/visuals/AttitudeVisual";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { EkfStatusBars } from "@/components/indicators/EkfStatusBars";
import { GpsSkyView } from "@/components/indicators/GpsSkyView";
import { PreArmChecks } from "@/components/indicators/PreArmChecks";
import { SensorHealthGrid } from "@/components/indicators/SensorHealthGrid";
import { VibrationGauges } from "@/components/indicators/VibrationGauges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useSensorHealth } from "@/hooks/use-sensor-health";
import { getFreshness, useClockTick } from "@/lib/agent/freshness";
import { decodeBetaflightArmingFlags } from "@/lib/protocol/msp/betaflight-arming-flags";
import { decodeArmingFlags } from "@/lib/protocol/msp/inav-arming-flags";
import { isFresh } from "@/lib/telemetry/freshness";
import { useClockStore } from "@/stores/clock-store";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { useTelemetryStore } from "@/stores/telemetry-store";

const NONE: string[] = [];
/** How the board sits in the frame, for the drawing. */
const AP_MOUNTING = ["AHRS_ORIENTATION"];
const PX4_MOUNTING = ["SENS_BOARD_ROT"];
const NOTHING_STAGED: ReadonlySet<string> = new Set();

export function HealthPage() {
  const t = useTranslations("fcHealth");
  const tPage = useTranslations("fcPages");
  const { healthyCount, presentCount } = useSensorHealth();
  const protocol = useDroneManager(selectSelectedProtocol);
  const [showAll, setShowAll] = useState(false);
  const firmware = protocol?.getVehicleInfo()?.firmwareType;
  const msp = firmware === "betaflight" || firmware === "inav" ? firmware : null;
  const { params } = usePanelParams({ paramNames: NONE, optionalParams: firmware === "px4" ? PX4_MOUNTING : firmware?.startsWith("ardupilot") ? AP_MOUNTING : NONE, panelId: "health" });
  const values = { get: (name: string) => params.get(name), has: (name: string) => params.has(name) };

  // Request SYS_STATUS at higher rate on mount for faster health data
  useEffect(() => {
    if (!protocol) return;
    // SYS_STATUS = message ID 1, request at 2 Hz (500000 us interval)
    if (protocol.setMessageInterval) {
      protocol.setMessageInterval(1, 500_000).catch(() => {
        // Silently fail. Not all firmware supports this
      });
    }
    return () => {
      // Restore default rate on unmount (0 = default rate)
      if (protocol.setMessageInterval) {
        protocol.setMessageInterval(1, 0).catch(() => {});
      }
    };
  }, [protocol]);

  return (
    <FcPage
      readsOnly
      id="health"
      title={tPage("health")}
      help={tPage("healthHelp")}
      visual={<AttitudeVisual values={values} dirty={NOTHING_STAGED} set={() => {}} />}
    >
      <FcGroups count={3}>
        <Card className="h-auto"><PreArmChecks /></Card>
        {msp && <ArmingFlags firmware={msp} />}
        <Card
          title={t("sensors")}
          className="h-auto"
          trailing={<span className="text-xs tabular-nums text-text-tertiary">{t("healthy", { healthy: healthyCount, total: presentCount })}</span>}
        >
          <SensorHealthGrid showAll={showAll} />
          <Button variant="ghost" size="sm" className="-ml-2 mt-1 self-start" onClick={() => setShowAll(!showAll)}>
            {t(showAll ? "presentOnly" : "allSensors")}
          </Button>
        </Card>
        <Card title={t("estimator")} help={t("estimatorHelp")} className="h-auto"><EkfStatusBars /></Card>
        <Card title={t("vibration")} help={t("vibrationHelp")} className="h-auto"><VibrationGauges /></Card>
        <Card title={t("gps")} className="h-auto"><GpsSkyView /></Card>
      </FcGroups>
    </FcPage>
  );
}

/**
 * The arming word of an MSP flight controller. The same bits mean different
 * things on Betaflight and iNav, so the identified firmware picks the decoder.
 */
function ArmingFlags({ firmware }: { firmware: "betaflight" | "inav" }) {
  const t = useTranslations("fcHealth");
  const flags = useTelemetryStore((s) => s.armingFlags);
  const count = useTelemetryStore((s) => s.armingFlagCount);
  const at = useTelemetryStore((s) => s.armingFlagsUpdatedAt);
  // The word keeps its last value when the status stops arriving, so the
  // verdict is shown only while it is current, on the shared 1 Hz clock.
  useClockTick();
  const now = useClockStore((s) => s.now);
  if (flags === null) return null;
  const { blockers, notes, okToArm } =
    firmware === "betaflight" ? decodeBetaflightArmingFlags(flags, count ?? undefined) : decodeArmingFlags(flags);
  const current = at > 0 && isFresh(at, now);
  const verdict = !current ? "stale" : okToArm ? "ready" : "blocked";
  const TONE = { stale: "bg-bg-tertiary text-text-tertiary", ready: "bg-status-success/10 text-status-success", blocked: "bg-status-error/10 text-status-error" };
  return (
    <Card
      title={t("armingFlags")}
      className="h-auto"
      trailing={<span className={`rounded-sm px-1.5 py-0.5 text-2xs ${TONE[verdict]}`}>{t(`verdict.${verdict}`)}</span>}
    >
      {!current ? (
        <p className="text-xs text-text-tertiary">{t("flagsStale", { when: getFreshness(at).label })}</p>
      ) : blockers.length + notes.length === 0 ? (
        <p className="text-xs text-text-tertiary">{t("noFlags")}</p>
      ) : (
        <ul className="space-y-1 text-xs">
          {blockers.map((flag) => <Flag key={flag} dot="bg-status-error" className="text-text-primary">{flag}</Flag>)}
          {notes.map((flag) => <Flag key={flag} dot="bg-text-tertiary" className="text-text-secondary">{flag}</Flag>)}
        </ul>
      )}
    </Card>
  );
}

function Flag({ dot, className, children }: { dot: string; className: string; children: string }) {
  return (
    <li className={`flex items-center gap-2 ${className}`}>
      <span className={`size-1.5 shrink-0 rounded-full ${dot}`} />
      {children}
    </li>
  );
}
