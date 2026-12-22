"use client";

/**
 * @module visor/SensorsTab
 * @description The rig's sensors as the node reports them live: one row per
 * rig sensor with its rate against the rate the rig expects, the age of its
 * last sample, its sync sigma and the source it arrives through; the sensor
 * hub and flight controller behind them; and the GNSS fix when a receiver is
 * fitted. A node without the sensor service says so instead of showing an
 * empty table.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Radar } from "lucide-react";
import { Page } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { NO_VALUE, StatRow } from "@/components/ui/stat";
import { LinkUpPlaceholder } from "@/components/shared/link-up/LinkUpPlaceholder";
import type { SensorsStatus } from "@/lib/api/agent/sensors";
import { cn } from "@/lib/utils";
import { useNodeSensors } from "./use-node-sensors";
import { LEVEL_TEXT, formatHz, gnssWithoutFix, rateLevel, sigmaMs } from "./sensor-format";
import { NodeEmptyState } from "../NodeEmptyState";
import { StaleChip } from "./StaleChip";

export interface SensorsTabProps {
  nodeDeviceId: string | null;
}

export function SensorsTab({ nodeDeviceId }: SensorsTabProps) {
  const t = useTranslations("visor.sensors");
  const { reachable, readings, error, staleAt } = useNodeSensors(nodeDeviceId);
  const sensors = readings?.sensors ?? null;
  const clockSigma = readings?.clock?.present ? sigmaMs(readings.clock.sigma_ns) : null;

  return (
    <Page
      variant="wide"
      title={t("title")}
      help={t("description")}
      actions={
        <span className="flex items-center gap-2 empty:hidden">
          <StaleChip readAt={staleAt.sensors} />
          {clockSigma !== null && (
            <span className="text-2xs text-text-tertiary">{t("clockSigma", { ms: clockSigma })}</span>
          )}
        </span>
      }
    >
      {!reachable ? (
        <LinkUpPlaceholder variant="loading" />
      ) : sensors === null ? (
        <p className="text-xs text-text-tertiary">{error ? t(`readFailed.${error}`) : t("loading")}</p>
      ) : !sensors.present ? (
        <NodeEmptyState icon={Radar} title={t("notFitted")} body={t("notFittedBody")} />
      ) : (
        <>
          <SourcesRow sensors={sensors} />
          <SensorTable sensors={sensors} />
          <GnssLine sensors={sensors} />
        </>
      )}
    </Page>
  );
}

function SourcesRow({ sensors }: { sensors: SensorsStatus }) {
  const t = useTranslations("visor.sensors");
  const { hub, fc } = sensors;
  return (
    <div className="grid gap-3 @min-[700px]:grid-cols-3">
      <Card title={t("rig")}>
        <StatRow label={t("rigId")} value={sensors.rig_id ?? t("none")} />
        <StatRow label={t("calibVersion")} value={sensors.calib_version ?? t("uncalibrated")} />
      </Card>
      <Card title={t("hub")}>
        {hub === null ? (
          <p className="text-xs text-text-tertiary">{t("hubNone")}</p>
        ) : (
          <>
            <StatRow text label={t("link")} value={hub.connected ? t("connected") : t("disconnected")} tone={hub.connected ? "default" : "error"} />
            <StatRow label={t("firmware")} value={hub.fw} />
            <StatRow label={t("board")} value={hub.board} />
            <StatRow label={t("transport")} value={hub.transport} />
            <StatRow
              label={t("errors")}
              value={t("errorCounts", { crc: hub.crc_errors, dropped: hub.dropped })}
              tone={hub.crc_errors + hub.dropped > 0 ? "warning" : "default"}
            />
          </>
        )}
      </Card>
      <Card title={t("fc")}>
        {fc === null ? (
          <p className="text-xs text-text-tertiary">{t("fcNone")}</p>
        ) : (
          <>
            <StatRow text label={t("link")} value={fc.connected ? t("connected") : t("disconnected")} tone={fc.connected ? "default" : "error"} />
            <StatRow label={t("autopilot")} value={fc.autopilot} />
            <StatRow label={t("highresImu")} value={fc.highres_imu ? t("yes") : t("no")} />
          </>
        )}
      </Card>
    </div>
  );
}

function SensorTable({ sensors }: { sensors: SensorsStatus }) {
  const t = useTranslations("visor.sensors");
  if (sensors.sensors.length === 0) {
    return <NodeEmptyState icon={Radar} title={t("noSensors")} body={t("noSensorsBody")} />;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-border-default bg-bg-secondary">
      <table className="w-full text-xs">
        <thead className="text-left text-2xs text-text-tertiary">
          <tr>
            {(["id", "kind", "role", "rate", "age", "sigma", "source"] as const).map((col) => (
              <th key={col} className="px-3 py-2 font-medium">
                {t(`col.${col}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono tabular-nums">
          {sensors.sensors.map((s) => {
            const sigma = sigmaMs(s.sigma_ns);
            return (
              <tr key={s.id} className="border-t border-border-default">
                <td className="px-3 py-1.5 text-text-primary">{s.id}</td>
                <td className="px-3 py-1.5 text-text-secondary">{s.kind}</td>
                <td className="px-3 py-1.5 text-text-secondary">{s.role || NO_VALUE}</td>
                {gnssWithoutFix(s, sensors.gnss) ? (
                  <td className={cn("px-3 py-1.5", LEVEL_TEXT.idle)}>{t("noFix")}</td>
                ) : (
                  <td className={cn("px-3 py-1.5", LEVEL_TEXT[rateLevel(s.rate_hz, s.expected_hz)])}>
                    {formatHz(s.rate_hz)}
                    {s.expected_hz !== null ? (
                      <span className="text-text-tertiary"> ({formatHz(s.expected_hz)})</span>
                    ) : null}
                  </td>
                )}
                <td className="px-3 py-1.5 text-text-secondary">
                  {s.age_ms === null ? NO_VALUE : t("ageMs", { ms: Math.round(s.age_ms) })}
                </td>
                <td className="px-3 py-1.5 text-text-secondary">{sigma ?? NO_VALUE}</td>
                <td className="px-3 py-1.5 text-text-secondary">{s.source}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function GnssLine({ sensors }: { sensors: SensorsStatus }) {
  const t = useTranslations("visor.sensors");
  const g = sensors.gnss;
  return (
    <p className="text-xs text-text-secondary">
      {g === null
        ? t("gnssNone")
        : t("gnssLine", { fix: g.fix, sats: g.sats, hdop: g.hdop.toFixed(1), rtk: g.rtk })}
    </p>
  );
}
