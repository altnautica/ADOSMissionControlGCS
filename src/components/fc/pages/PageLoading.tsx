"use client";

import { useTranslations } from "next-intl";

export function PageLoading() {
  const t = useTranslations("fcNav");
  return (
    <div className="flex h-32 flex-1 items-center justify-center text-xs text-text-tertiary">{t("loadingPanel")}</div>
  );
}
