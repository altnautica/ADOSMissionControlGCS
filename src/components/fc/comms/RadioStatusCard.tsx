"use client";

/**
 * @module fc/comms/RadioStatusCard
 * @description The last RADIO_STATUS from the telemetry radio, in numbers.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { deviceLevel, rssiPercent } from "../receiver/rssi";

export function RadioStatusCard() {
  const t = useTranslations("fcPanels.radioStatus");
  const radio = useFreshTelemetry("radio");
  const share = (value: number) => {
    const percent = rssiPercent(value);
    return percent === null ? null : Math.round(percent);
  };
  return (
    <Card title={t("title")} help={t("help")} state={radio ? "ready" : "empty"} emptyText={t("none")} className="mb-3 h-auto" bodyClassName="@container">
      {radio && (
        <div className="grid gap-x-8 @min-[480px]:grid-cols-2 @min-[900px]:grid-cols-4">
          <StatRow label={t("signalHere")} value={share(radio.rssi)} unit="%" />
          <StatRow label={t("signalVehicle")} value={share(radio.remrssi)} unit="%" />
          <StatRow label={t("noiseHere")} value={deviceLevel(radio.noise)} />
          <StatRow label={t("noiseVehicle")} value={deviceLevel(radio.remnoise)} />
          <StatRow label={t("buffer")} value={radio.txbuf} unit="%" />
          <StatRow label={t("errors")} value={radio.rxerrors} />
          <StatRow label={t("repaired")} value={radio.fixed} />
        </div>
      )}
    </Card>
  );
}
