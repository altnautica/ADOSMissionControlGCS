"use client";

/**
 * @module TxPowerSlider
 * @description Range slider for the WFB-ng TX power setting in dBm. A power the
 * agent has not reported shows as unknown, and nothing can be applied until the
 * operator picks a value. Above the soft floor (10 dBm) the Apply button opens a
 * typed-phrase confirmation dialog before invoking the agent. Surfaces clamp
 * results when the agent's per-driver maximum is below the requested value.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Loader2, AlertCircle } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import type { SetTxPowerResult } from "@/lib/api/ground-station/types";

const SOFT_FLOOR_DBM = 10;
const MIN_DBM = 1;

interface TxPowerSliderProps {
  /** The current effective TX power as reported by the agent. */
  currentDbm: number | null;
  /** Per-driver hard cap reported by the agent (already clamped to a
   *  topology-aware safe maximum). */
  maxDbm: number;
  /** Hostname used for the typed-phrase gate when applying values
   *  above the soft floor. Falls back to the literal "radio" when the
   *  agent has not advertised one. */
  confirmHostname: string | null;
  onApply: (dbm: number) => Promise<SetTxPowerResult>;
  disabled?: boolean;
}

type ApplyState =
  | { kind: "idle" }
  | { kind: "applying" }
  | { kind: "success"; effectiveDbm: number | null; clamped: boolean }
  | { kind: "error" };

function clampToRange(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function TxPowerSlider({
  currentDbm,
  maxDbm,
  confirmHostname,
  onApply,
  disabled,
}: TxPowerSliderProps) {
  const t = useTranslations("hardware.radio");
  const tCommon = useTranslations("common");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();

  const safeMax = Math.max(MIN_DBM, maxDbm);
  // What the operator picked; until then the slider follows the agent.
  const [picked, setPicked] = useState<number | null>(null);
  const shown = picked ?? currentDbm;
  // Clamp on render so a tightened per-driver cap re-syncs the visible value.
  const value = shown === null ? null : clampToRange(Math.round(shown), MIN_DBM, safeMax);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [state, setState] = useState<ApplyState>({ kind: "idle" });

  const phrase = confirmHostname ?? "radio";
  const requiresConfirm = value !== null && value > SOFT_FLOOR_DBM;

  const performApply = async () => {
    if (value === null) return;
    setState({ kind: "applying" });
    try {
      const res = await onApply(value);
      const effectiveDbm = res.effective_dbm;
      const clamped =
        typeof effectiveDbm === "number" && effectiveDbm < res.requested_dbm;
      setState({ kind: "success", effectiveDbm, clamped });
      if (clamped) {
        toast(
          t("applyClampedToFloor", { dbm: effectiveDbm ?? "" }),
          "warning",
        );
      } else {
        toast(t("applied"), "success");
      }
    } catch (err) {
      const reason = describeAgentError(err, "");
      setState({ kind: "error" });
      toast(reason ? `${t("applyFailed")}: ${reason}` : t("applyFailed"), "error");
    }
  };

  const onClickApply = () => {
    if (requiresConfirm) {
      setConfirmOpen(true);
      return;
    }
    void performApply();
  };

  const onConfirm = () => {
    setConfirmOpen(false);
    void performApply();
  };

  const isApplying = state.kind === "applying";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Slider
          label={t("txPowerSliderLabel")}
          value={value ?? MIN_DBM}
          min={MIN_DBM}
          max={safeMax}
          onChange={setPicked}
          valueText={value === null ? t("txPowerUnknown") : `${value} dBm`}
          disabled={disabled || isApplying}
        />
        <span className="shrink-0 font-mono text-ui text-text-primary tabular-nums">
          {value === null ? "—" : `${value} dBm`}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col text-xs text-text-tertiary">
          <span>
            {t("txPower")}:{" "}
            <span className="font-mono text-text-secondary">
              {currentDbm != null ? `${currentDbm.toFixed(0)} dBm` : "—"}
            </span>
          </span>
          {requiresConfirm ? (
            <span className="text-status-warning">{t("txPowerWarn")}</span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {state.kind === "success" ? (
            <span className="inline-flex items-center gap-1 text-xs text-status-success">
              <Check size={12} />
              {state.clamped
                ? t("applyClampedToFloor", {
                    dbm: state.effectiveDbm ?? "",
                  })
                : t("applied")}
            </span>
          ) : null}
          {state.kind === "error" ? (
            <span className="inline-flex items-center gap-1 text-xs text-status-error">
              <AlertCircle size={12} />
              {t("applyFailed")}
            </span>
          ) : null}
          {isApplying ? (
            <span className="inline-flex items-center gap-1 text-xs text-text-tertiary">
              <Loader2 size={12} className="animate-spin" />
              {t("applying")}
            </span>
          ) : null}
          <Button
            variant="primary"
            size="sm"
            onClick={onClickApply}
            disabled={disabled || isApplying || value === null}
          >
            {t("applyButton")}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={t("confirmHighPowerTitle")}
        message={t("confirmHighPowerBody", { dbm: value ?? "" })}
        confirmLabel={t("applyButton")}
        cancelLabel={tCommon("cancel")}
        typedPhrase={phrase}
        variant="primary"
        onConfirm={onConfirm}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
