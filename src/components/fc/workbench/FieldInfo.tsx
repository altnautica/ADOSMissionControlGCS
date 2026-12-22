"use client";

/**
 * @module fc/workbench/FieldInfo
 * @description What the info icon of a field opens: the parameter's own name,
 * its description, range and default, whether it needs a reboot, and the
 * favourite star.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatRow } from "@/components/ui/stat";
import { loadParamDefaults } from "@/lib/protocol/param-defaults";
import { formatParamDisplayValue } from "@/lib/protocol/param-display";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { useSettingsStore } from "@/stores/settings-store";

/** Undefined while it is being read, null when the vehicle cannot say. */
function useDefault(name: string, metadata: ReadonlyMap<string, ParamMetadata>): number | null | undefined {
  const documented = metadata.get(name)?.defaultValue;
  const drone = useDroneManager(selectSelectedDrone);
  const [read, setRead] = useState<number | null>();
  useEffect(() => {
    if (documented !== undefined || !drone) return;
    let current = true;
    void loadParamDefaults(drone.protocol, drone.vehicleInfo.firmwareType, metadata)
      .then((defaults) => { if (current) setRead(defaults?.get(name) ?? null); });
    return () => { current = false; };
  }, [documented, drone, metadata, name]);
  return documented ?? read;
}

/** Mounted only while the tip is open, so a page never asks for defaults it does not show. */
export function FieldInfo({ name, metadata }: {
  /** The vehicle's own name for the parameter. */
  name: string;
  metadata: ReadonlyMap<string, ParamMetadata>;
}) {
  const t = useTranslations("fcWorkbench");
  const meta = metadata.get(name);
  const byDefault = useDefault(name, metadata);
  const favourite = useSettingsStore((s) => s.favoriteParams.includes(name));
  const toggleFavorite = useSettingsStore((s) => s.toggleFavorite);
  return (
    <div className="flex min-w-56 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-text-primary select-text">{name}</span>
        <Button
          variant="ghost"
          size="icon"
          aria-pressed={favourite}
          aria-label={t("favourite", { name })}
          title={t("favourite", { name })}
          onClick={() => toggleFavorite(name)}
        >
          <Star size={14} className={favourite ? "text-accent-primary" : undefined} fill={favourite ? "currentColor" : "none"} />
        </Button>
      </div>
      {meta?.description && <p>{meta.description}</p>}
      <div>
        {meta?.range && <StatRow label={t("range")} value={`${meta.range.min} – ${meta.range.max}`} unit={meta.units} />}
        <StatRow
          label={t("default")}
          value={byDefault === undefined ? "…" : byDefault === null ? null : formatParamDisplayValue(byDefault, meta)}
          text={byDefault === null}
        />
      </div>
      {meta?.rebootRequired && <p className="text-status-warning">{t("needsReboot")}</p>}
    </div>
  );
}
