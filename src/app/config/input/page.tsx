"use client";

/**
 * @module InputDevicesPage
 * @description Settings › Input devices: the ground station's controllers, the
 * controller plugged into this computer with its tuning, what each control
 * does, and the cockpit's skill bindings.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { ConfigPage } from "@/components/config/ConfigPage";
import { ControlsSettings } from "@/components/config/ControlsSettings";
import { GroundStationControllers } from "@/components/config/GroundStationControllers";
import { SkillBindingsSection } from "@/components/config/SkillBindingsSection";
import { ControllersSection } from "@/components/hardware/ControllersSection";
import { registerBuiltins } from "@/lib/skills";

export default function InputDevicesPage() {
  const t = useTranslations("appPages.configInput");

  // The bindings section resolves skill labels from the registry; register the
  // built-ins so the labels render even though this page is outside the cockpit
  // shell. Idempotent.
  useEffect(() => {
    registerBuiltins();
  }, []);

  return (
    <ConfigPage titleKey="inputDevices" help={<><p>{t("gameControllersJoysticksAndHOTAS")}</p><p className="mt-1.5">{t("browserControllersOnlyFeedSticks")}</p></>}>
      <CardPairs>
        <GroundStationControllers />
      </CardPairs>
      <CardPairs>
        <ControllersSection />
      </CardPairs>
      <ControlsSettings />
      <SkillBindingsSection />
    </ConfigPage>
  );
}
