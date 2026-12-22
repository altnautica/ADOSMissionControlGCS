"use client";

/**
 * @module ground-station/lora/LoraBeaconsTable
 * @description Position beacons the LoRa lane heard, newest first: node,
 * age, position, altitude, battery, flight mode, RSSI and SNR.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { MapPin } from "lucide-react";
import type { LoraBeacon } from "@/lib/api/ground-station-api";
import { Card } from "@/components/ui/card";
import { NO_VALUE } from "@/components/ui/stat";
import { reading } from "@/lib/reading";

interface LoraBeaconsTableProps {
  beacons: readonly LoraBeacon[];
  now: number;
}

export function LoraBeaconsTable({ beacons, now }: LoraBeaconsTableProps) {
  const t = useTranslations("groundStationLanes.lora.beacons");
  return (
    <Card title={t("title")} icon={MapPin}>
      {beacons.length === 0 ? (
        <p className="text-xs text-text-tertiary">{t("none")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-xs">
            <thead>
              <tr className="text-left text-2xs text-text-tertiary">
                <th className="px-2 py-1 font-medium">{t("node")}</th>
                <th className="px-2 py-1 font-medium">{t("age")}</th>
                <th className="px-2 py-1 font-medium">{t("position")}</th>
                <th className="px-2 py-1 text-right font-medium">{t("alt")}</th>
                <th className="px-2 py-1 text-right font-medium">{t("battery")}</th>
                <th className="px-2 py-1 font-medium">{t("mode")}</th>
                <th className="px-2 py-1 text-right font-medium">{t("rssi")}</th>
                <th className="px-2 py-1 text-right font-medium">{t("snr")}</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums text-text-primary">
              {beacons.map((b) => (
                <tr key={`${b.node_id}-${b.received_at_ms}`} className="border-t border-border-default">
                  <td className="px-2 py-1">{t("nodeId", { id: b.node_id })}</td>
                  <td className="px-2 py-1">
                    {t("ageValue", { s: Math.max(0, (now - b.received_at_ms) / 1000).toFixed(0) })}
                  </td>
                  <td className="px-2 py-1">{`${reading(b.lat_deg, "", 4) ?? NO_VALUE} ${reading(b.lon_deg, "", 4) ?? NO_VALUE}`}</td>
                  <td className="px-2 py-1 text-right">{reading(b.alt_m, "m") ?? NO_VALUE}</td>
                  <td className="px-2 py-1 text-right">{reading(b.battery_pct, "%") ?? NO_VALUE}</td>
                  <td className="px-2 py-1">{b.mode ?? NO_VALUE}</td>
                  <td className="px-2 py-1 text-right">{reading(b.rssi_dbm) ?? NO_VALUE}</td>
                  <td className="px-2 py-1 text-right">{reading(b.snr_db, "", 1) ?? NO_VALUE}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
