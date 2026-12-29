"use client";

/**
 * @module diagnostics/RingBufferPanel
 * @description How much history each telemetry channel is holding.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { LIST_BOX, LIST_TABLE } from "@/components/fc/workbench/full-page";
import { Meter } from "@/components/ui/meter";
import { useDiagnosticsStore, type RingBufferInfo } from "@/stores/diagnostics-store";
import { useTelemetryStore } from "@/stores/telemetry-store";

/** Collect ring buffer utilization from the telemetry store + diagnostics store */
function collectRingBufferInfo(): RingBufferInfo[] {
  const tel = useTelemetryStore.getState();
  const diag = useDiagnosticsStore.getState();

  const buffers: { name: string; buf: { length: number; capacity: number } }[] = [
    { name: "attitude", buf: tel.attitude },
    { name: "position", buf: tel.position },
    { name: "battery", buf: tel.battery },
    { name: "gps", buf: tel.gps },
    { name: "gps2", buf: tel.gps2 },
    { name: "vfr", buf: tel.vfr },
    { name: "rc", buf: tel.rc },
    { name: "sysStatus", buf: tel.sysStatus },
    { name: "radio", buf: tel.radio },
    { name: "ekf", buf: tel.ekf },
    { name: "vibration", buf: tel.vibration },
    { name: "servoOutput", buf: tel.servoOutput },
    { name: "wind", buf: tel.wind },
    { name: "terrain", buf: tel.terrain },
    { name: "localPosition", buf: tel.localPosition },
    { name: "debug", buf: tel.debug },
    { name: "gimbal", buf: tel.gimbal },
    { name: "obstacle", buf: tel.obstacle },
    { name: "scaledImu", buf: tel.scaledImu },
    { name: "homePosition", buf: tel.homePosition },
    { name: "powerStatus", buf: tel.powerStatus },
    { name: "distanceSensor", buf: tel.distanceSensor },
    { name: "fenceStatus", buf: tel.fenceStatus },
    { name: "estimatorStatus", buf: tel.estimatorStatus },
    { name: "cameraTrigger", buf: tel.cameraTrigger },
    { name: "navController", buf: tel.navController },
    { name: "diag:messageLog", buf: diag.messageLog },
    { name: "diag:eventTimeline", buf: diag.eventTimeline },
  ];

  return buffers.map((b) => ({
    name: b.name,
    capacity: b.buf.capacity,
    length: b.buf.length,
    fillPct: b.buf.capacity > 0 ? Math.round((b.buf.length / b.buf.capacity) * 100) : 0,
  }));
}

export function RingBufferPanel() {
  const t = useTranslations("fcLive");
  const ringBufferInfo = useDiagnosticsStore((s) => s.ringBufferInfo);
  const updateRingBufferInfo = useDiagnosticsStore((s) => s.updateRingBufferInfo);

  // Refresh every 2s
  useEffect(() => {
    const update = () => updateRingBufferInfo(collectRingBufferInfo());
    update();
    const interval = setInterval(update, 2000);
    return () => clearInterval(interval);
  }, [updateRingBufferInfo]);

  // Fullest first. A full buffer is normal: it holds the newest samples and
  // drops the oldest, so none of these is coloured as a fault.
  const sorted = [...ringBufferInfo].sort((a, b) => b.fillPct - a.fillPct);
  return (
    <div className={LIST_BOX}>
      <table className={LIST_TABLE}>
        <thead><tr><th>{t("buffer")}</th><th className="text-right! whitespace-nowrap">{t("held")}</th><th className="text-right! whitespace-nowrap">{t("room")}</th><th className="w-1/2">{t("fill")}</th></tr></thead>
        <tbody>
          {sorted.map(({ name, length, capacity, fillPct }) => (
            <tr key={name}>
              <td className="text-text-primary">{name}</td>
              <td className="text-right font-mono tabular-nums text-text-primary">{length}</td>
              <td className="text-right font-mono tabular-nums text-text-tertiary">{capacity}</td>
              <td><Meter bare label={name} badWhen="none" value={fillPct} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
