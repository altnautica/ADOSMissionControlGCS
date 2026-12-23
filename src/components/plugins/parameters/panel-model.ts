"use client";

/**
 * @module plugins/parameters/panel-model
 * @description What every row and drawing of one settings panel reads and
 * calls. Both sides go through the same staged values, so a dragged handle and
 * its row can never disagree.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";

import type { PluginLocaleBundle } from "@/lib/plugins/plugin-locale";
import { clampValue, resolveBinding, type PluginParameter } from "@/lib/plugins/parameters/schema";
import { evaluateCondition, type SettingValue, type SettingValues } from "@/lib/plugins/parameters/settings";
import { unitView, withUnit, type UnitView } from "@/lib/plugins/parameters/units";
import { manifestSentence, manifestWords, parameterLabel, parameterOptions } from "@/lib/plugins/parameters/words";
import { useSettingsStore } from "@/stores/settings-store";

import type { LiveReadings } from "./use-live-readings";
import type { SettingEdits, StagedValue } from "./use-setting-edits";

export interface PanelModel {
  /** The drone the panel configures; absent in a preview. */
  droneId?: string;
  strings: PluginLocaleBundle;
  values: SettingValues;
  live: LiveReadings;
  param: (key: string) => PluginParameter | undefined;
  label: (key: string) => string;
  /** A manifest string in the plugin's words. */
  words: (text: string) => string;
  /** A manifest sentence, or null when the plugin does not have its text. */
  sentence: (text: string | undefined) => string | null;
  unit: (key: string) => UnitView;
  /** A value as the operator reads it, with its unit or its option's word. */
  text: (key: string, value: SettingValue) => string;
  /** The value of a numeric setting, or undefined while it has none. */
  number: (key: string | undefined) => number | undefined;
  /** Whether the setting is on screen: its condition holds. */
  shown: (key: string) => boolean;
  /** Whether the operator may change it now. */
  editable: (key: string) => boolean;
  stage: (key: string, value: StagedValue) => boolean;
  release: (key: string) => void;
  /** Stage and finish in one: a choice, a switch, a typed number. */
  set: (key: string, value: StagedValue) => boolean;
  /** Move a number by `steps` of its own step, from where it is. */
  nudge: (key: string, steps: number) => void;
}

interface PanelModelInputs {
  droneId?: string;
  parameters: readonly PluginParameter[];
  strings: PluginLocaleBundle;
  live: LiveReadings;
  /** The stored values are still on their way: nothing can be changed. */
  locked: boolean;
  edits: SettingEdits;
}

/** The size of one arrow-key step. */
export function stepOf(param: PluginParameter): number {
  const { type, step, minimum, maximum } = param.schema;
  if (step !== undefined) return step;
  if (type === "integer" || minimum === undefined || maximum === undefined) return 1;
  return (maximum - minimum) / 100;
}

/** The numeric range a drawing or slider spans. */
export function rangeOf(param: PluginParameter | undefined, fallback: readonly [number, number] = [0, 100]): [number, number] {
  return [param?.schema.minimum ?? fallback[0], param?.schema.maximum ?? fallback[1]];
}

export function usePanelModel({ droneId, parameters, strings, live, locked, edits }: PanelModelInputs): PanelModel {
  const t = useTranslations("plugins.parameters");
  const system = useSettingsStore((s) => s.units);
  const { values, stage, release } = edits;
  return useMemo<PanelModel>(() => {
    const byKey = new Map(parameters.map((p) => [p.key, p]));
    const unit = (key: string) => unitView(byKey.get(key)?.ui?.unit, system);
    const set = (key: string, value: StagedValue) => {
      const taken = stage(key, value);
      if (taken) release(key);
      return taken;
    };
    return {
      droneId,
      strings,
      values,
      live,
      param: (key) => byKey.get(key),
      label: (key) => {
        const param = byKey.get(key);
        return param ? parameterLabel(param, strings) : key;
      },
      words: (text) => manifestWords(strings, text),
      sentence: (text) => manifestSentence(strings, text),
      unit,
      text: (key, value) => {
        const param = byKey.get(key);
        const option = param && parameterOptions(param, strings).find((o) => o.value === value);
        if (option) return option.label;
        if (typeof value === "boolean") return t(value ? "on" : "off");
        return typeof value === "number" ? withUnit(unit(key), value) : value;
      },
      number: (key) => {
        const value = key === undefined ? undefined : values[key];
        return typeof value === "number" ? value : undefined;
      },
      shown: (key) => {
        const condition = byKey.get(key)?.ui?.visible_if;
        return !condition || evaluateCondition(condition, values);
      },
      editable: (key) => {
        const param = byKey.get(key);
        if (!param || locked || resolveBinding(param) === "agent.config") return false;
        return !param.ui?.enabled_if || evaluateCondition(param.ui.enabled_if, values);
      },
      stage,
      release,
      set,
      nudge: (key, steps) => {
        const param = byKey.get(key);
        if (!param) return;
        const now = values[key];
        const from = typeof now === "number" ? now : rangeOf(param, [0, 0])[0];
        const next = clampValue(param.schema, from + steps * stepOf(param));
        if (next !== undefined) stage(key, next);
      },
    };
  }, [droneId, parameters, strings, live, locked, system, values, stage, release, t]);
}
