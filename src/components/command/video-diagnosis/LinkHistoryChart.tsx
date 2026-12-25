"use client";

/**
 * @module command/video-diagnosis/LinkHistoryChart
 * @description The radio's signal and packet loss over the agent's last five
 * minutes, on one time axis. A span with no samples is a break in both lines:
 * the receiver heard nothing then.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { AgentRead } from "@/hooks/use-video-diagnosis";
import { withGaps, type LinkSample } from "@/lib/agent/video-diagnosis";
import { CHART_GRID, CHART_TICK, CHART_TOOLTIP_STYLE, CHART_WARNING, SERIES_COLORS } from "@/lib/theme/chart-palette";
import { ReadProblem } from "./NodeStages";

const TICK = { fontSize: 11, fill: CHART_TICK };
const SIGNAL_COLOR = SERIES_COLORS[0];
const LOSS_COLOR = CHART_WARNING;

function Chart({ samples }: { samples: readonly LinkSample[] }) {
  const t = useTranslations("command.videoDiagnosis.history");
  const locale = useLocale();
  const points = useMemo(() => withGaps(samples), [samples]);
  const clock = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <>
      <div className="h-40 w-full" role="img" aria-label={t("title")}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 6, right: 0, bottom: 0, left: 0 }}>
            <XAxis
              type="number"
              dataKey="atMs"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(v: number) => clock.format(v)}
              tick={TICK}
              stroke={CHART_GRID}
              minTickGap={40}
            />
            <YAxis yAxisId="signal" domain={[-100, -20]} tick={TICK} stroke={CHART_GRID} width={36} />
            <YAxis
              yAxisId="loss"
              orientation="right"
              domain={[0, (max: number) => Math.max(10, Math.ceil(max))]}
              tick={TICK}
              stroke={CHART_GRID}
              width={32}
            />
            <Line
              yAxisId="signal"
              dataKey="rssiDbm"
              name={t("signal")}
              unit=" dBm"
              stroke={SIGNAL_COLOR}
              strokeWidth={1.5}
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              yAxisId="loss"
              dataKey="lossPercent"
              name={t("loss")}
              unit=" %"
              stroke={LOSS_COLOR}
              strokeWidth={1.5}
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Tooltip contentStyle={CHART_TOOLTIP_STYLE} labelFormatter={(v) => clock.format(Number(v))} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-text-tertiary">
        <span style={{ color: SIGNAL_COLOR }}>{t("signal")} (dBm)</span>
        <span style={{ color: LOSS_COLOR }}>{t("loss")} (%)</span>
        <span className="ml-auto">{t("lastSample", { time: clock.format(samples[samples.length - 1].atMs) })}</span>
      </div>
    </>
  );
}

export function LinkHistoryChart({ read, downlink }: {
  read: AgentRead<LinkSample[]>;
  /** Measured on the video coming down, not on the control link going up. */
  downlink: boolean;
}) {
  const t = useTranslations("command.videoDiagnosis.history");
  return (
    <section aria-label={t("title")}>
      <h3 className="text-xs font-medium text-text-primary">{t("title")}</h3>
      <p className="mb-1.5 text-2xs text-text-tertiary">{t(downlink ? "measuredDown" : "measuredUp")}</p>
      {read.state === "loading" && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-text-secondary">
          <Loader2 size={12} className="animate-spin" aria-hidden />
          {t("loading")}
        </p>
      )}
      {read.state === "noReach" && <ReadProblem failure={null} relayed={false} />}
      {read.state === "failed" && <ReadProblem failure={read.failure} relayed={false} />}
      {read.state === "ready" &&
        (read.value.length > 0 ? (
          <Chart samples={read.value} />
        ) : (
          <p className="text-xs text-text-secondary">{t("empty")}</p>
        ))}
    </section>
  );
}
