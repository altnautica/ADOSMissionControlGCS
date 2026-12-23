"use client";

/**
 * @module fc/workbench/ProfilePicker
 * @description Which of the flight controller's profiles a page shows and
 * edits. Switching changes how the vehicle flies, so it waits for unsaved
 * edits and is off while armed; what is shown is what the vehicle reports.
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useLinkRead } from "@/hooks/use-link-read";
import { managedDroneId } from "@/lib/fc/vehicle-restart";
import type { CommandResult, DroneProtocol } from "@/lib/protocol/types";
import { guardLeave } from "@/stores/dirty-panels-store";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { invalidateParamList } from "@/stores/param-list-cache";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import type { FcActionsProps } from "./page-spec";

interface ProfileSource {
  /** `fcWorkbench.*` key. */
  label: "controlProfile" | "batteryProfile" | "mixerProfile" | "pidProfile" | "rateProfile";
  /** Null when the link carries no such profiles. */
  read: (protocol: DroneProtocol) => Promise<{ active: number | null; count: number } | null>;
  select: (protocol: DroneProtocol, index: number) => Promise<CommandResult>;
  /** What else the switch changed about the vehicle. */
  selected?: (protocol: DroneProtocol, droneId: string) => void;
}

const NOT_HERE: CommandResult = { success: false, resultCode: -1, message: "Not supported" };

function profilePicker(source: ProfileSource) {
  return function ProfilePicker({ reload }: FcActionsProps) {
    const t = useTranslations("fcWorkbench");
    const { toast } = useToast();
    const protocol = useDroneManager(selectSelectedProtocol);
    const { isArmed, lockMessage } = useArmedLock();
    const [profiles, setProfiles] = useState<{ active: number | null; count: number } | null>(null);
    const [busy, setBusy] = useState(false);

    const read = useLinkRead(async ({ isCurrent }) => {
      if (!protocol) return;
      // Without an answer the picker stays away; the page itself still works.
      const now = await source.read(protocol).catch(() => null);
      if (isCurrent()) setProfiles(now);
    });

    // A save the vehicle did not take may mean it is on another profile by now.
    const refusedSaves = useParamSafetyStore((s) => s.refusedSaves);
    const seen = useRef(refusedSaves);
    useEffect(() => {
      if (seen.current === refusedSaves) return;
      seen.current = refusedSaves;
      void read();
    }, [refusedSaves, read]);

    const select = async (index: number) => {
      if (!protocol) return;
      setBusy(true);
      try {
        const result = await source.select(protocol, index);
        const droneId = managedDroneId(protocol);
        if (!result.success) toast(result.message, "error");
        else if (droneId !== null) {
          source.selected?.(protocol, droneId);
          // Its values were the other profile's.
          invalidateParamList(droneId);
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), "error");
      }
      await read();
      setBusy(false);
      reload();
    };

    if (!profiles) return null;
    return (
      <div className="flex items-center gap-2" title={isArmed ? lockMessage : undefined}>
        <span className="text-xs text-text-tertiary">{t(source.label)}</span>
        <Select
          compact
          className="w-16"
          ariaLabel={t(source.label)}
          options={Array.from({ length: profiles.count }, (_, i) => ({ value: String(i), label: String(i + 1) }))}
          value={profiles.active === null ? "" : String(profiles.active)}
          placeholder="—"
          disabled={busy || isArmed}
          onChange={(v) => {
            const index = Number(v);
            if (index !== profiles.active) guardLeave(() => void select(index));
          }}
        />
      </div>
    );
  };
}

/** How many of each profile iNav builds carry (MAX_PROFILE_COUNT and its siblings). */
const CONTROL_PROFILES = 3;
const BATTERY_PROFILES = 3;
const MIXER_PROFILES = 2;

export const INavControlProfile = profilePicker({
  label: "controlProfile",
  read: async (p) => (p.facets.inav ? { active: (await p.facets.inav.getActiveProfiles()).controlProfile, count: CONTROL_PROFILES } : null),
  select: async (p, i) => p.facets.inav?.selectControlProfile(i) ?? NOT_HERE,
});

export const INavBatteryProfile = profilePicker({
  label: "batteryProfile",
  read: async (p) => (p.facets.inav ? { active: (await p.facets.inav.getActiveProfiles()).batteryProfile, count: BATTERY_PROFILES } : null),
  select: async (p, i) => p.facets.inav?.selectBatteryProfile(i) ?? NOT_HERE,
});

export const INavMixerProfile = profilePicker({
  label: "mixerProfile",
  read: async (p) => (p.facets.inav ? { active: (await p.facets.inav.getActiveProfiles()).mixerProfile, count: MIXER_PROFILES } : null),
  select: async (p, i) => p.facets.inav?.selectMixerProfile(i) ?? NOT_HERE,
  // The other profile may be another kind of aircraft: a VTOL's hover and cruise.
  selected: (p, droneId) => {
    const info = p.getVehicleInfo();
    if (!info) return;
    const { vehicleClass, vehicleType } = info;
    useDroneManager.getState().updateVehicleIdentity(droneId, { vehicleClass, vehicleType });
  },
});

const betaflight = (kind: "pid" | "rate", label: ProfileSource["label"]) => profilePicker({
  label,
  read: async (p) => {
    const now = await p.facets.msp?.getProfiles();
    return now ? { active: now[kind], count: now[`${kind}Count`] } : null;
  },
  select: async (p, i) => p.facets.msp?.selectProfile(kind, i) ?? NOT_HERE,
});

export const BfPidProfile = betaflight("pid", "pidProfile");
export const BfRateProfile = betaflight("rate", "rateProfile");
