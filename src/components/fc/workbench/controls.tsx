"use client";

/**
 * @module fc/workbench/controls
 * @description The controls of a page with a configuration table of its own:
 * the same 36 px row a parameter gets, and the bare cells a table uses.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";
import { Select, type SelectOption } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import { ParamNumberInput } from "../shared/ParamNumberInput";

const INPUT = "h-7 w-full min-w-0 rounded-md border border-border-default bg-bg-tertiary px-2 text-xs text-text-primary focus-ring disabled:cursor-not-allowed disabled:opacity-50";

/** A table's head and body cells, so every configuration table reads the same. */
export const TABLE = "w-full border-separate border-spacing-x-2 border-spacing-y-1 text-xs [&_th]:text-left [&_th]:font-medium [&_th]:text-text-tertiary [&_td]:align-middle";

export function Row({ label, help, changed, children }: { label: string; help?: string; changed?: boolean; children: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center gap-2 py-1">
      <div className="flex min-w-0 flex-1 items-center gap-1.5 text-ui leading-tight">
        {changed && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent-primary" />}
        <span className={changed ? "text-text-primary" : "text-text-secondary"}>{label}</span>
        {help && <HelpTip subject={label}>{help}</HelpTip>}
      </div>
      <div className="flex w-[46%] min-w-32 max-w-52 shrink-0 items-center justify-end gap-2">{children}</div>
    </div>
  );
}

export function NumberCell({ label, value, onChange, min, max, step = 1, scale = 1, integer = true, unit, format, disabled, className }: {
  label: string;
  /** The stored number; `scale` turns it into the shown one. */
  value: number;
  onChange: (value: number) => void;
  /** Limits of the shown number; what is typed beyond them stops there. */
  min?: number;
  max?: number;
  step?: number | "any";
  scale?: number;
  integer?: boolean;
  /** Kept without one ("") where the numbers below it have units, so they line up. */
  unit?: string;
  format?: (value: number) => string;
  disabled?: boolean;
  className?: string;
}) {
  const clamp = (v: number) => Math.min(max === undefined ? Infinity : max / scale, Math.max(min === undefined ? -Infinity : min / scale, v));
  return (
    <>
      <ParamNumberInput
        aria-label={label}
        value={value}
        onStage={(v) => onChange(integer ? Math.round(clamp(v)) : clamp(v))}
        scale={scale}
        integer={integer}
        format={format}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        className={cn(INPUT, "text-right font-mono tabular-nums", className)}
      />
      {unit !== undefined && <span className="w-12 shrink-0 truncate text-2xs text-text-tertiary">{unit}</span>}
    </>
  );
}

export function SelectCell({ label, value, options, onChange, disabled, className }: {
  label: string;
  value: number;
  options: SelectOption[];
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
}) {
  // A code this build does not name stays visible and selected.
  const known = options.some((o) => o.value === String(value));
  return (
    <div className={cn("min-w-0 flex-1", className)}>
      <Select
        compact
        ariaLabel={label}
        options={known ? options : [...options, { value: String(value), label: String(value) }]}
        value={String(value)}
        searchable={options.length > 12}
        disabled={disabled}
        onChange={(v) => onChange(Number(v))}
      />
    </div>
  );
}

/** A switch whose name is in the row or column beside it. */
export function ToggleCell({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return <Toggle label={label} checked={checked} disabled={disabled} onChange={onChange} className="[&>span:first-child]:sr-only" />;
}

export function RemoveButton({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return <Button variant="ghost" size="icon" aria-label={label} title={label} disabled={disabled} onClick={onClick}><Trash2 size={13} /></Button>;
}

/** Options from names in code order. */
export const optionsFrom = (names: readonly string[]): SelectOption[] => names.map((label, code) => ({ value: String(code), label }));

/** `list` with entry `index` changed. */
export const replaceAt = <T,>(list: readonly T[], index: number, patch: Partial<T>): T[] =>
  list.map((entry, i) => (i === index ? { ...entry, ...patch } : entry));

export const removeAt = <T,>(list: readonly T[], index: number): T[] => list.filter((_, i) => i !== index);

/** A coordinate as text: seven decimals, about a centimetre. */
export const asDegrees = (value: number): string => value.toFixed(7);
