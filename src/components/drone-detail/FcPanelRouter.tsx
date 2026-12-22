"use client";

/**
 * @module FcPanelRouter
 * @description Renders the open configuration page, or nothing for a page
 * this vehicle does not have.
 * @license GPL-3.0-only
 */

import type { FcPageEntry, FcPageProps } from "@/components/fc/pages";

export function FcPanelRouter({ entry, ...props }: FcPageProps & { entry: FcPageEntry | undefined }) {
  if (!entry) return null;
  const Page = entry.component;
  return <Page {...props} />;
}
