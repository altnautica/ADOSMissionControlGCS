"use client";

/**
 * Settings -> Extensions -> Preview settings: how the settings panel of an
 * extension will look, from its manifest and locale file. Nothing is
 * installed or written.
 */

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";

import { SettingsPreview } from "@/components/plugins/preview/SettingsPreview";
import { Page } from "@/components/ui/page";

export default function SettingsPreviewPage() {
  const t = useTranslations("plugins");
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Page
        variant="wide"
        title={t("preview.title")}
        help={t("preview.help")}
        actions={
          <Link
            href="/config/plugins"
            className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-ui text-text-secondary hover:bg-bg-tertiary hover:text-text-primary"
          >
            <ArrowLeft size={14} aria-hidden /> {t("detail.back")}
          </Link>
        }
      >
        <SettingsPreview />
      </Page>
    </div>
  );
}
