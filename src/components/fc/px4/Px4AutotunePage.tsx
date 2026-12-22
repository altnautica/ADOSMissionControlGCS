"use client";

/**
 * @module fc/px4/Px4AutotunePage
 * @description On a drone whose agent runs the setup engine, autotune is that
 * engine's step and the pilot holds position through it. On a direct link the
 * page is the parameters that start the tune.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AgentSetupStep } from "@/components/fc/calibration/AgentSetupStep";
import { px4AutotunePage } from "@/components/fc/pages/px4-autotune";
import { ResponseVisual } from "@/components/fc/visuals/ResponseVisual";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { FcWorkbenchPage } from "@/components/fc/workbench/FcWorkbenchPage";
import { findStep, useAgentFcSetup } from "@/lib/fc-setup/use-fc-setup";
import { useDroneManager } from "@/stores/drone-manager";

const NO_VALUES = { get: () => undefined, has: () => false };
const NOTHING_STAGED: ReadonlySet<string> = new Set();

export function Px4AutotunePage() {
  const t = useTranslations("fcPages");
  const setup = useAgentFcSetup(useDroneManager((s) => s.selectedDroneId));
  if (!setup || !findStep(setup.status, "air", "autotune")) return <FcWorkbenchPage spec={px4AutotunePage} />;
  return (
    <FcPage
      id={px4AutotunePage.id}
      title={t(px4AutotunePage.title)}
      help={t(px4AutotunePage.help)}
      visual={<ResponseVisual values={NO_VALUES} dirty={NOTHING_STAGED} set={() => {}} />}
    >
      <AgentSetupStep setup={setup} wizard="air" step="autotune">{null}</AgentSetupStep>
    </FcPage>
  );
}
