"use client";

/**
 * @module fc/msp/held-fields
 * @description Settings on a page that saves a table: a safehome page's use of
 * its places, a receiver's dead band. The page keeps their values in its own
 * draft, beside the table, so one save writes both; the fields come from a
 * spec, which the settings search reads as well.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { useParamMetadata } from "@/hooks/use-param-metadata";
import { judgeValues } from "@/lib/fc/param-judgement";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import { ParamAbsentError } from "@/lib/protocol/mavlink-adapter/params";
import { isMspRefusal } from "@/lib/protocol/msp/msp-serial-queue";
import { isIntegerParam, storedBits, type ParamLimits } from "@/lib/protocol/param-fixed-limits";
import type { DroneProtocol } from "@/lib/protocol/types";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { FieldRow } from "../workbench/FieldRow";
import { EMPTY, changedNames, limitsIn, readNamedSettings, withReported, writeNamedSettings, type SettingsPage } from "../workbench/named-settings";
import { judgeValue, type PageModel } from "../workbench/page-model";
import type { FcPageSpec, FcValues } from "../workbench/page-spec";
import { resolvePage } from "../workbench/resolve-page";
import { accepted, mspOf } from "../workbench/use-draft-page";
import { useSpecFields } from "../workbench/use-spec-fields";
import { firmwareFamily } from "../workbench/vehicle-gate";

export type HeldSettings = SettingsPage;
export const NO_SETTINGS = EMPTY;

const namesOf = (spec: FcPageSpec) => spec.groups.flatMap((g) => (g.fields ?? []).map((f) => f.param));

/** The settings of `spec` this vehicle has. */
export async function readHeld(protocol: DroneProtocol, spec: FcPageSpec): Promise<HeldSettings> {
  if (protocol.facets.inav) {
    try {
      return await readNamedSettings(protocol, namesOf(spec), false);
    } catch (err) {
      // An older release may have none of them; the table is still worth showing.
      if (isMspRefusal(err)) return EMPTY;
      throw err;
    }
  }
  const values = new Map<string, number>();
  for (const name of namesOf(spec)) {
    try {
      values.set(name, (await protocol.getParameter(name)).value);
    } catch (err) {
      if (!(err instanceof ParamAbsentError) && !isMspRefusal(err)) throw err;
    }
  }
  return { values, info: EMPTY.info };
}

export const heldChanges = (now: HeldSettings, saved: HeldSettings): number => changedNames(now, saved).length;

export interface HeldFields {
  /** Why these edits cannot be saved, or null. */
  problem: (now: HeldSettings, saved: HeldSettings) => string | null;
  /** Writes what changed. Before the page's table: a refusal then means nothing was written. */
  write: (protocol: DroneProtocol, now: HeldSettings, saved: HeldSettings) => Promise<void>;
  /** The spec's groups as cards; one with nothing to show is left out. */
  cards: (now: HeldSettings, saved: HeldSettings, locked: boolean, change: (next: (prev: HeldSettings) => HeldSettings) => void) => React.ReactNode[];
}

const valuesOf = ({ values }: HeldSettings): FcValues => ({ get: (p) => values.get(p), has: (p) => values.has(p) });

export function useHeldFields(spec: FcPageSpec): HeldFields {
  const t = useTranslations("panelCommit");
  const tGroup = useTranslations("fcGroups");
  const { metadata: bundled } = useParamMetadata();
  const vehicle = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo) ?? null;
  const fieldAt = useSpecFields(bundled, vehicle);

  return useMemo(() => {
    const family = vehicle && firmwareFamily(vehicle.firmwareType);
    const groups = family ? resolvePage(spec, { family, vehicleClass: vehicle.vehicleClass, metadata: bundled, names: null }) : [];
    const limitsFor = (now: HeldSettings, metadata: PageModel["metadata"], name: string): ParamLimits => ({
      ...limitsIn(now, metadata, name), firmware: vehicle?.firmwareType,
    });
    return {
      problem: (now, saved) => {
        const metadata = withReported(bundled, now.info);
        const { refusals } = judgeValues(
          changedNames(now, saved).map((name) => [name, now.values.get(name)!] as const), (name) => limitsFor(now, metadata, name),
          (key, words) => t(`limits.${key}`, words),
          (name) => {
            const { label, format } = fieldAt(groups.flatMap((g) => g.fields).find((f) => f.param === name) ?? { param: name }, valuesOf(now));
            return { label, show: format };
          },
        );
        return refusals.length > 0 ? t("notSaved", { reason: refusals.join("; ") }) : null;
      },
      write: async (protocol, now, saved) => {
        const names = changedNames(now, saved);
        if (names.length === 0) return;
        if (protocol.facets.inav) {
          return writeNamedSettings(protocol, now, saved, bundled, (label, reason) => t("valueFailed", { label, reason }));
        }
        const results = await mspOf(protocol).setParameters(new Map(names.map((name) => [name, now.values.get(name)!])));
        for (const name of names) {
          accepted(results.get(name)!);
          if (bundled.get(name)?.rebootRequired) noteRestartNeeded(protocol, name);
        }
      },
      cards: (now, saved, locked, change) => {
        const metadata = withReported(bundled, now.info);
        const values = valuesOf(now);
        const dirty = new Set(changedNames(now, saved));
        const limits = (name: string) => limitsFor(now, metadata, name);
        const model: PageModel = {
          values, metadata, dirty,
          set: (param, value) => {
            const stored = isIntegerParam(limits(param)) ? Math.round(value) : value;
            if (!locked && Number.isFinite(stored)) change((prev) => ({ ...prev, values: new Map(prev.values).set(param, stored) }));
          },
          previous: (param) => saved.values.get(param),
          isUnread: () => false,
          isInteger: (param) => isIntegerParam(limits(param)),
          judge: (param) => (dirty.has(param) ? judgeValue(param, now.values.get(param)!, limits(param)) : null),
          storedBits: (param, bits) => storedBits(bits, limits(param)),
          settledAt: () => undefined,
          loading: locked, hasLoaded: true, error: null, saving: false,
          refresh: NOTHING, save: NOTHING, discard: NOTHING,
        };
        return groups.flatMap(({ spec: group, fields }) => {
          const shown = fields.filter((f) => now.values.has(f.param) && (!f.showWhen || f.showWhen(values, vehicle)));
          if (shown.length === 0) return [];
          return [
            <Card key={group.id} title={tGroup(group.title)} help={group.help && tGroup(group.help)} className="h-auto">
              {shown.map((f) => {
                const field = fieldAt(f, values);
                const meta = metadata.get(f.param);
                // Options by number are the vehicle's own: another release may count them differently.
                const options = now.info.get(f.param)?.enumValues && !f.valueLabels ? meta?.values : field.values;
                return <FieldRow key={f.param} model={model} field={{ ...field, meta, values: options }} />;
              })}
            </Card>,
          ];
        });
      },
    };
  }, [spec, bundled, vehicle, fieldAt, t, tGroup]);
}

/** The page around the fields has its own bar for these. */
const NOTHING = () => undefined;
