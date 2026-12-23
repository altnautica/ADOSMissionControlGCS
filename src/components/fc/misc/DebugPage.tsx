"use client";

/**
 * @module fc/misc/DebugPage
 * @description Named values the flight controller and its scripts send, as a
 * table or as charts over time.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useReducer, useState } from "react";
import { useTranslations } from "next-intl";
import { Download, Trash2 } from "lucide-react";
import { LiveChart } from "@/components/shared/LiveChart";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { EmptyNote, FillPage, LIST_BOX, LIST_TABLE, OpenPage } from "@/components/fc/workbench/full-page";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { useTelemetryVersion } from "@/hooks/use-telemetry-latest";
import { useClockTick } from "@/lib/agent/freshness";
import { isFresh } from "@/lib/telemetry/freshness";
import { SERIES_COLORS } from "@/lib/theme/chart-palette";
import { cn } from "@/lib/utils";
import { useDroneManager } from "@/stores/drone-manager";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { DebugChannels, saveDebugCsv } from "./debug-channels";

const MAX_CHARTS = 4;

const shown = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(4));

/** Seconds since a value arrived, and whether it is still current. */
function ageOf(at: number): { age: number; fresh: boolean } {
  const now = Date.now();
  return { age: (now - at) / 1000, fresh: isFresh(at, now) };
}

export function DebugPage() {
  const t = useTranslations("fcLive");
  const tNav = useTranslations("fcNav");
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const { supports } = useFirmwareCapabilities();
  // Every telemetry push bumps the version, however full the rings are; the
  // 1 Hz tick keeps the ages counting when messages stop.
  const telemetryVersion = useTelemetryVersion();
  useClockTick();

  const [view, setView] = useState<"table" | "charts">("table");
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [channels] = useState(() => new DebugChannels());
  const [revision, bumpRevision] = useReducer((n: number) => n + 1, 0);

  // A newly selected drone starts from an empty table.
  useEffect(() => {
    channels.reset();
    setPicked([]);
    bumpRevision();
  }, [droneId, channels]);

  useEffect(() => {
    const s = useTelemetryStore.getState();
    const added = [
      channels.drain("debug", s.debug, (e) => e.timestamp, (e) => ({ key: e.type === "debug" ? `DEBUG[${e.name}]` : e.name, type: e.type, value: e.value })),
      channels.drain("flowQuality", s.flowQuality, (e) => e.ts, (e) => ({ key: "Flow Quality", type: "int", value: e.value })),
      channels.drain("flowDistance", s.flowDistance, (e) => e.ts, (e) => ({ key: "Flow Distance", type: "float", value: e.value })),
      channels.drain("vioQuality", s.vioQuality, (e) => e.ts, (e) => ({ key: "VIO Quality", type: "float", value: e.value })),
    ];
    if (added.includes(true)) bumpRevision();
  }, [telemetryVersion, droneId, channels]);

  const values = useMemo(() => {
    void revision; // the channels mutate in place; the revision is the trigger
    return [...channels.values.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [channels, revision]);
  const charts = useMemo(() => {
    void revision;
    return picked.map((key, i) => [{ label: key, color: SERIES_COLORS[i], data: channels.historyOf(key) }]);
  }, [channels, revision, picked]);

  const empty = values.length === 0;
  const toggle = (key: string) =>
    setPicked((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key].slice(0, MAX_CHARTS)));

  return (
    <FcPage
      readsOnly
      id="debug"
      title={tNav("debugPanel")}
      help={t("debugHelp")}
      actions={
        <>
          <SegmentedControl ariaLabel={t("view")} value={view} options={[{ value: "table", label: t("table") }, { value: "charts", label: t("charts") }]} onChange={setView} />
          <Button variant="ghost" size="icon" aria-label={t("saveCsv")} title={t("saveCsv")} disabled={empty} onClick={() => saveDebugCsv(channels)}><Download size={14} aria-hidden /></Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("clear")}
            title={t("clear")}
            disabled={empty}
            onClick={() => {
              channels.clear();
              setPicked([]);
              bumpRevision();
            }}
          >
            <Trash2 size={14} aria-hidden />
          </Button>
        </>
      }
    >
      {empty ? (
        <EmptyNote action={supports("supportsMavlinkInspector") && <OpenPage id="mavlink">{t("openInspector")}</OpenPage>}>{t("noDebug")}</EmptyNote>
      ) : view === "table" ? (
        <FillPage>
          <div className={LIST_BOX}>
            <table className={LIST_TABLE}>
              <thead>
                <tr><th>{t("name")}</th><th className="text-right!">{t("value")}</th><th>{t("type")}</th><th className="text-right!">{t("lastUpdate")}</th></tr>
              </thead>
              <tbody>
                {values.map(({ name, value, type, lastUpdate }) => {
                  const { age, fresh } = ageOf(lastUpdate);
                  return (
                    <tr key={name}>
                      <td className="text-text-primary">{name}</td>
                      <td className="text-right font-mono tabular-nums text-text-primary">{shown(value)}</td>
                      <td className="text-text-tertiary">{type}</td>
                      <td className={cn("text-right font-mono tabular-nums", fresh ? "text-text-tertiary" : "text-status-warning")}>
                        {age < 0.1 ? t("now") : `${age.toFixed(1)}s`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </FillPage>
      ) : (
        <div className="flex flex-1 flex-col gap-3">
          <div role="group" aria-label={t("pickValues", { count: MAX_CHARTS })} className="flex flex-wrap gap-1.5">
            {values.map(({ name }) => {
              const on = picked.includes(name);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  disabled={!on && picked.length >= MAX_CHARTS}
                  onClick={() => toggle(name)}
                  className={cn(
                    "h-7 cursor-pointer rounded-md px-2 text-xs transition-colors duration-press focus-ring disabled:cursor-not-allowed disabled:opacity-50",
                    on ? "bg-accent-primary text-accent-foreground" : "bg-bg-tertiary text-text-secondary hover:text-text-primary",
                  )}
                >
                  {name}
                </button>
              );
            })}
          </div>
          {charts.length === 0 && <EmptyNote>{t("pickValues", { count: MAX_CHARTS })}</EmptyNote>}
          {charts.map((series) => (
            <div key={series[0].label} className="flex min-h-32 flex-1 flex-col rounded-lg border border-border-default bg-bg-secondary p-3">
              <LiveChart series={series} digits={3} />
            </div>
          ))}
        </div>
      )}
    </FcPage>
  );
}
