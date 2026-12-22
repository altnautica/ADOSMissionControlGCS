"use client";

/**
 * @module fc/inav/TempSensorsPage
 * @description iNav's temperature sensors: what each is, its alarm range and what it
 * reads now.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { FcPage, FcGroups } from "@/components/fc/workbench/FcPage";
import { inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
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
// The firmware takes these from its command line only.
const write = async () => undefined;
const count = () => 0;
const at = (celsius: number) => clamp01((celsius - LOW) / (HIGH - LOW)) * 100;
const address = (bytes: readonly number[]) => bytes.map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(":");

export function TempSensorsPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const { draft, hasLoaded, page } = useDraftPage<INavTempSensorConfigEntry[]>({ id: "inav-temp-sensors", initial: EMPTY, read, write, count });
  const readings = useLiveRead((protocol) => inavOf(protocol).getTemperatures());
  const sensors = draft.flatMap((sensor, index) => (sensor.type === 0 ? [] : [{ ...sensor, index }]));
  return (
    <FcPage id="inav-temp-sensors" title={tPage("temperature")} help={tPage("temperatureHelp")} loading={page.loading} error={page.error} onRefresh={page.onRefresh}>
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
                <StatRow label={t("alarmBelow")} value={min.toFixed(1)} unit="°C" />
                <StatRow label={t("alarmAbove")} value={max.toFixed(1)} unit="°C" />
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
