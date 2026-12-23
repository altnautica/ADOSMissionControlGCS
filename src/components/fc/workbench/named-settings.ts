/**
 * @module fc/workbench/named-settings
 * @description iNav's named settings as a page holds them: read with the limits
 * the vehicle reports, compared, and written one by one where they changed.
 * Storing them is the page's own last step.
 * @license GPL-3.0-only
 */

import { NothingWrittenError } from "@/hooks/use-settings-params";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import { inavTypeToMavType } from "@/lib/protocol/msp-adapter/params";
import type { ParamLimits } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { sameParamValue } from "@/lib/protocol/param-value-codec";
import { isMspRefusal } from "@/lib/protocol/msp/msp-serial-queue";
import { SettingType, type SettingInfo } from "@/lib/protocol/msp/settings";
import { settingNumber, type DroneProtocol } from "@/lib/protocol/types";
import { useDroneManager } from "@/stores/drone-manager";
import { listedParamType, noteParamsWritten } from "@/stores/param-list-cache";
import { inavSettings } from "../inav/inav-setting-fields";

export interface SettingsPage {
  values: ReadonlyMap<string, number>;
  info: ReadonlyMap<string, SettingInfo>;
}

export const EMPTY: SettingsPage = { values: new Map(), info: new Map() };

export const changedNames = (now: SettingsPage, saved: SettingsPage) =>
  [...now.values].flatMap(([name, value]) => {
    const before = saved.values.get(name);
    return before !== undefined && sameParamValue(before, value) ? [] : [name];
  });

/** `metadata` with the limits and options the vehicle itself reported: another
 * release may number a setting's options differently. */
export function withReported(bundled: ReadonlyMap<string, ParamMetadata>, info: SettingsPage["info"]): Map<string, ParamMetadata> {
  const merged = new Map(bundled);
  for (const [name, { min, max, enumValues }] of info) {
    const meta = bundled.get(name) ?? { name, humanName: "", description: "" };
    merged.set(name, {
      ...meta,
      ...(max > min && { range: { min, max } }),
      ...(enumValues && { values: new Map(enumValues.map((label, i) => [min + i, label])) }),
    });
  }
  return merged;
}

/** iNav checks every value itself, so its limits are what the page refuses by. */
export const limitsIn = ({ info }: SettingsPage, ranges: ReadonlyMap<string, ParamMetadata>, name: string): ParamLimits => {
  const type = info.get(name)?.type;
  const listed = () => listedParamType(useDroneManager.getState().getSelectedProtocol(), name);
  return { meta: ranges.get(name), type: type === undefined ? listed() : inavTypeToMavType(type), firmware: "inav" };
};

/** `listed`: the names came from the vehicle's own list, so one it refuses is a failed read and not an absent setting. */
export async function readNamedSettings(protocol: DroneProtocol, wanted: readonly string[], listed: boolean): Promise<SettingsPage> {
  const settings = inavSettings(protocol);
  const values = new Map<string, number>();
  const info = new Map<string, SettingInfo>();
  let refused: unknown = null;
  for (const name of wanted) {
    try {
      const found = await settings.getSettingInfo(name);
      if (found.type === SettingType.STRING) continue;
      info.set(name, found);
      values.set(name, found.value ?? settingNumber(await settings.getSetting(name)));
    } catch (err) {
      // Off the list the firmware refuses a setting it lacks; on the list, or
      // with no answer at all, the read failed.
      if (listed || !isMspRefusal(err)) throw err;
      refused = err;
    }
  }
  if (values.size === 0 && refused) throw refused;
  return { values, info };
}

/** Writes what differs from `saved`, and stops at the first refusal. `failed` words it. */
export async function writeNamedSettings(
  protocol: DroneProtocol, now: SettingsPage, saved: SettingsPage,
  metadata: ReadonlyMap<string, ParamMetadata>, failed: (label: string, reason: string) => string,
): Promise<void> {
  const settings = inavSettings(protocol);
  const written = new Map<string, number>();
  try {
    for (const name of changedNames(now, saved)) {
      const value = now.values.get(name)!;
      const result = await settings.setSetting(name, value);
      if (!result.success) throw new (written.size === 0 ? NothingWrittenError : Error)(failed(name, result.message));
      written.set(name, result.value ?? value);
      if (metadata.get(name)?.rebootRequired) noteRestartNeeded(protocol, name);
    }
  } finally {
    noteParamsWritten(protocol, written);
  }
}
