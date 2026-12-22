/**
 * @module INavPortsPage
 * @description iNav serial ports over MSP2_COMMON_SERIAL_CONFIG.
 * @license GPL-3.0-only
 */

"use client";

import { useTranslations } from "next-intl";
import { MspPortsPanel } from "../betaflight/MspPortsPanel";
import { INAV_BAUD_RATES, INAV_SERIAL_FUNCTIONS, INAV_SERIAL_FUNCTIONS_EXTENDED } from "./inav-ports-constants";

export function INavPortsPage() {
  const tr = useTranslations("fcPanels.iNavPortsPage");
  return (
    <MspPortsPanel
      panelId="inav-ports"
      subtitle={tr("subtitle")}
      functions={INAV_SERIAL_FUNCTIONS}
      extendedFunctions={INAV_SERIAL_FUNCTIONS_EXTENDED}
      baudRates={INAV_BAUD_RATES}
    />
  );
}
