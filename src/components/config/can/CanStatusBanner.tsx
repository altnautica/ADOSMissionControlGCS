"use client";

/**
 * @module CanStatusBanner
 * @description Compact horizontal status strip for the CAN Config page.
 *
 * Shows the currently selected drone, CAN1 / CAN2 bitrates (best-effort
 * from the cached drone params), the live SLCAN session state from the
 * SLCAN mode store (with `CAN_SLCAN_CPORT` shown only as the configured
 * route), the count of online DroneCAN nodes re-evaluated every second,
 * and the bus fps from the bus store. Both are counted by the DroneCAN
 * session alone, so without one they are unknown, not zero.
 *
 * Everything is read-only here. The banner is purely an at-a-glance
 * surface — knobs live in their respective sections.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useDroneManager } from "@/stores/drone-manager";
import { useDroneCanNodeStore } from "@/stores/dronecan/node-store";
import { useDroneCanBusStore } from "@/stores/dronecan/bus-store";
import { useSlcanModeStore } from "@/stores/slcan-mode-store";
import { useClockTick } from "@/lib/agent/freshness";
import type { FcValues } from "@/components/fc/workbench/page-spec";

/** In the unit of the speed field below it. */
function formatBitrate(value: number | undefined): string {
  return value && value > 0 ? `${value / 1_000} kbit/s` : "—";
}

export function CanStatusBanner({ values, sessionOpen }: { values: FcValues; sessionOpen: boolean }) {
  const t = useTranslations("canConfig.banner");

  const selectedDrone = useDroneManager((s) => s.getSelectedDrone());
  // Online is time-based (last heard within a window), so the count must be
  // re-evaluated against the clock, not only when the node map changes.
  // The selector below re-runs on every render, including each clock tick.
  useClockTick();
  const onlineNodes = useDroneCanNodeStore((s) => {
    void s._version;
    return s.getOnlineCount();
  });
  const fps = useDroneCanBusStore((s) => s.counters.fps);
  const slcanState = useSlcanModeStore((s) => s.state);

  const can1Bitrate = values.get("CAN_P1_BITRATE");
  const can2Bitrate = values.get("CAN_P2_BITRATE");
  const slcanCport = values.get("CAN_SLCAN_CPORT") ?? 0;
  const slcanActive = slcanState === "SLCAN_ACTIVE";

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border-default bg-bg-secondary px-3 py-2 text-xs">
      <div className="flex items-center gap-2">
        <span className={`w-2 h-2 rounded-full ${selectedDrone ? "bg-status-success" : "bg-text-tertiary"}`} />
        <span className="text-text-tertiary">{t("drone")}</span>
        <span className="text-text-primary font-medium">{selectedDrone ? selectedDrone.name : "—"}</span>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-text-tertiary">CAN1 {t("bitrate")}</span>
        <span className="text-text-primary font-mono">{formatBitrate(can1Bitrate)}</span>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-text-tertiary">CAN2 {t("bitrate")}</span>
        <span className="text-text-primary font-mono">{formatBitrate(can2Bitrate)}</span>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-text-tertiary">SLCAN</span>
        <span className={slcanActive ? "text-status-warning font-medium" : "text-text-secondary"}>
          {slcanActive ? t("slcanActive") : t("slcanInactive")}
        </span>
        {slcanCport > 0 && (
          <span className="text-text-tertiary">{t("slcanRoute", { port: slcanCport })}</span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <span className="text-text-tertiary">{t("nodes")}</span>
        <span className="text-text-primary font-mono">{sessionOpen ? onlineNodes : "—"}</span>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-text-tertiary">{t("fps")}</span>
        <span className="text-text-primary font-mono">{sessionOpen ? fps : "—"}</span>
      </div>
    </div>
  );
}
