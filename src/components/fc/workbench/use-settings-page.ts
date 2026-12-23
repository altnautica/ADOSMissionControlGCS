"use client";

/**
 * @module fc/workbench/use-settings-page
 * @description A page over iNav's named settings. Ranges come from the
 * connected firmware, which may differ from the bundled metadata, and only
 * settings that changed are written.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/toast";
import { useSettingsParams } from "@/hooks/use-settings-params";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import { describeRefusal } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { sameParamValue } from "@/lib/protocol/param-value-codec";
import { isMspRefusal } from "@/lib/protocol/msp/msp-serial-queue";
import { SettingType, type SettingInfo } from "@/lib/protocol/msp/settings";
import { settingNumber, type DroneProtocol } from "@/lib/protocol/types";
import { useFcPanelActionsStore } from "@/stores/fc-panel-actions-store";
import { noteParamWritten } from "@/stores/param-list-cache";
import { inavSettings, inavSettingsSupported } from "../inav/inav-setting-fields";
import type { PageChecks } from "./page-checks";
import type { PageModel } from "./page-model";
import type { FcValues } from "./page-spec";

interface SettingsPage {
  values: ReadonlyMap<string, number>;
  info: ReadonlyMap<string, SettingInfo>;
}

const EMPTY: SettingsPage = { values: new Map(), info: new Map() };

const changedNames = (now: SettingsPage, saved: SettingsPage) =>
  [...now.values].flatMap(([name, value]) => {
    const before = saved.values.get(name);
    return before !== undefined && sameParamValue(before, value) ? [] : [name];
  });

/** The edits over `saved`, onto what was just read. */
const mergeEdits = (now: SettingsPage, saved: SettingsPage, fresh: SettingsPage): SettingsPage => ({
  values: new Map([...fresh.values, ...changedNames(now, saved).map((name) => [name, now.values.get(name)!] as const)]),
  // An edited setting that did not answer keeps its limits and type.
  info: new Map([...now.info, ...fresh.info]),
});

/** `metadata` with the limits and options the vehicle itself reported: another
 * release may number a setting's options differently. */
function withReported(bundled: ReadonlyMap<string, ParamMetadata>, info: SettingsPage["info"]): Map<string, ParamMetadata> {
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

export function useSettingsPage({ pageId, params: wanted, known, metadata: bundled, checks }: {
  pageId: string;
  params: readonly string[];
  /** All the vehicle's settings; null while they are not known. */
  known: ReadonlyMap<string, number> | null;
  metadata: ReadonlyMap<string, ParamMetadata>;
  /** What the page says about its values as a whole. */
  checks?: PageChecks;
}): PageModel {
  const t = useTranslations("panelCommit");
  const { toast } = useToast();
  const listed = known !== null;

  const read = useCallback(async (protocol: DroneProtocol): Promise<SettingsPage> => {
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
  }, [wanted, listed]);

  const write = useCallback(async (protocol: DroneProtocol, now: SettingsPage, saved: SettingsPage): Promise<void> => {
    const settings = inavSettings(protocol);
    for (const name of changedNames(now, saved)) {
      const value = now.values.get(name)!;
      const result = await settings.setSetting(name, value);
      if (!result.success) throw new Error(`${name}: ${result.message}`);
      noteParamWritten(protocol, name, result.value ?? value);
      if (bundled.get(name)?.rebootRequired) noteRestartNeeded(protocol, name);
    }
  }, [bundled]);

  /** Read values first, then the vehicle's list. */
  const valuesOf = useCallback(({ values }: SettingsPage): FcValues => ({
    get: (param) => values.get(param) ?? known?.get(param),
    has: (param) => values.has(param) || known?.has(param) === true,
  }), [known]);

  const page = useSettingsParams<SettingsPage>({
    panelId: pageId,
    initial: EMPTY,
    read,
    // Which settings the vehicle has turns up later on a slow port.
    readKey: `${listed} ${wanted.join()}`,
    write,
    supported: inavSettingsSupported,
    unsupportedMessage: "Settings not available on this firmware",
    countChanges: (now, saved) => changedNames(now, saved).length,
    changedNames,
    merge: mergeEdits,
    problem: (now, saved) => {
      const names = changedNames(now, saved);
      const reason = checks?.problem(valuesOf(now), new Set(names));
      if (reason) return reason;
      const ranges = withReported(bundled, now.info);
      return names.flatMap((name) => describeRefusal(name, now.values.get(name)!, ranges.get(name)) ?? []).join("; ") || null;
    },
    confirm: async (now, saved) => (await checks?.confirm(valuesOf(now), new Set(changedNames(now, saved)))) ?? true,
  });
  const { values: now, saved, setValues, hasLoaded, loading, saving, write: save, read: reread } = page;

  const metadata = useMemo(() => withReported(bundled, now.info), [bundled, now.info]);
  const dirty = useMemo(() => new Set(changedNames(now, saved)), [now, saved]);

  const register = useFcPanelActionsStore((s) => s.register);
  const unregister = useFcPanelActionsStore((s) => s.unregister);
  useEffect(() => {
    const saveAll = async () => (dirty.size === 0 ? { attempted: 0, ok: true } : { attempted: dirty.size, ...(await save()) });
    register(saveAll, reread);
    return () => unregister(saveAll);
  }, [register, unregister, dirty, save, reread]);

  return {
    values: valuesOf(now),
    metadata,
    dirty,
    set: (param, value) => {
      if (!Number.isFinite(value)) return;
      setValues((prev) => {
        const values = new Map(prev.values).set(param, value);
        // One the page did not read is only held while it differs from the vehicle's list.
        if (!saved.values.has(param) && known?.get(param) === value) values.delete(param);
        return { ...prev, values };
      });
    },
    previous: (param) => saved.values.get(param) ?? known?.get(param),
    isUnread: (param) => listed && !now.values.has(param),
    isInteger: (param) => (now.info.has(param) ? now.info.get(param)!.type !== SettingType.FLOAT : bundled.get(param)?.valueType !== "float"),
    loading: loading && !saving,
    hasLoaded,
    error: page.error,
    refresh: () => void reread(),
    save: () => void save().then(({ ok, message }) => {
      if (ok) toast(t("flashWritten"), "success");
      else if (message) toast(message, "warning");
    }),
    saving,
    discard: page.discard,
  };
}
