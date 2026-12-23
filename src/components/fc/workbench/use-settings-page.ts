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
import { judgeValues } from "@/lib/fc/param-judgement";
import { isIntegerParam, storedBits } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { sameParamValue } from "@/lib/protocol/param-value-codec";
import type { DroneProtocol } from "@/lib/protocol/types";
import { useFcPanelActionsStore } from "@/stores/fc-panel-actions-store";
import { inavSettingsSupported } from "../inav/inav-setting-fields";
import { changedNames, EMPTY, limitsIn, readNamedSettings, withReported, writeNamedSettings, type SettingsPage } from "./named-settings";
import type { PageChecks } from "./page-checks";
import { judgeValue, type PageModel } from "./page-model";
import type { FcValues } from "./page-spec";

/** The edits over `saved`, onto what was just read. */
const mergeEdits = (now: SettingsPage, saved: SettingsPage, fresh: SettingsPage): SettingsPage => ({
  values: new Map([...fresh.values, ...changedNames(now, saved).map((name) => [name, now.values.get(name)!] as const)]),
  // An edited setting that did not answer keeps its limits and type.
  info: new Map([...now.info, ...fresh.info]),
});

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

  const read = useCallback((protocol: DroneProtocol) => readNamedSettings(protocol, wanted, listed), [wanted, listed]);
  const write = useCallback((protocol: DroneProtocol, now: SettingsPage, saved: SettingsPage) =>
    writeNamedSettings(protocol, now, saved, bundled, (label, reason) => t("valueFailed", { label, reason })), [bundled, t]);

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
    unsupportedMessage: t("settingsUnsupported"),
    countChanges: (now, saved) => changedNames(now, saved).length,
    changedNames,
    merge: mergeEdits,
    problem: (now, saved) => {
      const names = changedNames(now, saved);
      const reason = checks?.problem(valuesOf(now), new Set(names));
      if (reason) return reason;
      const ranges = withReported(bundled, now.info);
      const { refusals } = judgeValues(
        names.map((name) => [name, now.values.get(name)!] as const), (name) => limitsIn(now, ranges, name),
        (key, words) => t(`limits.${key}`, words), checks && ((name) => checks.words(name, valuesOf(now))),
      );
      return refusals.length > 0 ? t("notSaved", { reason: refusals.join("; ") }) : null;
    },
    confirm: async (now, saved) => (await checks?.confirm(valuesOf(now), new Set(changedNames(now, saved)))) ?? true,
  });
  const { values: now, saved, setValues, hasLoaded, loading, saving, write: save, read: reread } = page;

  const metadata = useMemo(() => withReported(bundled, now.info), [bundled, now.info]);
  const dirty = useMemo(() => new Set(changedNames(now, saved)), [now, saved]);

  const limits = (name: string) => limitsIn(now, metadata, name);
  const previous = (param: string) => saved.values.get(param) ?? known?.get(param);

  // What the last save asked for, to tell what the board made of it.
  const [asked, setAsked] = useState<ReadonlyMap<string, number>>(EMPTY.values);
  const settledAt = (param: string) => {
    const wanted = asked.get(param);
    const held = previous(param);
    return wanted === undefined || held === undefined || dirty.has(param) || sameParamValue(wanted, held) ? undefined : { asked: wanted, held };
  };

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
      const stored = isIntegerParam(limits(param)) ? Math.round(value) : value;
      setValues((prev) => {
        const values = new Map(prev.values).set(param, stored);
        // One the page did not read is only held while it differs from the vehicle's list.
        if (!saved.values.has(param) && known?.get(param) === stored) values.delete(param);
        return { ...prev, values };
      });
    },
    previous,
    isUnread: (param) => listed && !now.values.has(param),
    isInteger: (param) => isIntegerParam(limits(param)),
    judge: (param) => (dirty.has(param) ? judgeValue(param, now.values.get(param)!, limits(param)) : null),
    storedBits: (param, bits) => storedBits(bits, limits(param)),
    settledAt,
    loading: loading && !saving,
    hasLoaded,
    error: page.error,
    refresh: () => {
      setAsked(EMPTY.values);
      void reread();
    },
    save: () => {
      const sent = new Map([...dirty].map((name) => [name, now.values.get(name)!]));
      void save().then(({ ok, message }) => {
        if (ok) setAsked(sent);
        if (ok) toast(t("flashWritten"), "success");
        else if (message) toast(message, "warning");
      });
    },
    saving,
    discard: page.discard,
  };
}
