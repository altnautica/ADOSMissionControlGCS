"use client";

/**
 * @module visor/VisorReadingCards
 * @description The Visor Overview's reading cards: battery, capture storage,
 * session clock, rig summary and the last capture session. Each card states
 * plainly when its service is not fitted or not yet read; none invents a
 * value.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { BatteryHealth } from "@/lib/agent/agent-api.generated";
import type {
  CaptureSessionSummary,
  ClockStatus,
  SensorsStatus,
  StorageStatus,
} from "@/lib/api/agent/sensors";
import { formatDurationSeconds } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { StaleChip } from "./StaleChip";
import {
  LEVEL_TEXT,
  formatBinaryBytes,
  formatHz,
  gnssWithoutFix,
  rateLevel,
  sigmaMs,
} from "./sensor-format";

/** `undefined` = not read yet; the card says so rather than "absent". */
type Reading<T> = T | null | undefined;

function Muted({ children }: { children: string }) {
  return <p className="text-xs text-text-tertiary">{children}</p>;
}

export function BatteryCard({ battery, staleAt }: { battery: Reading<BatteryHealth>; staleAt?: number }) {
  const t = useTranslations("visor.overview");
  const pack = battery?.enabled ? battery.packs[0] : undefined;
  return (
    <Card title={t("battery")} trailing={<StaleChip readAt={staleAt} />}>
      {battery === undefined || battery === null ? (
        <Muted>{t("notRead")}</Muted>
      ) : !pack ? (
        <Muted>{t("batteryNone")}</Muted>
      ) : (
        <>
          <StatRow
            label={t("charge")}
            value={pack.remaining_pct === null ? null : Math.round(pack.remaining_pct)}
            unit="%"
          />
          <StatRow
            label={t("voltage")}
            value={pack.voltage_v?.toFixed(1)}
            unit="V"
          />
          <StatRow
            label={t("toReserve")}
            value={
              pack.prediction.eta_s === null || battery.stale || pack.stale
                ? null
                : formatDurationSeconds(pack.prediction.eta_s)
            }
          />
        </>
      )}
    </Card>
  );
}

export function StorageCard({ storage, staleAt }: { storage: Reading<StorageStatus>; staleAt?: number }) {
  const t = useTranslations("visor.overview");
  const vol = storage?.volumes.find((v) => v.is_capture) ?? storage?.volumes[0];
  const cap = storage?.capture ?? null;
  const level = cap ? ({ ok: "ok", near_full: "warn", full: "bad" } as const)[cap.state] : undefined;
  return (
    <Card
      title={t("storage")}
      trailing={
        <>
          <StaleChip readAt={staleAt} />
          {cap && level ? (
            <span className={cn("text-2xs font-medium", LEVEL_TEXT[level])}>
              {t(`storageState.${cap.state}`)}
            </span>
          ) : null}
        </>
      }
    >
      {!storage ? (
        <Muted>{t("notRead")}</Muted>
      ) : !storage.present || !vol ? (
        <Muted>{t("storageNone")}</Muted>
      ) : (
        <>
          <StatRow
            label={t("free")}
            value={t("freeOf", { free: formatBinaryBytes(vol.free_bytes), total: formatBinaryBytes(vol.total_bytes) })}
          />
          {cap && (
            <>
              <StatRow label={t("budget")} value={cap.budget_pct} unit="%" />
              <StatRow
                label={t("sessions")}
                value={t("sessionsUploaded", { uploaded: cap.uploaded, total: cap.sessions })}
              />
            </>
          )}
        </>
      )}
    </Card>
  );
}

export function ClockCard({ clock, staleAt }: { clock: Reading<ClockStatus>; staleAt?: number }) {
  const t = useTranslations("visor.overview");
  const sigma = clock?.present ? sigmaMs(clock.sigma_ns) : null;
  return (
    <Card
      title={t("clock")}
      trailing={
        <>
          <StaleChip readAt={staleAt} />
          {clock?.present ? (
            <span
              className={cn(
                "text-2xs font-medium",
                clock.locked ? "text-status-success" : "text-status-warning",
              )}
            >
              {clock.locked ? t("locked") : t("unlocked")}
            </span>
          ) : null}
        </>
      }
    >
      {!clock ? (
        <Muted>{t("notRead")}</Muted>
      ) : !clock.present ? (
        <Muted>{t("clockNone")}</Muted>
      ) : (
        <>
          <StatRow label={t("timebase")} value={clock.timebase} />
          <StatRow label={t("sigma")} value={sigma === null ? t("unmeasured") : `${sigma} ms`} tone={sigma === null ? "muted" : "default"} />
          <div className="flex flex-wrap gap-1 pt-1">
            {clock.sources.map((s) => (
              <span
                key={s.id}
                className={cn(
                  "rounded border border-border-default px-1.5 py-0.5 font-mono text-2xs",
                  s.locked ? "text-status-success" : "text-text-tertiary",
                )}
              >
                {s.id}
              </span>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

export function RigCard({ sensors, staleAt }: { sensors: Reading<SensorsStatus>; staleAt?: number }) {
  const t = useTranslations("visor.overview");
  return (
    <Card
      title={t("rig")}
      trailing={
        <>
          <StaleChip readAt={staleAt} />
          {sensors?.present ? (
            <span className="font-mono text-2xs text-text-tertiary">
              {sensors.rig_id ?? "-"} · {sensors.calib_version ?? t("uncalibrated")}
            </span>
          ) : null}
        </>
      }
    >
      {!sensors ? (
        <Muted>{t("notRead")}</Muted>
      ) : !sensors.present ? (
        <Muted>{t("rigNone")}</Muted>
      ) : sensors.sensors.length === 0 ? (
        <Muted>{t("rigEmpty")}</Muted>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs">
          {sensors.sensors.map((s) => (
            <span key={s.id} className="text-text-secondary">
              {s.id} <span className="text-text-tertiary">{s.role}</span>{" "}
              {gnssWithoutFix(s, sensors.gnss) ? (
                <span className={LEVEL_TEXT.idle}>{t("noFix")}</span>
              ) : (
                <span className={LEVEL_TEXT[rateLevel(s.rate_hz, s.expected_hz)]}>
                  {formatHz(s.rate_hz)} Hz
                </span>
              )}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}

export function LastSessionCard({
  sessions,
  staleAt,
}: {
  sessions: Reading<CaptureSessionSummary[]>;
  staleAt?: number;
}) {
  const t = useTranslations("visor.overview");
  const last = sessions?.[0];
  return (
    <Card title={t("lastSession")} trailing={<StaleChip readAt={staleAt} />}>
      {sessions === undefined ? (
        <Muted>{t("notRead")}</Muted>
      ) : sessions === null ? (
        <Muted>{t("captureNotInstalled")}</Muted>
      ) : !last ? (
        <Muted>{t("noSessions")}</Muted>
      ) : (
        <>
          <p className="truncate font-mono text-xs text-text-primary">{last.session_id}</p>
          <StatRow
            label={t("length")}
            value={`${formatDurationSeconds(last.duration_s)} · ${formatBinaryBytes(last.size_bytes)}`}
          />
          <StatRow
            label={t("rooms")}
            value={t("roomsFloors", { rooms: last.rooms.length, floors: last.floors.join(", ") || "-" })}
          />
          <StatRow
            label={t("upload")}
            value={t(`uploadState.${last.upload.state}`)}
            tone={last.upload.state === "failed" ? "error" : "default"}
          />
        </>
      )}
    </Card>
  );
}
