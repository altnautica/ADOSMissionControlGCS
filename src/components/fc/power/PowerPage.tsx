"use client";

/**
 * @module fc/power/PowerPage
 * @description The power page, with a picker for the battery it shows where
 * the vehicle can watch more than one. The settings search picks the battery
 * of the setting it was asked for.
 * @license GPL-3.0-only
 */

import { createContext, useContext, useEffect, useEffectEvent, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AP_BATTERIES, batteryOf } from "@/components/fc/pages/ap-batteries";
import { powerPageFor } from "@/components/fc/pages/power";
import { BatteryVisual } from "@/components/fc/visuals/BatteryVisual";
import { FcWorkbenchPage } from "@/components/fc/workbench/FcWorkbenchPage";
import { useFcNavStore } from "@/components/fc/workbench/nav-store";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";
import { useVehicleParams } from "@/components/fc/workbench/use-vehicle-params";
import { Select } from "@/components/ui/select";
import { guardLeave } from "@/stores/dirty-panels-store";

const BatteryChoice = createContext<{ battery: string; pick: (battery: string) => void }>({ battery: AP_BATTERIES[0], pick: () => {} });

export function PowerPage() {
  const [battery, pick] = useState(AP_BATTERIES[0]);
  const focus = useFcNavStore((s) => (s.focus?.page === "power" ? s.focus : null));
  const follow = useEffectEvent((param: string) => {
    const wanted = batteryOf(param);
    if (wanted && wanted !== battery) guardLeave(() => pick(wanted));
  });
  useEffect(() => {
    if (focus) follow(focus.param);
  }, [focus]);
  const spec = useMemo(() => ({ ...powerPageFor(battery), visual: PickedBattery, actions: BatteryPicker }), [battery]);
  const choice = useMemo(() => ({ battery, pick }), [battery]);
  return (
    <BatteryChoice.Provider value={choice}>
      <FcWorkbenchPage spec={spec} />
    </BatteryChoice.Provider>
  );
}

function PickedBattery(props: FcVisualProps) {
  return <BatteryVisual {...props} battery={useContext(BatteryChoice).battery} />;
}

function BatteryPicker() {
  const t = useTranslations("fcWorkbench");
  const { battery, pick } = useContext(BatteryChoice);
  const { values } = useVehicleParams();
  const known = AP_BATTERIES.flatMap((prefix, i) => {
    const monitor = values?.get(`${prefix}_MONITOR`);
    return monitor === undefined ? [] : [{ value: prefix, label: t(monitor === 0 ? "batteryUnused" : "batteryN", { n: i + 1 }) }];
  });
  if (known.length < 2) return null;
  return (
    <Select
      compact
      className="w-44"
      ariaLabel={t("whichBattery")}
      options={known}
      value={battery}
      onChange={(next) => {
        if (next !== battery) guardLeave(() => pick(next));
      }}
    />
  );
}
