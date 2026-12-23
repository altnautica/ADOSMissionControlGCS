"use client";

/**
 * @module config/ControlSheet
 * @description What one controller control does: its action for each gesture,
 * how long a hold takes, and where a locked safety binding sits.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { Select } from "@/components/ui/select";
import { specString } from "@/lib/cockpit/spec-strings";
import {
  DS4_CONTROLS,
  actionLabel,
  holdLimitsMs,
  stopHoldRow,
  type Ds4Binding,
  type Ds4Gesture,
} from "@/lib/input/ds4-bindings";
import { ActionPicker } from "./ActionPicker";
import { TOUCH } from "./ControlsSettingsCards";
import { HoldTimeField } from "./HoldTimeField";

const GESTURES: readonly Exclude<Ds4Gesture, "analog">[] = ["press", "tap", "hold", "double_tap"];

/** Where a locked safety binding may move: any button, never a stick or the lightbar. */
const LOCKED_TARGETS = DS4_CONTROLS.filter((c) => !c.startsWith("stick") && c !== "lightbar").map((c) => ({
  value: c,
  label: c,
}));

export function ControlSheet({
  control,
  draft,
  setDraft,
}: {
  control: string;
  draft: readonly Ds4Binding[];
  setDraft: (next: Ds4Binding[]) => void;
}) {
  const tq = useTranslations("configUi.controlsSettings");
  const rows = draft.map((b, i) => ({ b, i })).filter(({ b }) => b.control === control);
  const setRow = (i: number, patch: Partial<Ds4Binding>) =>
    setDraft(draft.map((b, j) => (j === i ? stopHoldRow({ ...b, ...patch }) : b)));
  const setGesture = (gesture: Exclude<Ds4Gesture, "analog">, action: string) => {
    if (action === "none") {
      setDraft(draft.filter((b) => !(b.control === control && b.gesture === gesture && b.with.length === 0 && !b.locked)));
      return;
    }
    const holdMs = gesture === "hold" ? Math.max(1500, holdLimitsMs(action).min) : null;
    setDraft([
      ...draft,
      stopHoldRow({ control, with: [], gesture, hold_ms: holdMs, when: null, action, rumble: null, locked: false }),
    ]);
  };
  return (
    <div role="group" aria-label={tq("controlNamed", { control })} data-testid="control-sheet" className="flex flex-col gap-3">
      {rows.map(({ b, i }) => (
        <div key={i} className="flex flex-col gap-1" data-testid={`binding-row-${b.action}`}>
          <span className="flex items-center gap-1 text-2xs text-text-tertiary">
            {b.locked && <Lock size={11} aria-label={specString("controls.locked")} />}
            {b.with.length > 0 ? `${b.with.join(" + ")} + ` : ""}
            {specString(`controls.gesture.${b.gesture}`)}
            {b.when ? ` · ${b.when.replace(/_/g, " ")}` : ""}
          </span>
          {b.locked ? (
            <div className="flex items-center gap-2 text-xs" title={specString("controls.locked")}>
              <span className="w-24 truncate">{actionLabel(b.action)}</span>
              <div className="flex-1">
                <Select
                  value={b.control}
                  onChange={(control) => setRow(i, { control })}
                  options={LOCKED_TARGETS}
                  className={TOUCH}
                  ariaLabel={tq("moveToControl")}
                />
              </div>
            </div>
          ) : (
            <ActionPicker
              value={b.action}
              onChange={(v) =>
                v === "none"
                  ? setDraft(draft.filter((_, j) => j !== i))
                  : setRow(i, {
                      action: v,
                      // A safety action never keeps the shorter hold of the one it replaces.
                      ...(b.gesture === "hold" ? { hold_ms: Math.max(b.hold_ms ?? 0, holdLimitsMs(v).min) } : {}),
                    })
              }
              disabled={b.gesture === "analog"}
            />
          )}
          {b.gesture === "hold" && (
            <HoldTimeField key={`${b.control}-${b.action}`} binding={b} onChange={(hold_ms) => setRow(i, { hold_ms })} />
          )}
        </div>
      ))}
      {GESTURES.filter((g) => !rows.some(({ b }) => b.gesture === g && b.with.length === 0)).map((g) => (
        <div key={g} className="flex flex-col gap-1">
          <span className="text-2xs text-text-tertiary">{specString(`controls.gesture.${g}`)}</span>
          <ActionPicker value="none" onChange={(v) => setGesture(g, v)} />
        </div>
      ))}
    </div>
  );
}
