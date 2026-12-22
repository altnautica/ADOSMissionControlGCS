"use client";

/**
 * @module fc/pages/FcSourcePage
 * @description Where the companion finds the flight controller. It writes the
 * agent's own configuration, so it works while the FC link is down.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { FcSourcePicker } from "@/components/command/shared/FcSourcePicker";
import { FcPage } from "@/components/fc/workbench/FcPage";
import type { FcPageProps } from "./index";

export function FcSourcePage({ nodeDeviceId }: FcPageProps) {
  const t = useTranslations("fcNav");
  return (
    <FcPage id="fc-source" title={t("fcSource")}>
      <FcSourcePicker nodeDeviceId={nodeDeviceId} />
    </FcPage>
  );
}
