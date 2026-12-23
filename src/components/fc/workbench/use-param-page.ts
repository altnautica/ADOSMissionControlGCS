"use client";

/**
 * @module fc/workbench/use-param-page
 * @description A page over the vehicle's parameters (MAVLink, Betaflight MSP).
 * @license GPL-3.0-only
 */

import { useCallback, useMemo } from "react";
import { useTranslations } from "next-intl";
import { usePanelParams } from "@/hooks/use-panel-params";
import type { PanelSaveChecks } from "@/hooks/use-panel-params-types";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { previousParamNames } from "@/lib/fc/param-renames";
import { isIntegerParam, storedBits } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { PageChecks } from "./page-checks";
import { judgeValue, type PageModel } from "./page-model";
import type { FcValues } from "./page-spec";
import { bindParam } from "./resolve-page";

const NONE: string[] = [];

export function useParamPage({ pageId, params: wanted, known, metadata, checks }: {
  pageId: string;
  /** Every parameter the page shows, by current name. */
  params: readonly string[];
  /** All the vehicle's values by its own names; null while they are not known. */
  known: ReadonlyMap<string, number> | null;
  metadata: ReadonlyMap<string, ParamMetadata>;
  /** What the page says about its values as a whole. */
  checks?: PageChecks;
}): PageModel {
  const t = useTranslations("panelCommit");
  const listed = known !== null;
  const { required, optional } = useMemo(() => (
    // Without the list a missing answer may mean "not on this vehicle", so
    // none failing is an error; the older names are asked for after that.
    listed ? { required: wanted.map((p) => bindParam(p, known).name), optional: NONE } : { required: NONE, optional: wanted }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- which names exist does not change with a value
  ), [wanted, listed]);

  // The panel holds the vehicle's spellings and units; the page speaks today's.
  const bind = useCallback(
    (param: string, params: ReadonlyMap<string, number>) => bindParam(param, known ?? params),
    [known],
  );
  const valuesOver = useCallback((params: ReadonlyMap<string, number>): FcValues => {
    const get = (param: string) => {
      const { name, perCurrent } = bind(param, params);
      const value = params.get(name) ?? known?.get(name);
      return value === undefined ? undefined : value / perCurrent;
    };
    return { get, has: (param) => get(param) !== undefined };
  }, [bind, known]);
  const editedOf = useCallback(
    (params: ReadonlyMap<string, number>, dirtyParams: ReadonlySet<string>) =>
      new Set(wanted.filter((param) => dirtyParams.has(bind(param, params).name))),
    [wanted, bind],
  );
  const panelChecks = useMemo((): PanelSaveChecks | undefined => checks && {
    problem: (params, dirty) => checks.problem(valuesOver(params), editedOf(params, dirty)),
    confirm: (params, dirty) => checks.confirm(valuesOver(params), editedOf(params, dirty)),
    words: (name, params) => {
      const param = wanted.find((p) => bind(p, params).name === name) ?? name;
      const { label, show } = checks.words(param, valuesOver(params));
      const { perCurrent } = bind(param, params);
      return { label, show: (value) => show(value / perCurrent) };
    },
  }, [checks, wanted, bind, valuesOver, editedOf]);

  const panel = usePanelParams({ paramNames: required, optionalParams: optional, olderNames: listed ? undefined : previousParamNames, panelId: pageId, checks: panelChecks });
  const { params, dirtyParams, hasLoaded, loading, setLocalValue, loadedValue, limits, settledAt } = panel;
  const actions = useParamPanelActions(panel);

  const values = useMemo(() => valuesOver(params), [valuesOver, params]);
  const dirty = useMemo(() => editedOf(params, dirtyParams), [editedOf, params, dirtyParams]);

  // Nothing answered at all: a dead link, not a vehicle without the settings.
  const silent = !loading && hasLoaded && !listed && wanted.length > 0 && params.size === 0;

  return {
    values,
    metadata,
    dirty,
    set: (param, value) => {
      const { name, perCurrent } = bind(param, params);
      const stored = value * perCurrent;
      setLocalValue(name, isIntegerParam(limits(name)) ? Math.round(stored) : stored);
    },
    previous: (param) => {
      const { name, perCurrent } = bind(param, params);
      const value = loadedValue(name);
      return value === undefined ? undefined : value / perCurrent;
    },
    isUnread: (param) => listed && !params.has(bind(param, params).name),
    isInteger: (param) => {
      const { name, perCurrent } = bind(param, params);
      return perCurrent === 1 && isIntegerParam(limits(name));
    },
    judge: (param) => {
      const { name, perCurrent } = bind(param, params);
      const value = params.get(name);
      return value === undefined || !dirtyParams.has(name) ? null : judgeValue(name, value, limits(name), perCurrent);
    },
    storedBits: (param, bits) => storedBits(bits, limits(bind(param, params).name)),
    settledAt: (param) => {
      const { name, perCurrent } = bind(param, params);
      const settled = settledAt(name);
      return settled && { asked: settled.asked / perCurrent, held: settled.held / perCurrent };
    },
    loading,
    hasLoaded,
    error: panel.error ?? (silent ? t("noAnswer") : null),
    refresh: () => void panel.refresh(),
    save: () => void actions.save(),
    saving: panel.saving,
    discard: panel.revertAll,
  };
}
