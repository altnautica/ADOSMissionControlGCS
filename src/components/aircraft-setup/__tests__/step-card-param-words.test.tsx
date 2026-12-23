/**
 * What a setup step writes reads as on the configuration pages: the setting's
 * own words and option names, with the parameter name beside them.
 *
 * @license GPL-3.0-only
 */

import { afterEach, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { render, screen } from "@testing-library/react";

import messages from "../../../../locales/en.json";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { rerunStep } from "@/lib/fc-setup/client";
import { demoSetupTransport, resetDemoSetup } from "@/mock/mock-fc-setup";
import { StepCard } from "../StepCard";

const metadata = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/hooks/use-param-metadata", () => ({
  useParamMetadataMap: () => metadata as Map<string, ParamMetadata>,
  useReportedFirmware: () => ({ firmwareType: "ardupilot-copter" }),
}));

afterEach(() => resetDemoSetup());

it("names each written parameter and its values in words", async () => {
  metadata.set("FS_GCS_TIMEOUT", { name: "FS_GCS_TIMEOUT", humanName: "GCS Failsafe Timeout", description: "", units: "s" });
  metadata.set("FS_THR_ENABLE", { name: "FS_THR_ENABLE", humanName: "Throttle Failsafe Enable", description: "", values: new Map([[0, "Disabled"], [4, "SmartRTL or RTL"], [5, "SmartRTL or Land"]]) });
  const step = await rerunStep(demoSetupTransport("words-test"), "ground", "ados_profile");
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <StepCard step={step} busy={false} error={null} onAction={() => {}} />
    </NextIntlClientProvider>,
  );
  const row = (name: string) => {
    const term = screen.getByText(name).closest("dt")!;
    return [term.firstElementChild!.textContent, term.nextElementSibling!.textContent];
  };
  expect(row("MAV_GCS_SYSID")).toEqual(["Ground station ID", "255 → 1"]);
  expect(row("FS_GCS_TIMEOUT")).toEqual(["GCS failsafe timeout", "5 s → 3 s"]);
  expect(row("FS_THR_ENABLE")).toEqual(["Throttle failsafe enable", "Disabled → SmartRTL or Land"]);
});
