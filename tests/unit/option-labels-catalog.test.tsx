/**
 * Every option list wrapped with `useOptionLabels` has each label (and
 * description) in the English `optionLabels` catalog, and a translated
 * catalog changes what the mapper renders.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import messages from "../../locales/en.json";
import { optionLabelKey, useOptionLabels } from "@/lib/i18n/option-labels";
import { BF_SERIAL_FUNCTIONS, BF_SERIAL_FUNCTIONS_EXTENDED } from "@/components/fc/msp/bf-ports";
import { ACCEL_STEPS, AIRSPEED_STEPS, BARO_STEPS, COMPASSMOT_STEPS, COMPASS_STEPS, ESC_CAL_STEPS, GYRO_STEPS, LEVEL_STEPS } from "@/components/fc/calibration/calibration-types";
import { PX4_BAUD_OPTIONS } from "@/components/fc/comms/ports-constants";
import { FIRMWARE_STACKS, VEHICLE_TYPES } from "@/components/fc/firmware/firmware-constants";
import { MNT_MODE_OPTIONS, MNT_TYPE_OPTIONS } from "@/components/fc/gimbal/gimbal-constants";
import { TIMER_OUTPUT_MODE_OPTIONS } from "@/components/fc/inav/inav-output-mapping";

const LISTS: Record<string, readonly { label?: string; description?: string }[]> = {
  ACCEL_STEPS,
  AIRSPEED_STEPS,
  BARO_STEPS,
  BF_SERIAL_FUNCTIONS,
  BF_SERIAL_FUNCTIONS_EXTENDED,
  COMPASSMOT_STEPS,
  COMPASS_STEPS,
  ESC_CAL_STEPS,
  FIRMWARE_STACKS,
  GYRO_STEPS,
  LEVEL_STEPS,
  MNT_MODE_OPTIONS,
  MNT_TYPE_OPTIONS,
  PX4_BAUD_OPTIONS,
  TIMER_OUTPUT_MODE_OPTIONS,
  VEHICLE_TYPES,
};

describe("option label catalog", () => {
  it("has every wrapped label and description in English", () => {
    const catalog = (messages as Record<string, unknown>).optionLabels as Record<string, string>;
    const missing: string[] = [];
    for (const [name, list] of Object.entries(LISTS)) {
      for (const o of list) {
        if (typeof o.label !== "string") {
          missing.push(`${name}: entry without a label`);
          continue;
        }
        if (catalog?.[optionLabelKey(o.label)] !== o.label) missing.push(o.label);
        if (typeof o.description === "string" && catalog?.[optionLabelKey(o.description)] !== o.description) missing.push(o.description);
      }
    }
    expect(missing).toEqual([]);
  });

  it("swaps labels for the active locale's text", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <NextIntlClientProvider locale="de" messages={{ optionLabels: { [optionLabelKey("Auto")]: "Automatisch" } }}>
        {children}
      </NextIntlClientProvider>
    );
    const { result } = renderHook(() => useOptionLabels(), { wrapper });
    expect(result.current([{ value: 0, label: "Auto" }])[0].label).toBe("Automatisch");
  });
});
