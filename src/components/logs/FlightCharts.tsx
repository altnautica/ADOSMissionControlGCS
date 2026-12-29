"use client";

/**
 * @module logs/FlightCharts
 * @description Height, climb, battery, vibration and stick inputs from the
 * telemetry kept since the link came up, one card each.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { LiveChart, type LiveSeries } from "@/components/shared/LiveChart";
import { Card } from "@/components/ui/card";
import { stickChannels } from "@/components/fc/visuals/SticksVisual";
import { useVehicle } from "@/components/fc/visuals/use-vehicle";
import { useVehicleParams } from "@/components/fc/workbench/use-vehicle-params";
import { useRingStamp } from "@/hooks/use-telemetry-latest";
import { SERIES_COLORS, XYZ_COLORS } from "@/lib/theme/chart-palette";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { useTelemetryStore } from "@/stores/telemetry-store";

/** m/s²: where vibration starts to disturb the estimate, and where it spoils it. */
const VIBRATION_MARKS = [{ value: 30, tone: "warning" }, { value: 60, tone: "error" }] as const;
const STICKS = ["roll", "pitch", "throttle", "yaw"] as const;

export function FlightCharts() {
  const t = useTranslations("fcLive");
  const position = useTelemetryStore((s) => s.position);
  const vfr = useTelemetryStore((s) => s.vfr);
  const battery = useTelemetryStore((s) => s.battery);
  const vibration = useTelemetryStore((s) => s.vibration);
  const rc = useTelemetryStore((s) => s.rc);
  // The rings mutate in place; each stamp is what changes with a new sample.
  const positionAt = useRingStamp("position");
  const vfrAt = useRingStamp("vfr");
  const batteryAt = useRingStamp("battery");
  const vibrationAt = useRingStamp("vibration");
  const rcAt = useRingStamp("rc");
  const { firmware } = useVehicle();
  // Betaflight and iNav (MSP links) send no vibration levels.
  const msp = useDroneManager(selectSelectedProtocol)?.facets.msp;
  const { values: params } = useVehicleParams();

  const height = useMemo((): LiveSeries[] => {
    void positionAt;
    return [{ label: t("height"), color: SERIES_COLORS[0], data: position.toArray().map((p) => ({ t: p.timestamp, v: p.relativeAlt ?? null })) }];
  }, [position, positionAt, t]);
  const climb = useMemo((): LiveSeries[] => {
    void positionAt;
    void vfrAt;
    // An MSP position carries no vertical speed; its climb comes with the height.
    const data = position.latest()?.climbRate !== undefined
      ? position.toArray().map((p) => ({ t: p.timestamp, v: p.climbRate ?? null }))
      : vfr.toArray().map((s) => ({ t: s.timestamp, v: s.climb ?? null }));
    return [{ label: t("climb"), color: SERIES_COLORS[1], data }];
  }, [position, positionAt, vfr, vfrAt, t]);
  const [voltage, current] = useMemo((): LiveSeries[][] => {
    void batteryAt;
    const all = battery.toArray();
    return [
      [{ label: t("voltage"), color: SERIES_COLORS[2], data: all.map((b) => ({ t: b.timestamp, v: b.voltage })) }],
      [{ label: t("current"), color: SERIES_COLORS[3], data: all.map((b) => ({ t: b.timestamp, v: b.current ?? null })) }],
    ];
  }, [battery, batteryAt, t]);
  const shaking = useMemo((): LiveSeries[] => {
    void vibrationAt;
    const all = vibration.toArray();
    return [
      { label: "X", color: XYZ_COLORS.x, data: all.map((v) => ({ t: v.timestamp, v: v.vibrationX })) },
      { label: "Y", color: XYZ_COLORS.y, data: all.map((v) => ({ t: v.timestamp, v: v.vibrationY })) },
      { label: "Z", color: XYZ_COLORS.z, data: all.map((v) => ({ t: v.timestamp, v: v.vibrationZ })) },
    ];
  }, [vibration, vibrationAt]);
  const sticks = useMemo((): LiveSeries[] => {
    void rcAt;
    const all = rc.toArray();
    // Which channel is which stick is the vehicle's to say.
    const channel = stickChannels({ get: (name) => params?.get(name), has: (name) => params?.has(name) ?? false }, firmware);
    // A channel the receiver did not report is a gap, not a centred stick.
    return STICKS.map((stick, i) => ({ label: t(`stick.${stick}`), color: SERIES_COLORS[i], data: all.map((r) => ({ t: r.timestamp, v: r.channels[channel[stick] - 1] ?? null })) }));
  }, [rc, rcAt, params, firmware, t]);

  return (
    <>
      <Card title={t("height")}><LiveChart series={height} unit="m" /></Card>
      <Card title={t("climb")}><LiveChart series={climb} unit="m/s" marks={[{ value: 0 }]} /></Card>
      <Card title={t("battery")}>
        <LiveChart series={voltage} unit="V" />
        <LiveChart series={current} unit="A" className="mt-2" />
      </Card>
      {!msp && <Card title={t("source.vibration")}><LiveChart series={shaking} unit="m/s²" min={0} marks={VIBRATION_MARKS} /></Card>}
      <Card title={t("sticks")}><LiveChart series={sticks} unit="µs" digits={0} min={1000} max={2000} marks={[{ value: 1500 }]} /></Card>
    </>
  );
}
