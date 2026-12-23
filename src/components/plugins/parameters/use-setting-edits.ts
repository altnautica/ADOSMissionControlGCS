"use client";

/**
 * @module plugins/parameters/use-setting-edits
 * @description The edits of one settings panel. A change is staged first, so
 * the row, the drawing and every condition read the same value while it moves;
 * nothing is written until Save. A setting marked live, or any setting of a
 * panel in live mode, is written when it is released, and falls back to what
 * the vehicle holds if the write does not land.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { clampValue, defaultFor, resolveBinding, validateValue, type PluginParameter } from "@/lib/plugins/parameters/schema";
import { evaluateCondition, type SettingValue, type SettingValues } from "@/lib/plugins/parameters/settings";
import type { PanelSaveResult } from "@/stores/dirty-panels-store";

/** A staged value; `null` takes the stored one away. */
export type StagedValue = SettingValue | null;
type Drafts = ReadonlyMap<string, StagedValue>;

/** A pair of settings that crossed: `low` must stay below `high`. */
export interface CrossedPair {
  low: string;
  high: string;
}

export interface SettingEditsOptions {
  parameters: readonly PluginParameter[];
  /** What the vehicle holds, by key. */
  stored: SettingValues;
  /** Write every change on release instead of on Save. */
  live: boolean;
  /** Send one value. Resolves to null when the vehicle took it, else to why
   * it did not. */
  write: (key: string, value: StagedValue) => Promise<string | null>;
  /** Ask the operator before settings that carry a warning are written. */
  confirm: (params: readonly PluginParameter[]) => Promise<boolean>;
  /** Tell the operator why a live change was not kept. */
  notify: (reason: string) => void;
  /** The sentence for a crossed pair. */
  crossedText: (pair: CrossedPair) => string;
}

export interface SettingEdits {
  /** The value each setting has now: staged, else stored, else its default. */
  values: SettingValues;
  /** Changes waiting for Save. */
  staged: Drafts;
  crossed: readonly CrossedPair[];
  /** Saving is refused: an edited setting crossed its partner. */
  blocked: boolean;
  saving: boolean;
  /** Stage a value without writing it. False when the setting cannot hold it. */
  stage: (key: string, value: StagedValue) => boolean;
  /** The change is finished: a live setting is written now. */
  release: (key: string) => void;
  save: () => Promise<PanelSaveResult>;
  discard: () => void;
}

/** Pairs in the wrong order among the settings on screen. */
function crossedPairs(parameters: readonly PluginParameter[], values: SettingValues): CrossedPair[] {
  const shown = new Set(
    parameters.filter((p) => !p.ui?.visible_if || evaluateCondition(p.ui.visible_if, values)).map((p) => p.key),
  );
  const pairs: CrossedPair[] = [];
  for (const { key, ui } of parameters) {
    if (!ui?.order_with) continue;
    const pair = "below" in ui.order_with ? { low: key, high: ui.order_with.below } : { low: ui.order_with.above, high: key };
    const low = values[pair.low];
    const high = values[pair.high];
    if (typeof low !== "number" || typeof high !== "number" || low < high) continue;
    if (!shown.has(pair.low) || !shown.has(pair.high)) continue;
    if (!pairs.some((p) => p.low === pair.low && p.high === pair.high)) pairs.push(pair);
  }
  return pairs;
}

export function useSettingEdits(options: SettingEditsOptions): SettingEdits {
  const { parameters, stored } = options;
  const [drafts, setDrafts] = useState<Drafts>(new Map());
  const [saving, setSaving] = useState(false);
  // What the callbacks read: a stage and its release can fall in one tick.
  const latest = useRef({ options, drafts });
  useEffect(() => {
    latest.current.options = options;
  });
  const update = useCallback((next: Drafts) => {
    latest.current.drafts = next;
    setDrafts(next);
  }, []);

  const byKey = useMemo(() => new Map(parameters.map((p) => [p.key, p])), [parameters]);
  const valuesOf = useCallback(
    (held: SettingValues, edits: Drafts): SettingValues =>
      Object.fromEntries(
        [...byKey.values()].map((p) => {
          const draft = edits.get(p.key);
          return [p.key, draft === undefined ? (held[p.key] ?? defaultFor(p.schema)) : (draft ?? defaultFor(p.schema))];
        }),
      ),
    [byKey],
  );
  const isLive = useCallback((param: PluginParameter) => latest.current.options.live || param.ui?.apply === "live", []);

  const stage = useCallback(
    (key: string, value: StagedValue): boolean => {
      const param = byKey.get(key);
      if (!param || resolveBinding(param) !== "plugin.config") return false;
      const next = value === null ? null : clampValue(param.schema, value);
      if (next === undefined || (next !== null && !validateValue(param.schema, next).ok)) return false;
      const held = latest.current.options.stored[key];
      const edits = new Map(latest.current.drafts);
      // Back at what the vehicle has, or at a default it never stored: no change.
      if (next === (held ?? (next === null ? null : defaultFor(param.schema)))) edits.delete(key);
      else edits.set(key, next);
      update(edits);
      return true;
    },
    [byKey, update],
  );

  /** Drop a draft, unless it moved on while its write was under way. */
  const settle = useCallback(
    (key: string, value: StagedValue) => {
      if (latest.current.drafts.get(key) !== value) return;
      const edits = new Map(latest.current.drafts);
      edits.delete(key);
      update(edits);
    },
    [update],
  );

  const release = useCallback(
    (key: string) => {
      const param = byKey.get(key);
      const value = latest.current.drafts.get(key);
      if (!param || value === undefined || !isLive(param)) return;
      void (async () => {
        const { stored: held, confirm, crossedText, notify, write } = latest.current.options;
        const pair = crossedPairs([...byKey.values()], valuesOf(held, latest.current.drafts)).find(
          (p) => p.low === key || p.high === key,
        );
        let reason = pair ? crossedText(pair) : null;
        if (!pair) {
          if (asksFirst(param, value) && !(await confirm([param]))) return settle(key, value);
          reason = await write(key, value);
        }
        settle(key, value);
        if (reason !== null) notify(reason);
      })();
    },
    [byKey, isLive, settle, valuesOf],
  );

  const values = useMemo(() => valuesOf(stored, drafts), [valuesOf, stored, drafts]);
  const staged = useMemo<Drafts>(
    () => new Map([...drafts].filter(([key]) => !options.live && byKey.get(key)?.ui?.apply !== "live")),
    [drafts, byKey, options.live],
  );
  const crossed = useMemo(() => crossedPairs(parameters, values), [parameters, values]);
  const blocked = crossed.some((p) => staged.has(p.low) || staged.has(p.high));

  const save = async (): Promise<PanelSaveResult> => {
    const { confirm, crossedText, write } = latest.current.options;
    if (blocked) return { ok: false, message: crossedText(crossed[0]) };
    const edits = [...staged];
    const asking = edits.flatMap(([key, value]) => {
      const param = byKey.get(key);
      return param && asksFirst(param, value) ? [param] : [];
    });
    if (asking.length > 0 && !(await confirm(asking))) return { ok: false };
    setSaving(true);
    try {
      for (const [key, value] of edits) {
        const reason = await write(key, value);
        // The rest stays staged: the operator sees what did not go out.
        if (reason !== null) return { ok: false, message: reason };
        settle(key, value);
      }
      return { ok: true };
    } finally {
      setSaving(false);
    }
  };

  return {
    values,
    staged,
    crossed,
    blocked,
    saving,
    stage,
    release,
    save,
    discard: () => update(new Map([...latest.current.drafts].filter(([key]) => !staged.has(key)))),
  };
}

/** Whether writing `value` needs the operator's yes. Turning a switch off, or
 * going back to unset, is never the risky direction. */
function asksFirst(param: PluginParameter, value: StagedValue): boolean {
  return param.ui?.confirm !== undefined && value !== null && value !== false;
}
