/**
 * @module BfPortsPanel
 * @description Betaflight serial ports. Prefers the 32-bit
 * MSP2_COMMON_SERIAL_CONFIG, which carries the function bits above 15, and
 * falls back to the legacy U16 MSP_CF_SERIAL_CONFIG.
 * @license GPL-3.0-only
 */

"use client";

import { useTranslations } from "next-intl";
import { BF_BAUD_RATES, BF_SERIAL_FUNCTIONS, BF_SERIAL_FUNCTIONS_EXTENDED } from "./bf-ports-constants";
import { MspPortsPanel } from "./MspPortsPanel";

export function BfPortsPanel() {
  const tr = useTranslations("fcPanels.bfPortsPanel");
  return (
    <MspPortsPanel
      panelId="bf-ports"
      subtitle={tr("betaflightPerUARTFunctionAnd")}
      functions={BF_SERIAL_FUNCTIONS}
      extendedFunctions={BF_SERIAL_FUNCTIONS_EXTENDED}
      baudRates={BF_BAUD_RATES}
    />
  );
}
