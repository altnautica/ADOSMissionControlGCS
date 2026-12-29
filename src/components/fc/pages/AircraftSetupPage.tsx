"use client";

/**
 * @module fc/pages/AircraftSetupPage
 * @description The agent-run setup wizards for this drone. They run on the
 * companion, so the page works while the FC link is down.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AircraftSetupForDrone } from "@/components/drone-detail/AircraftSetupForDrone";
import { FcPage } from "@/components/fc/workbench/FcPage";
import type { FcPageProps } from "./index";

export function AircraftSetupPage({ droneId, droneName }: FcPageProps) {
  const t = useTranslations("fcNav");
  const tPage = useTranslations("fcPages");
  return (
    <FcPage id="aircraft-setup" title={t("aircraftSetup")} help={tPage("aircraftSetupHelp")}>
      <AircraftSetupForDrone droneId={droneId} droneName={droneName} />
    </FcPage>
  );
}
