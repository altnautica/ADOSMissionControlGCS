"use client";

/**
 * @module layout/SettingsReadBanner
 * @description Shown when the saved settings could not be read. The app then
 * runs on its defaults and saves no settings, so the stored ones stay as they
 * are; a read that works brings them back and closes this.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSettingsStore } from "@/stores/settings-store";
import { ShellBanner } from "./ShellBanner";

export function SettingsReadBanner() {
  const t = useTranslations("common.settingsReadBanner");
  const failed = useSettingsStore((s) => s._readFailed);
  const [reading, setReading] = useState(false);
  if (!failed) return null;

  const tryAgain = async () => {
    setReading(true);
    await useSettingsStore.persist.rehydrate();
    setReading(false);
  };

  return (
    <ShellBanner
      tone="error"
      icon={<AlertTriangle size={14} />}
      actions={
        <Button variant="secondary" size="sm" loading={reading} onClick={() => void tryAgain()}>
          {t("tryAgain")}
        </Button>
      }
    >
      {t("message")}
    </ShellBanner>
  );
}
