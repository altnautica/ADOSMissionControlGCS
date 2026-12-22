"use client";

/**
 * @module shared/use-config-page-commands
 * @description The selected drone's configuration pages for the command
 * palette. The page registry loads the first time the palette searches, so it
 * stays out of the shell every route carries.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { LucideIcon } from "lucide-react";
import { useFcNavStore } from "@/components/fc/workbench/nav-store";
import { useGateVehicle } from "@/components/fc/workbench/use-vehicle-params";
import { useUiStore } from "@/stores/ui-store";

export interface ConfigPageCommand {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Point the drone's Setup tab at the page; it shows once that tab is open. */
  open: () => void;
}

type Registry = typeof import("@/components/fc/pages");

const NONE: ConfigPageCommand[] = [];

export function useConfigPageCommands(wanted: boolean): ConfigPageCommand[] {
  const t = useTranslations("fcNav");
  const vehicle = useGateVehicle();
  const [registry, setRegistry] = useState<Registry | null>(null);
  useEffect(() => {
    if (!wanted || registry) return;
    let current = true;
    void import("@/components/fc/pages").then((loaded) => { if (current) setRegistry(loaded); });
    return () => { current = false; };
  }, [wanted, registry]);
  if (!wanted || !registry) return NONE;
  return registry.visiblePages(vehicle).map(({ id, labelKey, icon }) => ({
    id,
    label: t(labelKey),
    icon,
    open: () => {
      useFcNavStore.getState().open(id);
      useUiStore.getState().setPendingDetailTab("configure");
    },
  }));
}
