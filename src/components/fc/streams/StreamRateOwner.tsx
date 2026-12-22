"use client";

/**
 * @module fc/streams/StreamRateOwner
 * @description Whether Mission Control asks the vehicle for its own message
 * rates, or leaves the ones stored on the vehicle alone.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import { useSettingsStore } from "@/stores/settings-store";

export function StreamRateOwner() {
  const t = useTranslations("fcPanels.streamRateOwner");
  const managed = useSettingsStore((s) => s.gcsManagesTelemetryRates);
  const setManaged = useSettingsStore((s) => s.setGcsManagesTelemetryRates);
  return (
    <Card title={t("title")} help={t("help")} className="mb-3 h-auto">
      <Toggle label={t("managed")} checked={managed} onChange={setManaged} />
    </Card>
  );
}
