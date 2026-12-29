"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { useDroneManager } from "@/stores/drone-manager";
import { useClockStore } from "@/stores/clock-store";
import { currentArming } from "@/components/fc/workbench/use-setup-readiness";
import { useSensorHealth } from "@/hooks/use-sensor-health";
import { useClockTick } from "@/lib/agent/freshness";
import { cn, formatErrorMessage } from "@/lib/utils";
import { Check, X, AlertTriangle, RefreshCw, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BulkTrimFix, RcNeutralQuickFix } from "./PreArmTrimFix";

interface QuickFixAction {
  type: "rc-set-trim";
  channelNumber: number;
}

interface PreArmMessage {
  text: string;
  /** The `preArm.advice` key of what to do about it. */
  advice: string;
  quickFix: QuickFixAction | null;
}

/** What a failure text contains, and the `preArm.advice` key it leads to; the first match counts. */
const ADVICE: readonly (readonly [pattern: string, advice: string])[] = [
  ["compass not calibrated", "compass"],
  ["accelerometers not calibrated", "accelerometer"],
  ["barometer not healthy", "barometer"],
  ["gps not found", "gpsMissing"],
  ["radio failsafe", "radio"],
  ["battery failsafe", "battery"],
  ["logging not started", "logging"],
  ["fence requires position", "fencePosition"],
  ["check firmware", "firmware"],
  ["gyros not calibrated", "gyroscope"],
  ["need 3d fix", "fix"],
  ["bad velocity", "velocity"],
  ["high magnetic interference", "magnetic"],
  ["check board voltage", "boardVoltage"],
  ["hardware safety switch", "safetySwitch"],
  ["on disabled channel", "outputDisabled"],
  ["is not neutral", "stickNotNeutral"],
  ["not healthy", "sensorUnhealthy"],
  ["gps 1", "gpsQuality"],
];

function findAdvice(text: string): string {
  const lower = text.toLowerCase();
  return ADVICE.find(([pattern]) => lower.includes(pattern))?.[1] ?? "other";
}

const RC_NEUTRAL_REGEX = /\(RC(\d+)\)\s*is not neutral/i;

function findQuickFix(text: string): QuickFixAction | null {
  const match = text.match(RC_NEUTRAL_REGEX);
  return match ? { type: "rc-set-trim", channelNumber: parseInt(match[1], 10) } : null;
}

// ── Main component ──────────────────────────────────────────

/**
 * Failure-bearing STATUSTEXT prefixes: ArduPilot "PreArm:" / "Arm:", PX4
 * "Preflight Fail:" / "Arming denied:".
 */
const PREARM_FAILURE_PREFIX = /^(PreArm|Arm|Preflight Fail|Arming denied):\s*/;

/** How long MAVLink failures are collected after the FC accepts the request. */
const STATUSTEXT_WINDOW_MS = 3000;

const failureRow = (text: string): PreArmMessage => ({ text, advice: findAdvice(text), quickFix: findQuickFix(text) });

/** Append a failure row unless the same text is already listed. */
function appendFailure(prev: PreArmMessage[], text: string): PreArmMessage[] {
  return prev.some((f) => f.text === text) ? prev : [...prev, failureRow(text)];
}

/**
 * Pre-arm check with pass/fail status and fix suggestions.
 *
 * "All passed" needs evidence: over MSP the arming-disable word the protocol
 * decodes, over MAVLink the FC's fresh SYS_STATUS pre-arm bit. A refused or
 * failed request is itself a failure. When the FC sends no verdict and no
 * failures, the panel says exactly that instead of claiming a pass. A verdict
 * the FC reports all along shows before the button was ever pressed.
 */
export function PreArmChecks({ className }: { className?: string }) {
  const t = useTranslations("preArm");
  const protocol = useDroneManager.getState().getSelectedProtocol();
  const { sensors, healthyCount, presentCount: totalPresent } = useSensorHealth();
  const [failures, setFailures] = useState<PreArmMessage[]>([]);
  const [checking, setChecking] = useState(false);
  const [lastChecked, setLastChecked] = useState<number | null>(null);
  /** Whether the finished check carries a positive verdict from the FC. */
  const [verdictPass, setVerdictPass] = useState(false);

  const addFailure = (text: string) => setFailures((prev) => appendFailure(prev, text));

  // Subscribe to STATUSTEXT for pre-arm failures
  useEffect(() => {
    if (!protocol) return;

    const unsub = protocol.onStatusText?.((data) => {
      if (!PREARM_FAILURE_PREFIX.test(data.text)) return;
      const cleanText = data.text.replace(PREARM_FAILURE_PREFIX, "").trim();
      setFailures((prev) => appendFailure(prev, cleanText));
    });

    return () => {
      unsub?.();
    };
  }, [protocol]);

  async function runCheck() {
    if (!protocol) return;
    setChecking(true);
    setFailures([]);
    setVerdictPass(false);
    try {
      const result = await protocol.doPreArmCheck();
      if (!result.success) {
        addFailure(result.message);
        return;
      }
      if (protocol.protocolName === "msp") {
        // The MSP result is the decoded arming-disable word: a real verdict.
        setVerdictPass(true);
        return;
      }
      // MAVLink: the FC accepted the request; failures follow on STATUSTEXT
      // and the verdict is the live SYS_STATUS pre-arm bit.
      const windowClosed = Promise.withResolvers<void>();
      setTimeout(windowClosed.resolve, STATUSTEXT_WINDOW_MS);
      await windowClosed.promise;
    } catch (err) {
      addFailure(formatErrorMessage(err));
    } finally {
      setChecking(false);
      setLastChecked(Date.now());
    }
  }

  useClockTick();
  const now = useClockStore((s) => s.now);
  const arming = currentArming(protocol?.getVehicleInfo?.()?.firmwareType, now);
  const bit = sensors?.find((s) => s.name === "pre_arm_check" && s.present);
  /** The FC's verdict now, asked for or not; null when it sends none. */
  const live = arming ? arming.okToArm : bit ? bit.healthy : null;
  // It counts over failures named earlier, but not over the answer to a check.
  const named = live === true && lastChecked === null && !checking ? [] : failures;
  const unnamed = live === false && !checking && named.length === 0;
  const rows = !unnamed ? named : arming?.blockers.length ? arming.blockers.map(failureRow) : [failureRow(t("fcReportsFailures"))];
  const settled = !checking && rows.length === 0;
  const allClear = settled && (live ?? verdictPass);
  const unconfirmed = settled && !allClear && lastChecked !== null;

  return (
    <div className={cn("space-y-2", className)}>
      {/* Header with check button */}
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-ui font-medium text-text-primary">
          {t("title")}
        </h3>
        {totalPresent > 0 && (
          <span className="text-xs text-text-tertiary tabular-nums">
            {t("sensors")}: {healthyCount}/{totalPresent}
          </span>
        )}
        <Button size="sm" onClick={runCheck} disabled={checking || !protocol}>
          <RefreshCw size={12} className={checking ? "animate-spin" : ""} />
          {checking ? t("checking") : t("runCheck")}
        </Button>
      </div>

      {/* Results */}
      {checking && (
        <div className="text-xs text-text-tertiary animate-pulse">
          {t("runningChecks")}
        </div>
      )}

      {allClear && (
        <div className="flex items-center gap-1.5 text-status-success text-xs">
          <Check size={14} />
          <span>{t("allPassed")}</span>
        </div>
      )}

      {unconfirmed && (
        <div className="flex items-center gap-1.5 text-text-secondary text-xs">
          <CircleHelp size={14} />
          <span>{t("noFailuresReported")}</span>
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-1">
          {/* Bulk trim fix when 2+ RC neutral failures */}
          {(() => {
            const rcFailures = rows.filter(f => f.quickFix?.type === "rc-set-trim");
            if (rcFailures.length >= 2) {
              return (
                <BulkTrimFix
                  channels={rcFailures.map(f => f.quickFix!.channelNumber)}
                  onFixed={runCheck}
                />
              );
            }
            return null;
          })()}
          {rows.map((failure, i) => (
            <div key={i}>
              <div className="flex items-start gap-1.5 text-xs">
                <X size={12} className="text-status-error shrink-0 mt-0.5" />
                <div className="flex-1">
                  <span className="text-text-primary font-medium">{failure.text}</span>
                  <p className="text-text-tertiary text-xs">
                    <AlertTriangle size={12} className="inline mr-0.5" />
                    {t(`advice.${failure.advice}`)}
                  </p>
                </div>
              </div>
              {failure.quickFix?.type === "rc-set-trim" && (
                <RcNeutralQuickFix
                  channelNumber={failure.quickFix.channelNumber}
                  onTrimApplied={runCheck}
                />
              )}
            </div>
          ))}
        </div>
      )}

      {settled && !allClear && !unconfirmed && (
        <div className="text-xs text-text-tertiary">
          {t("clickToRun")}
        </div>
      )}
    </div>
  );
}
