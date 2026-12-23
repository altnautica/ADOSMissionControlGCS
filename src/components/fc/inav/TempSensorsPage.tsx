"use client";

/**
 * @module fc/inav/TempSensorsPage
 * @description iNav's temperature sensors: the name and alarm range of each, and what
 * it reads now. The board finds the probes and gives them their slots itself.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FcPage, FcGroups } from "@/components/fc/workbench/FcPage";
import { NumberCell, Row, replaceAt } from "@/components/fc/workbench/controls";
import { accepted, countRows, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { useLiveRead } from "@/components/fc/workbench/use-live-read";
import { clamp01 } from "@/components/fc/visuals/live";
import { StatRow } from "@/components/ui/stat";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavTempSensorConfigEntry } from "@/lib/protocol/types/inav";


const EMPTY: INavTempSensorConfigEntry[] = [];
const TYPES: Record<number, string> = { 1: "LM75", 2: "DS18B20" };
/** The scale every bar is drawn on, in °C. */
const LOW = -20;
const HIGH = 120;

const read = (protocol: DroneProtocol) => inavOf(protocol).getTempSensorConfigs();
// The table is written whole: the slots this page leaves out go back as they were read.
const write = async (protocol: DroneProtocol, draft: INavTempSensorConfigEntry[]) => accepted(await inavOf(protocol).setTempSensorConfigs(draft));
/** What the firmware takes: characters of a name, and an alarm in °C. */
const NAME_LENGTH = 4;
const ALARM = { min: -55, max: 125 };
/** The range of the alarm, unless both ends are 0. */
const crossed = (s: INavTempSensorConfigEntry) => s.type !== 0 && s.alarmMin >= s.alarmMax && (s.alarmMin !== 0 || s.alarmMax !== 0);
const at = (celsius: number) => clamp01((celsius - LOW) / (HIGH - LOW)) * 100;
const address = (bytes: readonly number[]) => bytes.map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(":");

export function TempSensorsPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<INavTempSensorConfigEntry[]>({
    id: "inav-temp-sensors", initial: EMPTY, read, write, count: countRows,
    problem: (all) => {
      const wrong = all.findIndex(crossed);
      return wrong < 0 ? null : t("alarmCrossed", { n: wrong + 1 });
    },
  });
  const change = (index: number, patch: Partial<INavTempSensorConfigEntry>) => setDraft((d) => replaceAt(d, index, patch));
  const readings = useLiveRead((protocol) => inavOf(protocol).getTemperatures());
  const sensors = draft.flatMap((sensor, index) => (sensor.type === 0 ? [] : [{ ...sensor, index }]));
  return (
    <FcPage id="inav-temp-sensors" title={tPage("temperature")} help={tPage("temperatureHelp")} {...page}>
      {sensors.length === 0 ? (
        <Card state={hasLoaded ? "empty" : "loading"} emptyText={t("noTemperatureSensors")} />
      ) : (
        <FcGroups count={sensors.length}>
          {sensors.map((sensor) => {
            // Tenths of a degree; null while the sensor gives no valid value.
            const now = readings?.[sensor.index] ?? null;
            const celsius = now === null ? null : now / 10;
            const [min, max] = [sensor.alarmMin / 10, sensor.alarmMax / 10];
            const alarm = celsius !== null && max > min && (celsius < min || celsius > max);
            return (
              <Card key={sensor.index} title={sensor.label || t("sensor", { n: sensor.index + 1 })} className="h-auto">
                <p className={`font-mono text-2xl font-semibold ${alarm ? "text-status-error" : celsius === null ? "text-text-tertiary" : "text-text-primary"}`}>
                  {celsius === null ? "—" : `${celsius.toFixed(1)} °C`}
                </p>
                <div className="relative my-3 h-3 rounded-full bg-bg-tertiary" role="img" aria-label={t("alarmRange", { min, max })}>
                  <span className="absolute inset-y-0 rounded-full bg-status-success/40" style={{ left: `${at(min)}%`, right: `${100 - at(max)}%` }} />
                  {celsius !== null && <span className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-text-primary" style={{ left: `${at(celsius)}%` }} />}
                </div>
                <Row label={t("sensorName")} help={t("sensorNameHelp")} changed={sensor.label !== saved[sensor.index]?.label}>
                  <Input aria-label={t("sensorNameOf", { n: sensor.index + 1 })} value={sensor.label} maxLength={NAME_LENGTH} disabled={page.loading}
                    onChange={(e) => change(sensor.index, { label: e.target.value.replace(/[^\x20-\x7e]/g, "").toUpperCase() })} />
                </Row>
                {([["alarmMin", "alarmBelow"], ["alarmMax", "alarmAbove"]] as const).map(([key, label]) => (
                  <Row key={key} label={t(label)} changed={sensor[key] !== saved[sensor.index]?.[key]}>
                    <NumberCell label={`${t(label)} ${sensor.index + 1}`} value={sensor[key]} scale={0.1} step={1} {...ALARM} unit="°C" disabled={page.loading} onChange={(v) => change(sensor.index, { [key]: v })} />
                  </Row>
                ))}
                {crossed(sensor) && <p className="text-xs text-status-warning">{t("alarmCrossed", { n: sensor.index + 1 })}</p>}
                <StatRow label={t("sensorType")} value={TYPES[sensor.type] ?? String(sensor.type)} />
                <StatRow label={t("address")} value={address(sensor.address)} />
              </Card>
            );
          })}
        </FcGroups>
      )}
    </FcPage>
  );
}
