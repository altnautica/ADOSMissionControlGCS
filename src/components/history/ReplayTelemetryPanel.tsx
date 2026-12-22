/**
 * @module ReplayTelemetryPanel
 * @description Compact telemetry readout panel for flight replay.
 * Subscribes to telemetry-store directly (player dispatches to same stores).
 * @license GPL-3.0-only
 */
"use client";

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { StatRow } from "@/components/ui/stat";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { useTelemetryVersion } from "@/hooks/use-telemetry-latest";
import { formatDecimal } from "@/lib/i18n/format";
import { knownRemainingPct } from "@/lib/battery";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-border-default px-3 py-2 last:border-b-0">
      <h3 className="text-xs font-medium text-text-primary">{title}</h3>
      {children}
    </section>
  );
}

/**
 * MAVLink GPS_FIX_TYPE -> its `indicators.gpsFix.*` key. Fix type 1 and the
 * 7/8 STATIC/PPP tail have no entry and read as "no fix".
 */
const FIX_KEYS: Record<number, string> = {
  0: "noGps",
  2: "fix2d",
  3: "fix3d",
  4: "dgps",
  5: "rtkFloat",
  6: "rtk",
};

export function ReplayTelemetryPanel() {
  const t = useTranslations("history.replayTelemetryPanel");
  const tFix = useTranslations("indicators.gpsFix");
  const locale = useLocale();
  const fmt = useUnitFormat();
  // The rings are mutated in place, so the buffer references never change;
  // the telemetry version is what moves on every replayed push.
  useTelemetryVersion();
  const pos = useTelemetryStore((s) => s.position).latest();
  const att = useTelemetryStore((s) => s.attitude).latest();
  const bat = useTelemetryStore((s) => s.battery).latest();
  const gps = useTelemetryStore((s) => s.gps).latest();
  const vfr = useTelemetryStore((s) => s.vfr).latest();

  /** One decimal and a unit, or undefined when the reading is absent. */
  const reading = (value: number | undefined, unit = "", digits = 1) =>
    value === undefined || !Number.isFinite(value) ? undefined : `${formatDecimal(value, digits, locale)}${unit}`;

  return (
    <div className="w-60 shrink-0 overflow-y-auto border-l border-border-default bg-bg-secondary">
      <Section title={t("position")}>
        <StatRow label={t("altitude")} value={fmt.altitude(pos?.relativeAlt)} />
        <StatRow label={t("speed")} value={fmt.speed(pos?.groundSpeed)} />
        <StatRow label={t("climb")} value={fmt.speed(pos?.climbRate)} />
        <StatRow label={t("heading")} value={reading(pos?.heading, "°", 0)} />
      </Section>
      <Section title={t("attitude")}>
        <StatRow label={t("roll")} value={reading(att?.roll, "°")} />
        <StatRow label={t("pitch")} value={reading(att?.pitch, "°")} />
        <StatRow label={t("yaw")} value={reading(att?.yaw, "°")} />
        <StatRow label={t("throttle")} value={reading(vfr?.throttle, "%", 0)} />
      </Section>
      <Section title={t("battery")}>
        <StatRow label={t("remaining")} value={reading(knownRemainingPct(bat?.remaining) ?? undefined, "%", 0)} />
        <StatRow label={t("voltage")} value={reading(bat?.voltage, " V")} />
        <StatRow label={t("current")} value={reading(bat?.current, " A")} />
      </Section>
      <Section title="GPS">
        <StatRow text label={t("fix")} value={gps ? tFix(FIX_KEYS[gps.fixType] ?? "noFix") : undefined} />
        <StatRow label={t("satellites")} value={gps?.satellites} />
        <StatRow label="HDOP" value={reading(gps?.hdop)} />
      </Section>
    </div>
  );
}
