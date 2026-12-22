"use client";

/**
 * @module config/ConfigPage
 * @description One app settings page: the scroller, the page title with its
 * explanation behind an info icon, and the padding every page shares.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Page } from "@/components/ui/page";

export function ConfigPage({ titleKey, help, actions, children }: {
  /** The page's key under `configNav`, so its title matches its nav row. */
  titleKey: string;
  help?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("configNav");
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Page variant="wide" title={t(titleKey)} help={help} actions={actions}>{children}</Page>
    </div>
  );
}
