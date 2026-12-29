"use client";

/**
 * @module fc/sensors/SensorGraphsPage
 * @description The motion sensors, vibration and position estimate live, one
 * chart per axis that fills the page.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Pause, Play } from "lucide-react";
import { EkfStatusBars } from "@/components/indicators/EkfStatusBars";
import { VibrationGauges } from "@/components/indicators/VibrationGauges";
import { LiveChart, type LivePoint, type LiveSeries } from "@/components/shared/LiveChart";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { EmptyNote, OpenPage } from "@/components/fc/workbench/full-page";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { XYZ_COLORS } from "@/lib/theme/chart-palette";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { imuSampleFromMsp, imuSampleFromScaled, mspImuUnits, type ImuSample } from "./imu-samples";

/** All that Betaflight and iNav (MSP links) have: no vibration, no estimator. */
const MSP_SOURCES = ["gyro", "accel", "mag"] as const;
const SOURCES = [...MSP_SOURCES, "vibration", "ekf"] as const;
type Source = (typeof SOURCES)[number];
/** Sources drawn from the IMU stream, one chart per axis. */
const IMU = {
  gyro: { unit: "°/s", axes: { x: "xgyro", y: "ygyro", z: "zgyro" } },
  accel: { unit: "m/s²", axes: { x: "xacc", y: "yacc", z: "zacc" } },
  mag: { unit: "mG", axes: { x: "xmag", y: "ymag", z: "zmag" } },
} as const satisfies Record<string, { unit: string; axes: Record<string, keyof ImuSample> }>;
const AXES = ["x", "y", "z"] as const;
/** m/s²: where vibration starts to disturb the estimate, and where it spoils it. */
const VIBRATION_MARKS = [{ value: 30, tone: "warning" }, { value: 60, tone: "error" }] as const;

const WINDOWS_S = [5, 15, 30, 60];
const MAX_SAMPLES = 1200;
const REDRAW_MS = 100;
const RAD_TO_DEG = 180 / Math.PI;

export function SensorGraphsPage() {
  const t = useTranslations("fcLive");
  const tNav = useTranslations("fcNav");
  const protocol = useDroneManager(selectSelectedProtocol);
  const { supports } = useFirmwareCapabilities();
  const sources: readonly Source[] = protocol?.facets.msp ? MSP_SOURCES : SOURCES;
  const [picked, setSource] = useState<Source>("gyro");
  const source = sources.includes(picked) ? picked : "gyro";
  const [seconds, setSeconds] = useState(15);
  const [frozen, setFrozen] = useState(false);
  const [imu, setImu] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // One series per IMU (SCALED_IMU, _IMU2, _IMU3): each has its own bias, so
  // mixing them draws a saw-tooth that reads as vibration.
  const samples = useRef(new Map<number, ImuSample[]>());
  const mspFirmware = protocol?.facets.msp && protocol.getVehicleInfo()?.firmwareType;
  useEffect(() => {
    const byImu = new Map<number, ImuSample[]>();
    samples.current = byImu;
    const keep = (id: number, sample: ImuSample) => {
      const series = byImu.get(id) ?? [];
      byImu.set(id, series);
      series.push(sample);
      if (series.length > MAX_SAMPLES) series.splice(0, series.length - MAX_SAMPLES);
    };
    // MAVLink's RAW_IMU repeats the first scaled one, so only MSP links use the raw feed.
    if (mspFirmware) return protocol?.onRawImu?.((data) => keep(0, imuSampleFromMsp(data, mspFirmware)));
    return protocol?.onScaledImu?.((data) => keep(data.imu, imuSampleFromScaled(data)));
  }, [protocol, mspFirmware]);

  // Frozen keeps the moment drawn; samples go on arriving behind it.
  useEffect(() => {
    if (frozen) return;
    const timer = setInterval(() => setNow(Date.now()), REDRAW_MS);
    return () => clearInterval(timer);
  }, [frozen]);

  const { charts, imus } = useMemo((): { charts: LiveSeries[][]; imus: number[] } => {
    const from = now - seconds * 1000;
    const shown = <T,>(list: readonly T[], at: (sample: T) => number) => list.filter((s) => at(s) >= from && at(s) <= now);
    const found = [...samples.current.keys()].sort((a, b) => a - b);
    if (source === "ekf") return { charts: [], imus: [] };
    if (source === "vibration") {
      const readings = shown(useTelemetryStore.getState().vibration.toArray(), (s) => s.timestamp);
      const line = (axis: (typeof AXES)[number], key: "vibrationX" | "vibrationY" | "vibrationZ"): LiveSeries =>
        ({ label: axis.toUpperCase(), color: XYZ_COLORS[axis], data: readings.map((s) => ({ t: s.timestamp, v: s[key] })) });
      return { charts: readings.length < 2 ? [] : [[line("x", "vibrationX"), line("y", "vibrationY"), line("z", "vibrationZ")]], imus: [] };
    }
    const series = shown(samples.current.get(found.includes(imu) ? imu : found[0]) ?? [], (s) => s.timestamp);
    const { axes } = IMU[source];
    // A board without the sensor fills its fields with zeros; only a rate can really be zero on every axis.
    const measured = source === "gyro" || series.some((s) => AXES.some((axis) => s[axes[axis]] !== 0));
    if (series.length >= 2 && measured) {
      return {
        imus: found,
        charts: AXES.map((axis) => [{ label: axis.toUpperCase(), color: XYZ_COLORS[axis], data: series.map((s): LivePoint => ({ t: s.timestamp, v: s[axes[axis]] })) }]),
      };
    }
    // Without raw rates the attitude message still carries body rates, in
    // rad/s; a link that reports none (MSP) leaves them absent.
    const rates = source === "gyro" ? shown(useTelemetryStore.getState().attitude.toArray(), (s) => s.timestamp).filter((s) => s.rollSpeed !== undefined) : [];
    if (rates.length < 2) return { charts: [], imus: found };
    return {
      imus: found,
      charts: ([["x", "rollSpeed"], ["y", "pitchSpeed"], ["z", "yawSpeed"]] as const).map(([axis, key]) => [{
        label: axis.toUpperCase(), color: XYZ_COLORS[axis], data: rates.map((s): LivePoint => ({ t: s.timestamp, v: s[key] === undefined ? null : s[key] * RAD_TO_DEG })),
      }]),
    };
  }, [now, seconds, source, imu]);

  return (
    <FcPage
      readsOnly
      id="sensor-graphs"
      title={tNav("sensorGraphs")}
      help={t("sensorGraphsHelp")}
      actions={
        <>
          {imus.length > 1 && (
            <div className="w-28">
              <Select compact ariaLabel={t("whichImu")} value={String(imus.includes(imu) ? imu : imus[0])} options={imus.map((i) => ({ value: String(i), label: t("imuN", { n: i + 1 }) }))} onChange={(v) => setImu(Number(v))} />
            </div>
          )}
          <div className="w-24">
            <Select compact ariaLabel={t("window")} value={String(seconds)} options={WINDOWS_S.map((s) => ({ value: String(s), label: t("seconds", { s }) }))} onChange={(v) => setSeconds(Number(v))} />
          </div>
          <Button variant="ghost" size="sm" aria-pressed={frozen} icon={frozen ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />} onClick={() => setFrozen(!frozen)}>
            {frozen ? t("resume") : t("pause")}
          </Button>
        </>
      }
    >
      <div className="flex flex-1 flex-col gap-3">
        <SegmentedControl ariaLabel={t("whichSensor")} value={source} options={sources.map((value) => ({ value, label: t(`source.${value}`) }))} onChange={setSource} className="self-start" />
        {source === "ekf" ? (
          <Card title={t("source.ekf")} className="h-auto flex-1"><EkfStatusBars /></Card>
        ) : charts.length === 0 ? (
          <EmptyNote action={supports("supportsStreamRates") && <OpenPage id="stream-rates">{t("openRates")}</OpenPage>}>
            {t(`none.${source}`)}
          </EmptyNote>
        ) : (
          <>
            {charts.map((series) => (
              <div key={series[0].label} className="flex min-h-32 flex-1 flex-col rounded-lg border border-border-default bg-bg-secondary p-3">
                <LiveChart
                  series={series}
                  unit={source === "vibration" ? "m/s²" : (mspFirmware ? mspImuUnits(mspFirmware)[source] : undefined) ?? IMU[source].unit}
                  min={source === "vibration" ? 0 : undefined}
                  marks={source === "vibration" ? VIBRATION_MARKS : undefined}
                />
              </div>
            ))}
            {source === "vibration" && <Card title={t("vibrationNow")} className="h-auto"><VibrationGauges /></Card>}
          </>
        )}
      </div>
    </FcPage>
  );
}
