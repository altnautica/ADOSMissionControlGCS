"use client";

/**
 * @module config/operator/LinkedControllerSelect
 * @description Says which flight controller an aircraft record belongs to, so
 * its registration, serial number and hours follow the aircraft over a direct
 * link. Offers the controllers connected now, and the one already linked.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Select } from "@/components/ui/select";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import { useDroneManager } from "@/stores/drone-manager";
import type { AircraftRecord } from "@/lib/types/operator";

const NONE = "";

/** Enough of an id to tell two boards apart on screen. */
const shortUid = (uid: string) => (uid.length > 8 ? `${uid.slice(0, 8)}…` : uid);

export function LinkedControllerSelect({ aircraft }: { aircraft: AircraftRecord }) {
  const t = useTranslations("operatorRegistry.aircraft");
  const drones = useDroneManager((s) => s.drones);
  const linkHardware = useAircraftRegistryStore((s) => s.linkHardware);
  const linked = aircraft.hardwareUids?.at(-1);

  // Read on render: a controller names itself a moment after it connects.
  const connected = new Map<string, string>();
  for (const drone of drones.values()) {
    const uid = drone.protocol.getVehicleInfo()?.hardwareUid;
    if (uid) connected.set(uid, drone.name);
  }

  const options = [
    { value: NONE, label: t("controllerNone") },
    ...[...connected].map(([uid, name]) => ({ value: uid, label: name, description: shortUid(uid) })),
    ...(linked && !connected.has(linked)
      ? [{ value: linked, label: t("controllerOffline"), description: shortUid(linked) }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-1">
      <Select
        label={t("controllerLabel")}
        value={linked ?? NONE}
        onChange={(uid) => linkHardware(aircraft.id, uid === NONE ? null : uid)}
        options={options}
      />
      <p className="text-2xs text-text-tertiary">{t("controllerHelp")}</p>
    </div>
  );
}
