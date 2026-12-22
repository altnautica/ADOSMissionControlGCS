"use client";

/**
 * @module command/system/PluginHardwarePanels
 * @description The fleet `hardware.tab` slot on the System and Peripherals
 * tabs: panels contributed by a plugin installed here or on any paired node.
 * The slot decides whether anything contributes; the heading shows only above
 * a mounted panel.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Puzzle } from "lucide-react";
import { FleetPluginSlot } from "@/components/plugins/FleetPluginSlot";

export function PluginHardwarePanels() {
  const t = useTranslations("plugins");
  return (
    <section className="hidden flex-col gap-2 has-[iframe]:flex">
      <h2 className="flex items-center gap-2 text-ui font-medium text-text-primary">
        <Puzzle size={14} className="text-text-tertiary" aria-hidden />
        {t("hardwarePanelsHeading")}
      </h2>
      <FleetPluginSlot
        name="hardware.tab"
        className="space-y-3"
        iframeClassName="h-64 w-full rounded-lg border border-border-default bg-bg-secondary"
      />
    </section>
  );
}
