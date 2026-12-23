"use client";

/**
 * @module fc/msp/MoreSettings
 * @description Names the settings that belong to a page and that no message
 * carries, with the way to the page that reads them through the command line.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useFcNavStore } from "@/components/fc/workbench/nav-store";

export function MoreSettings({ names, page }: { names: readonly string[]; page: "bf-settings" | "inav-settings" }) {
  const t = useTranslations("fcTables");
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border border-border-default px-3 py-2 text-xs text-text-secondary">
      <p className="min-w-48 flex-1">
        {t("moreInAllSettings")} <span className="font-mono text-text-tertiary select-text">{names.join(", ")}</span>
      </p>
      <Button variant="secondary" size="sm" onClick={() => useFcNavStore.getState().open(page)}>{t("openAllSettings")}</Button>
    </div>
  );
}
