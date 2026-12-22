"use client";

/**
 * @module fc/pages/AircraftSetupPage
 * @description The agent-run setup wizards for this drone. They run on the
 * companion, so the page works while the FC link is down.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AirframeVisual } from "@/components/fc/visuals/AirframeVisual";
import { useVehicleParams } from "@/components/fc/workbench/use-vehicle-params";
import { AircraftSetupForDrone } from "@/components/drone-detail/AircraftSetupForDrone";
import { FcPage } from "@/components/fc/workbench/FcPage";
import type { FcPageProps } from "./index";

const NOT_READ: ReadonlyMap<string, number> = new Map();
const NOTHING_STAGED: ReadonlySet<string> = new Set();
const noEdit = () => {};

export function AircraftSetupPage({ droneId, droneName }: FcPageProps) {
  const t = useTranslations("fcNav");
  const tPage = useTranslations("fcPages");
  const { values } = useVehicleParams();
  return (
    <FcPage
      id="aircraft-setup"
      title={t("aircraftSetup")}
      help={tPage("aircraftSetupHelp")}
      visual={<AirframeVisual values={values ?? NOT_READ} dirty={NOTHING_STAGED} set={noEdit} />}
    >
      <AircraftSetupForDrone droneId={droneId} droneName={droneName} />
    </FcPage>
  );
}
