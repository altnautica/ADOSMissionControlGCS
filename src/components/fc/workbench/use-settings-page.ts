"use client";

/**
 * @module fc/workbench/use-settings-page
 * @description A page over iNav's named settings. Ranges come from the
 * connected firmware, which may differ from the bundled metadata, and only
 * settings that changed are written.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/toast";
import { useSettingsParams } from "@/hooks/use-settings-params";
import { describeRefusal } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { SettingType, type SettingInfo } from "@/lib/protocol/msp/settings";
import { settingNumber, type DroneProtocol } from "@/lib/protocol/types";
import { useFcPanelActionsStore } from "@/stores/fc-panel-actions-store";
import { noteParamWritten } from "@/stores/param-list-cache";
import { inavSettings, inavSettingsSupported } from "../inav/inav-setting-fields";
import type { PageModel } from "./page-model";

interface SettingsPage {
  values: ReadonlyMap<string, number>;
  info: ReadonlyMap<string, SettingInfo>;
}

const EMPTY: SettingsPage = { values: new Map(), info: new Map() };

const changedNames = (now: SettingsPage, saved: SettingsPage) =>
  [...now.values].flatMap(([name, value]) => (saved.values.get(name) === value ? [] : [name]));

async function writeChanged(protocol: DroneProtocol, now: SettingsPage, saved: SettingsPage): Promise<void> {
  const settings = inavSettings(protocol);
  for (const name of changedNames(now, saved)) {
    const value = now.values.get(name)!;
    const result = await settings.setSetting(name, value);
    if (!result.success) throw new Error(`${name}: ${result.message}`);
    noteParamWritten(protocol, name, value);
  }
}

export function useSettingsPage({ pageId, params: wanted, known, metadata: bundled }: {
  pageId: string;
  params: readonly string[];
  /** All the vehicle's settings; null while they are not known. */
  known: ReadonlyMap<string, number> | null;
  metadata: ReadonlyMap<string, ParamMetadata>;
}): PageModel {
  const t = useTranslations("panelCommit");
  const { toast } = useToast();
  const listed = known !== null;
  const [saving, setSaving] = useState(false);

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
        // Off the list the firmware simply lacks it; on the list it must answer.
        if (listed) throw err;
        refused = err;
      }
    }
    if (values.size === 0 && refused) throw refused;
    return { values, info };
  }, [wanted, listed]);

  const page = useSettingsParams<SettingsPage>({
    panelId: pageId,
    initial: EMPTY,
    read,
    write: writeChanged,
    supported: inavSettingsSupported,
    unsupportedMessage: "Settings not available on this firmware",
    countChanges: (now, saved) => changedNames(now, saved).length,
  });
  const { values: now, saved, setValues, hasLoaded, loading, write, read: reread } = page;

  const metadata = useMemo(() => {
    const merged = new Map(bundled);
    for (const [name, { min, max }] of now.info) {
      const meta = bundled.get(name) ?? { name, humanName: "", description: "" };
      merged.set(name, max > min ? { ...meta, range: { min, max } } : meta);
    }
    return merged;
  }, [bundled, now.info]);

  const dirty = useMemo(() => new Set(changedNames(now, saved)), [now, saved]);

  const saveAll = useCallback(async () => {
    const refusals = [...dirty].flatMap((name) => describeRefusal(name, now.values.get(name)!, metadata.get(name)) ?? []);
    if (refusals.length > 0) return { attempted: dirty.size, ok: false, message: refusals.join("; ") };
    setSaving(true);
    try {
      return { attempted: dirty.size, ...(await write()) };
    } finally {
      setSaving(false);
    }
  }, [dirty, now, metadata, write]);

  const register = useFcPanelActionsStore((s) => s.register);
  const unregister = useFcPanelActionsStore((s) => s.unregister);
  useEffect(() => {
    register(saveAll, reread);
    return () => unregister(saveAll);
  }, [register, unregister, saveAll, reread]);

  return {
    values: {
      get: (param) => now.values.get(param) ?? known?.get(param),
      has: (param) => now.values.has(param) || known?.has(param) === true,
    },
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
    save: () => void saveAll().then(({ ok, message }) => {
      if (ok) toast(t("flashWritten"), "success");
      else if (message) toast(message, "warning");
    }),
    saving,
    discard: page.discard,
  };
}
