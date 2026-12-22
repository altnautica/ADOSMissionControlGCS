"use client";

/**
 * @module fc/workbench/use-param-page
 * @description A page over the vehicle's parameters (MAVLink, Betaflight MSP).
 * @license GPL-3.0-only
 */

import { useCallback, useMemo } from "react";
import { useToast } from "@/components/ui/toast";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { withPreviousNames } from "@/lib/fc/param-renames";
import { VIRTUAL_PARAMS } from "@/lib/protocol/msp/virtual-params";
import { describeRefusal } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { PageModel } from "./page-model";
import { bindParam } from "./resolve-page";

const NONE: string[] = [];

const WHOLE = /^u?int/;

export function useParamPage({ pageId, params: wanted, known, metadata }: {
  pageId: string;
  /** Every parameter the page shows, by current name. */
  params: readonly string[];
  /** All the vehicle's values by its own names; null while they are not known. */
  known: ReadonlyMap<string, number> | null;
  metadata: ReadonlyMap<string, ParamMetadata>;
}): PageModel {
  const listed = known !== null;
  const { required, optional } = useMemo(() => (
    // Without the list a missing answer may mean "not on this vehicle", so
    // both spellings are asked for and neither failing is an error.
    listed
      ? { required: wanted.map((p) => bindParam(p, known).name), optional: NONE }
      : { required: NONE, optional: withPreviousNames(wanted) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- which names exist does not change with a value
  ), [wanted, listed]);

  const panel = usePanelParams({ paramNames: required, optionalParams: optional, panelId: pageId });
  const { params, dirtyParams, hasLoaded, loading, setLocalValue, loadedValue } = panel;
  const actions = useParamPanelActions(panel);
  const { toast } = useToast();

  const bind = useCallback(
    (param: string) => bindParam(param, known ?? params),
    [known, params],
  );
  const values = useMemo(() => {
    const read = (param: string) => {
      const { name, perCurrent } = bind(param);
      const value = params.get(name) ?? known?.get(name);
      return value === undefined ? undefined : value / perCurrent;
    };
    return { get: read, has: (param: string) => read(param) !== undefined };
  }, [bind, params, known]);

  const dirty = useMemo(
    () => new Set(wanted.filter((param) => dirtyParams.has(bind(param).name))),
    [wanted, dirtyParams, bind],
  );

  const save = () => {
    // Checked here in current units: an older name has no metadata of its own.
    const refusals = [...dirty].flatMap((param) => {
      const value = values.get(param);
      return value === undefined ? [] : describeRefusal(param, value, metadata.get(param)) ?? [];
    });
    if (refusals.length > 0) toast(refusals.join("; "), "warning");
    else void actions.save();
  };

  // Nothing answered at all: a dead link, not a vehicle without the settings.
  const silent = !loading && hasLoaded && !listed && wanted.length > 0 && params.size === 0;

  return {
    values,
    metadata,
    dirty,
    set: (param, value) => {
      const { name, perCurrent } = bind(param);
      setLocalValue(name, value * perCurrent);
    },
    previous: (param) => {
      const { name, perCurrent } = bind(param);
      const value = loadedValue(name);
      return value === undefined ? undefined : value / perCurrent;
    },
    isUnread: (param) => listed && !params.has(bind(param).name),
    isInteger: (param) => WHOLE.test(VIRTUAL_PARAMS.get(param)?.type ?? metadata.get(param)?.valueType ?? ""),
    loading,
    hasLoaded,
    error: panel.error ?? (silent ? "timeout" : null),
    refresh: () => void panel.refresh(),
    save,
    saving: actions.saving,
    discard: panel.revertAll,
  };
}
