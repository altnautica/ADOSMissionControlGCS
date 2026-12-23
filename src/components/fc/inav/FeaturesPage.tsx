"use client";

/**
 * @module fc/inav/FeaturesPage
 * @description The parts of iNav that can be switched off: a switch per bit of
 * its feature mask. Bits the page does not name are written back as they were.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import type { DroneProtocol } from "@/lib/protocol/types";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { INAV_FEATURE_GROUPS, hasFeature, isOn } from "./inav-features";

const BITS = Array.from({ length: 32 }, (_, bit) => bit);

const read = (protocol: DroneProtocol) => inavOf(protocol).getFeatures();
const count = (draft: number, saved: number) => BITS.filter((bit) => isOn(draft ^ saved, bit)).length;

export function FeaturesPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const vehicle = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo) ?? null;
  // The board sets its features up when it starts.
  const write = useCallback(async (protocol: DroneProtocol, draft: number) => {
    accepted(await inavOf(protocol).setFeatures(draft));
    noteRestartNeeded(protocol, tPage("features"));
  }, [tPage]);
  const { draft, setDraft, hasLoaded, page } = useDraftPage<number>({ id: "inav-config", initial: 0, read, write, count });
  return (
    <FcPage id="inav-config" title={tPage("features")} help={tPage("featuresHelp")} {...page}>
      <FcGroups count={INAV_FEATURE_GROUPS.length}>
        {INAV_FEATURE_GROUPS.map(({ id, bits }) => (
          <Card key={id} title={t(`inavFeatures.${id}`)} state={hasLoaded ? "ready" : "loading"} className="h-auto">
            {bits.filter((bit) => hasFeature(vehicle, bit)).map((bit) => (
              <Toggle key={bit} label={t(`inavFeature.${bit}`)} checked={isOn(draft, bit)} disabled={page.loading} className="min-h-9 justify-between"
                onChange={() => setDraft((mask) => (mask ^ (1 << bit)) >>> 0)} />
            ))}
          </Card>
        ))}
      </FcGroups>
    </FcPage>
  );
}
