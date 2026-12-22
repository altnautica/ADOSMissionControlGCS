"use client";

/**
 * @module drone-detail/battery/BatteryPackCard
 * @description One battery pack on the Battery page: the per-cell bar with
 * the weakest cell marked, the pack readings, the time-to-reserve prediction
 * and the anomalies currently live on it. A reading the flight controller did
 * not report renders as the no-data glyph, never as a zero.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AlertOctagon, AlertTriangle } from "lucide-react";

import { Card } from "@/components/ui/card";
import { NO_VALUE, Stat } from "@/components/ui/stat";
import { reading } from "@/lib/reading";
import type { PackHealth, Prediction } from "@/lib/agent/agent-api.generated";
import { cn, formatDuration } from "@/lib/utils";
import {
  formatRuleValue,
  ruleLabel,
  type BatteryTranslator,
} from "./battery-format";

/** The cell-bar fill spans a LiPo's working range: empty at 3.0 V, full at
 * 4.2 V. Display only; the agent's rules use the configured thresholds. */
const CELL_EMPTY_V = 3.0;
const CELL_FULL_V = 4.2;

function CellBar({ pack, t }: { pack: PackHealth; t: BatteryTranslator }) {
  if (!pack.cells_plausible || pack.cell_voltages_v.length === 0) {
    return (
      <p className="rounded-md bg-bg-tertiary/50 px-2.5 py-1.5 text-2xs text-text-tertiary">
        {t("cellsNotReported")}
      </p>
    );
  }
  return (
    <div>
      <div className="flex gap-1">
        {pack.cell_voltages_v.map((volts, index) => {
          const weakest = index === pack.weakest_cell_index;
          const fill = Math.min(
            1,
            Math.max(0, (volts - CELL_EMPTY_V) / (CELL_FULL_V - CELL_EMPTY_V)),
          );
          return (
            <div
              key={index}
              role="img"
              aria-label={t("cellLabel", { index: index + 1, volts: volts.toFixed(2) })}
              className={cn(
                "relative flex h-14 flex-1 items-end overflow-hidden rounded border",
                weakest
                  ? "border-status-warning bg-status-warning/10"
                  : "border-border-default bg-bg-tertiary/40",
              )}
            >
              <div
                aria-hidden="true"
                className={cn(
                  "w-full",
                  weakest ? "bg-status-warning/40" : "bg-accent-primary/30",
                )}
                style={{ height: `${fill * 100}%` }}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 bottom-1 text-center font-mono text-2xs",
                  weakest ? "text-status-warning" : "text-text-primary",
                )}
              >
                {volts.toFixed(2)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between font-mono text-2xs text-text-tertiary">
        <span>
          {pack.weakest_cell_index !== null
            ? t("weakestCell", { index: pack.weakest_cell_index + 1 })
            : null}
        </span>
        <span>
          {pack.divergence_mv !== null
            ? t("spread", { mv: Math.round(pack.divergence_mv) })
            : null}
        </span>
      </div>
    </div>
  );
}

function PredictionStrip({
  prediction,
  reservePercent,
  t,
}: {
  prediction: Prediction;
  reservePercent: number;
  t: BatteryTranslator;
}) {
  const eta = prediction.eta_s === null ? null : formatDuration(prediction.eta_s);
  const { text, tone } = (() => {
    switch (prediction.state) {
      case "past":
        return {
          text: t("predictionPast", { reserve: reservePercent }),
          tone: "text-status-error",
        };
      case "high":
        return eta === null
          ? { text: t("predictionUnknown"), tone: "text-text-tertiary" }
          : {
              text: t("predictionHigh", { eta, reserve: reservePercent }),
              tone: "text-status-warning",
            };
      case "normal":
        return eta === null
          ? { text: t("predictionUnknown"), tone: "text-text-tertiary" }
          : {
              text: t("predictionNormal", { eta, reserve: reservePercent }),
              tone: "text-text-primary",
            };
      default:
        return { text: t("predictionIdle"), tone: "text-text-tertiary" };
    }
  })();
  return (
    <div className="rounded-md bg-bg-tertiary/50 px-2.5 py-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-2xs text-text-tertiary">{t("predictionTitle")}</span>
        <span className={cn("font-mono text-xs", tone)}>{text}</span>
      </div>
      {prediction.drop_pct_per_s !== null || prediction.mean_current_a !== null ? (
        <div className="mt-0.5 flex justify-end gap-3 font-mono text-2xs text-text-tertiary">
          {prediction.drop_pct_per_s !== null ? (
            <span>{t("drainRate", { rate: prediction.drop_pct_per_s.toFixed(2) })}</span>
          ) : null}
          {prediction.mean_current_a !== null ? (
            <span>{t("meanCurrent", { current: prediction.mean_current_a.toFixed(1) })}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function BatteryPackCard({
  pack,
  reservePercent,
}: {
  pack: PackHealth;
  reservePercent: number;
}) {
  const t = useTranslations("batteryHealth");
  const readings: [string, string | null][] = [
    [t("voltage"), reading(pack.voltage_v, "V", 2)],
    [t("current"), reading(pack.current_a, "A", 1)],
    [t("remaining"), reading(pack.remaining_pct, "%")],
    [t("temperature"), reading(pack.temperature_c, "°C", 1)],
    [t("consumed"), reading(pack.consumed_mah, "mAh")],
    [t("energy"), reading(pack.consumed_wh, "Wh", 1)],
  ];

  return (
    <div data-testid={`battery-pack-${pack.id}`} className="flex flex-col [&>*]:flex-1">
      <Card
        title={t("packTitle", { id: pack.id })}
        state={pack.stale ? "stale" : "ready"}
        trailing={
          <span className="font-mono text-xs text-text-secondary">
            {[reading(pack.voltage_v, "V", 2), reading(pack.remaining_pct, "%")].filter(Boolean).join(" · ") || NO_VALUE}
          </span>
        }
        bodyClassName="gap-3"
      >
        {pack.stale && (
          <p className="text-xs text-status-warning" data-testid={`battery-pack-${pack.id}-stale`}>
            {t("packStale")}
          </p>
        )}

        <div>
          <div className="mb-1 text-2xs text-text-tertiary">{t("cellsTitle")}</div>
          <CellBar pack={pack} t={t} />
        </div>

        <div className="grid grid-cols-3 gap-2">
          {readings.map(([label, value]) => (
            <Stat key={label} surface="inset" label={label} value={value} />
          ))}
        </div>

        <PredictionStrip prediction={pack.prediction} reservePercent={reservePercent} t={t} />

        <div>
          <div className="mb-1 text-2xs text-text-tertiary">{t("anomaliesTitle")}</div>
          {pack.anomalies.length === 0 ? (
            <p className="text-2xs text-text-tertiary">{t("anomaliesNone")}</p>
          ) : (
            <ul className="space-y-1">
              {pack.anomalies.map((a) => {
                const critical = a.severity === "critical";
                const Icon = critical ? AlertOctagon : AlertTriangle;
                const tone = critical ? "text-status-error" : "text-status-warning";
                return (
                  <li key={a.rule} className="flex items-center gap-2 text-xs">
                    <span role="img" aria-label={t(`severity.${a.severity}`)} className="flex shrink-0">
                      <Icon size={12} aria-hidden="true" className={tone} />
                    </span>
                    <span className={cn("flex-1", tone)}>{ruleLabel(t, a.rule)}</span>
                    <span className="font-mono text-2xs text-text-secondary">
                      {formatRuleValue(a.rule, a.value)}
                      <span className="text-text-tertiary">
                        {" "}
                        ({t("limit", { threshold: formatRuleValue(a.rule, a.threshold) })})
                      </span>
                    </span>
                    {a.cleared_at_ms !== null ? (
                      <span className="rounded-sm bg-bg-tertiary px-1 text-2xs text-text-tertiary">
                        {t("clearing")}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
