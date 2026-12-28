"use client";

/**
 * @module command/settings/FleetPolicySection
 * @description How a ground station shares its hotspots between the drones of
 * its fleet: what every drone streams while nobody is focused on it, how many
 * may be in focus at once, and how busy a hotspot gets before the station
 * lowers its drones. The two limits leave a gap, or the station would lower and
 * raise the same drones in turn.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { Card } from "@/components/ui/card";
import { TIER_LABEL } from "@/lib/video/tier-label";
import { ConfigNumberField, ConfigSelectField } from "./ConfigFields";

const BUSY_HIGH = "fleet.policy.busy_high_pct";
const BUSY_LOW = "fleet.policy.busy_low_pct";

/** Full quality is what focus gives, so it is not a choice here. */
const GRID_TIERS = ["grid", "low", "thumb"] as const;

export function FleetPolicySection() {
  const t = useTranslations("nodeSettings.fleetPolicy");
  const tVideo = useTranslations("fleetVideo");
  return (
    <CardPairs>
      <Card title={t("qualityTitle")}>
        <ConfigSelectField
          configKey="fleet.policy.grid_tier"
          label={t("gridTierLabel")}
          help={t("gridTierHint")}
          options={GRID_TIERS.map((value) => ({ value, label: tVideo(TIER_LABEL[value]) }))}
        />
        <ConfigNumberField configKey="fleet.policy.max_focus" label={t("maxFocusLabel")} help={t("maxFocusHint")} />
      </Card>
      <Card title={t("busyTitle")} help={t("busyHelp")}>
        <ConfigNumberField
          configKey={BUSY_HIGH}
          label={t("busyHighLabel")}
          help={t("busyHighHint")}
          unit="%"
          rule={(high, read) => (high <= Number(read(BUSY_LOW) || 0) ? t("busyCrossed") : null)}
        />
        <ConfigNumberField
          configKey={BUSY_LOW}
          label={t("busyLowLabel")}
          help={t("busyLowHint")}
          unit="%"
          rule={(low, read) => (low >= Number(read(BUSY_HIGH) || Infinity) ? t("busyCrossed") : null)}
        />
      </Card>
    </CardPairs>
  );
}
