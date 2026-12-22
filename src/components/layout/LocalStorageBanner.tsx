/**
 * @module layout/LocalStorageBanner
 * @description Dismissible warning banner that alerts users their data is
 * browser-only. Appears after the 3rd mission save and offers a backup.
 * Re-shows 30 days after a dismiss. Dismiss state persists in IndexedDB via
 * settings-store.
 * @license GPL-3.0-only
 */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { AlertTriangle, Download } from "lucide-react";
import { ShellBanner } from "./ShellBanner";
import { useSettingsStore } from "@/stores/settings-store";

export function LocalStorageBanner() {
  const t = useTranslations("common");
  const saveCount = useSettingsStore((s) => s.saveCount);
  const bannerDismissed = useSettingsStore((s) => s.bannerDismissed);
  const bannerDismissedAt = useSettingsStore((s) => s.bannerDismissedAt);
  const dismissBanner = useSettingsStore((s) => s.dismissBanner);
  const [localDismissed, setLocalDismissed] = useState(false);

  // Don't show until 3rd save
  if (saveCount < 3) return null;

  // Don't show if dismissed (but re-show after 30 days)
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  if (bannerDismissed && bannerDismissedAt && Date.now() - bannerDismissedAt < thirtyDays) return null;

  // Don't show if locally dismissed this session
  if (localDismissed) return null;

  function handleDismiss() {
    setLocalDismissed(true);
    dismissBanner();
  }

  return (
    <ShellBanner
      tone="warning"
      icon={<AlertTriangle size={14} />}
      onDismiss={handleDismiss}
      dismissLabel={t("close")}
      actions={
        <Link href="/config/data" className="flex items-center gap-1 text-accent-primary hover:underline focus-ring">
          <Download size={12} aria-hidden />
          {t("localStorageBanner.backUpNow")}
        </Link>
      }
    >
      {t("localStorageBanner.warning")}
    </ShellBanner>
  );
}
