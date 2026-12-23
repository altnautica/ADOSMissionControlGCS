"use client";

/**
 * @module fc/inav/FeatureOffNotice
 * @description Says on a page that the part of iNav it sets up is switched off,
 * with the way to the switch. Nothing on other firmware.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useFcNavStore } from "@/components/fc/workbench/nav-store";
import { useLinkRead } from "@/hooks/use-link-read";
import { selectSelectedDrone, selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { hasFeature, isOn, type InavFeatureBit } from "./inav-features";

export function FeatureOffNotice({ bit }: { bit: InavFeatureBit }) {
  const t = useTranslations("fcTables");
  const protocol = useDroneManager(selectSelectedProtocol);
  const vehicle = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo) ?? null;
  const [off, setOff] = useState(false);
  useLinkRead(async ({ isCurrent }) => {
    // Without an answer nothing is claimed.
    const mask = await protocol?.facets.inav?.getFeatures().catch(() => undefined);
    if (isCurrent()) setOff(mask !== undefined && !isOn(mask, bit));
  });
  if (!off || !hasFeature(vehicle, bit)) return null;
  return (
    <div className="flex items-center gap-3 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
      <p className="min-w-0 flex-1">{t("featureOff", { name: t(`inavFeature.${bit}`) })}</p>
      <Button variant="secondary" size="sm" onClick={() => useFcNavStore.getState().open("inav-config")}>{t("openFeatures")}</Button>
    </div>
  );
}
