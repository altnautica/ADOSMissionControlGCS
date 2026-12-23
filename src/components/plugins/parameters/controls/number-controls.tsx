"use client";

/**
 * @module plugins/parameters/controls/number-controls
 * @description The numeric controls of a settings panel: a field with its
 * unit, a slider with a field beside it, and a dial with one. The field takes
 * and shows the operator's units; the setting keeps the manifest's.
 * @license GPL-3.0-only
 */

import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslations } from "next-intl";

import { Slider } from "@/components/ui/slider";
import { blurOnWheel } from "@/components/ui/number-input-guard";
import { useSyncedDraft } from "@/hooks/use-synced-draft";
import { withUnit } from "@/lib/plugins/parameters/units";
import { defaultFor, type PluginParameter } from "@/lib/plugins/parameters/schema";
import { cn } from "@/lib/utils";

import { rangeOf, type PanelModel } from "../panel-model";

export interface ControlProps {
  panel: PanelModel;
  param: PluginParameter;
  id: string;
  label: string;
  disabled: boolean;
  /** Says what became of a typed value, or clears the message. */
  onMessage: (message: string | null) => void;
}

export function NumberField({ panel, param, id, label, disabled, onMessage, className }: ControlProps & { className?: string }) {
  const t = useTranslations("plugins.parameters");
  const { key, schema } = param;
  const view = panel.unit(key);
  const value = panel.number(key);
  const shown = value === undefined ? "" : view.text(value);
  const [draft, setDraft] = useSyncedDraft(shown);

  const commit = () => {
    const typed = Number(draft);
    if (draft === shown) return;
    if (draft.trim() === "" || !Number.isFinite(typed)) {
      setDraft(shown);
      onMessage(t("enterNumber"));
      return;
    }
    const wanted = view.stored(typed);
    const outside =
      (schema.minimum !== undefined && wanted < schema.minimum - 1e-9) ||
      (schema.maximum !== undefined && wanted > schema.maximum + 1e-9);
    const taken = panel.set(key, wanted);
    if (!taken || outside) setDraft(shown);
    onMessage(
      !taken
        ? t("invalidValue")
        : outside
          ? t(schema.minimum === undefined ? "keptAtMost" : schema.maximum === undefined ? "keptAtLeast" : "keptInRange", {
              min: withUnit(view, schema.minimum ?? 0),
              max: withUnit(view, schema.maximum ?? 0),
            })
          : null,
    );
  };

  return (
    <span className={cn("flex h-7 min-w-0 items-center rounded-md border border-border-default bg-bg-tertiary focus-within:border-accent-primary", disabled && "opacity-50", className)}>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        aria-label={label}
        value={draft}
        disabled={disabled}
        step="any"
        placeholder="—"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onWheel={blurOnWheel}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape" && draft !== shown) {
            e.stopPropagation();
            setDraft(shown);
            onMessage(null);
          } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            panel.nudge(key, e.key === "ArrowUp" ? 1 : -1);
          }
        }}
        onKeyUp={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") panel.release(key);
        }}
        className="h-full w-full min-w-0 bg-transparent px-1.5 text-right font-mono text-xs tabular-nums text-text-primary outline-none placeholder:text-text-tertiary disabled:cursor-not-allowed"
      />
      {view.unit && <span className="shrink-0 pr-1.5 font-mono text-2xs text-text-tertiary">{view.unit}</span>}
    </span>
  );
}

export function RangeControl(props: ControlProps) {
  const { panel, param, label, disabled } = props;
  const t = useTranslations("plugins.parameters");
  const { key, schema } = param;
  const [min, max] = rangeOf(param);
  const value = panel.number(key);
  const fallback = defaultFor(schema);
  const finish = () => panel.release(key);
  return (
    <span className="flex w-full min-w-0 items-center gap-2">
      <Slider
        label={label}
        value={value ?? min}
        min={min}
        max={max}
        step={schema.step ?? (schema.type === "integer" ? 1 : (max - min) / 100)}
        defaultMark={typeof fallback === "number" ? fallback : undefined}
        valueText={value === undefined ? t("notSet") : panel.text(key, value)}
        disabled={disabled}
        onChange={(next) => panel.stage(key, next)}
        onPointerUp={finish}
        onKeyUp={finish}
        onBlur={finish}
        className={cn("flex-1", value === undefined && "opacity-50")}
      />
      <NumberField {...props} className="w-20 shrink-0" />
    </span>
  );
}

const DIAL = 44;

/** Degrees clockwise from the top of the dial `el` for a pointer over it. */
function pointerAngle(el: HTMLElement, e: PointerEvent): number {
  const box = el.getBoundingClientRect();
  const x = e.clientX - (box.left + box.width / 2);
  const y = e.clientY - (box.top + box.height / 2);
  return ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
}

/** A dial for a number in degrees: 0 at the top, clockwise. */
export function AngleControl(props: ControlProps) {
  const { panel, param, label, disabled } = props;
  const t = useTranslations("plugins.parameters");
  const { key } = param;
  const [min, max] = rangeOf(param, [0, 360]);
  const value = panel.number(key);
  const ref = useRef<HTMLDivElement>(null);
  const point = (e: PointerEvent) => {
    const angle = ref.current ? pointerAngle(ref.current, e) : 0;
    // A range below zero reads the left half as negative.
    panel.stage(key, min < 0 && angle > 180 ? angle - 360 : angle);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const steps = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (steps === undefined || disabled) return;
    e.preventDefault();
    panel.nudge(key, steps);
  };
  return (
    <span className="flex items-center justify-end gap-2">
      <div
        ref={ref}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={value === undefined ? t("notSet") : panel.text(key, value)}
        aria-disabled={disabled || undefined}
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          point(e);
        }}
        onPointerMove={(e) => {
          if (!disabled && e.buttons === 1) point(e);
        }}
        onPointerUp={() => panel.release(key)}
        onKeyDown={onKeyDown}
        onKeyUp={() => panel.release(key)}
        className={cn("focus-ring shrink-0 touch-none rounded-full", disabled ? "opacity-50" : "cursor-pointer")}
      >
        <svg width={DIAL} height={DIAL} viewBox="-22 -22 44 44" aria-hidden>
          <circle r={20} className="fill-bg-tertiary stroke-border-strong" />
          <path d="M0 -20v4M20 0h-4M0 20v-4M-20 0h4" className="stroke-text-tertiary" />
          {value !== undefined && (
            <g transform={`rotate(${value})`}>
              <path d="M0 0V-13" className="stroke-accent-primary" strokeWidth={2.5} strokeLinecap="round" />
              <circle cy={-14} r={3.5} className="fill-accent-primary" />
            </g>
          )}
          <circle r={2} className="fill-text-primary" />
        </svg>
      </div>
      <NumberField {...props} className="w-20 shrink-0" />
    </span>
  );
}
