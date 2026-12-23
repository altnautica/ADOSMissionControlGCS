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
import { useFavouriteParams } from "@/hooks/use-favourite-params";
import { loadParamDefaults } from "@/lib/protocol/param-defaults";
import { formatParamDisplayValue, formatParamNumber } from "@/lib/protocol/param-display";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { getListedNames } from "@/stores/param-list-cache";
import { bindParam } from "./resolve-page";
import { shownNumber, type PageField } from "./use-page-fields";

/** Undefined while it is being read, null when the vehicle cannot say. */
function useDefault(name: string, metadata: ReadonlyMap<string, ParamMetadata>): number | null | undefined {
  const documented = metadata.get(name)?.defaultValue;
  const drone = useDroneManager(selectSelectedDrone);
  const [read, setRead] = useState<number | null>();
  // The vehicle answers by its own spelling, in its own unit.
  const { name: spelled, perCurrent } = bindParam(name, getListedNames(drone?.protocol ?? null));
  useEffect(() => {
    if (documented !== undefined || !drone) return;
    let current = true;
    void loadParamDefaults(drone.protocol, drone.vehicleInfo.firmwareType, metadata)
      .then((defaults) => {
        if (!current) return;
        const value = defaults?.get(spelled);
        setRead(value === undefined ? null : value / perCurrent);
      });
    return () => { current = false; };
  }, [documented, drone, metadata, spelled, perCurrent]);
  return documented ?? read;
}

/** Mounted only while the tip is open, so a page never asks for defaults it does not show. */
export function FieldInfo({ name, metadata, field }: {
  /** The vehicle's own name for the parameter. */
  name: string;
  metadata: ReadonlyMap<string, ParamMetadata>;
  /** The row it explains: its range and default are then in the unit the row shows. */
  field?: PageField;
}) {
  const t = useTranslations("fcWorkbench");
  const meta = metadata.get(name);
  const byDefault = useDefault(name, metadata);
  const { isFavourite, toggle } = useFavouriteParams();
  const favourite = isFavourite(name);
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
          onClick={() => toggle(name)}
        >
          <Star size={14} className={favourite ? "text-accent-primary" : undefined} fill={favourite ? "currentColor" : "none"} />
        </Button>
      </div>
      {meta?.description && <p>{meta.description}</p>}
      <div>
        {meta?.range && (field
          ? <StatRow label={t("range")} value={`${formatParamNumber(field.shown(meta.range.min))} – ${shownNumber(field, meta.range.max)}`} />
          : <StatRow label={t("range")} value={`${formatParamNumber(meta.range.min)} – ${formatParamNumber(meta.range.max)}`} unit={meta.units} />)}
        <StatRow
          label={t("default")}
          value={byDefault === undefined ? "…" : byDefault === null ? null : field ? field.format(byDefault) : formatParamDisplayValue(byDefault, meta)}
          text={byDefault === null}
        />
      </div>
      {meta?.rebootRequired && <p className="text-status-warning">{t("needsReboot")}</p>}
    </div>
  );
}
