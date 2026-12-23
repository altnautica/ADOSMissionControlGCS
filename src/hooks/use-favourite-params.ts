"use client";

/**
 * @module hooks/use-favourite-params
 * @description The operator's starred parameters. A star is kept by name, and
 * one parameter has several: its name on an older release, and on PX4 the
 * generic one this app once listed it under. A star given under any of them
 * counts, whichever aircraft and page it is looked at from.
 * @license GPL-3.0-only
 */

import { useCallback, useMemo } from "react";
import { currentParamName, previousParamNames } from "@/lib/fc/param-renames";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { useSettingsStore } from "@/stores/settings-store";

export interface FavouriteParams {
  /** Whether anything is starred at all. */
  any: boolean;
  isFavourite: (name: string) => boolean;
  toggle: (name: string) => void;
}

export function useFavouriteParams(): FavouriteParams {
  const stored = useSettingsStore((s) => s.favoriteParams);
  const toggleStored = useSettingsStore((s) => s.toggleFavorite);
  const handler = useDroneManager(selectSelectedProtocol)?.getFirmwareHandler?.() ?? null;
  const starred = useMemo(() => new Set(stored), [stored]);
  const spellings = useCallback((name: string) => {
    const current = currentParamName(name);
    return [...new Set([name, current, ...previousParamNames(current), handler?.reverseMapParameterName(name) ?? name])];
  }, [handler]);
  const isFavourite = useCallback((name: string) => starred.size > 0 && spellings(name).some((n) => starred.has(n)), [starred, spellings]);
  const toggle = useCallback((name: string) => {
    const given = spellings(name).filter((n) => starred.has(n));
    for (const n of given.length > 0 ? given : [name]) toggleStored(n);
  }, [starred, spellings, toggleStored]);
  return { any: starred.size > 0, isFavourite, toggle };
}
