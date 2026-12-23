"use client";

/**
 * @module fc/workbench/FieldRow
 * @description One parameter in one 36 px row: label, info tip, control and
 * unit. A changed row carries a dot and the value it had. A value outside the
 * documented range is marked where it is typed.
 * @license GPL-3.0-only
 */

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { BitmaskEditor } from "@/components/ui/bitmask-editor";
import { HelpTip } from "@/components/ui/help-tip";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { decodeBitmaskFlags, formatParamNumber } from "@/lib/protocol/param-display";
import { describeRefusal } from "@/lib/protocol/param-fixed-limits";
import { isFrameGeometryParam } from "@/lib/fc/frame-geometry-params";
import { cn } from "@/lib/utils";
import { ParamNumberInput } from "../shared/ParamNumberInput";
import { FieldInfo } from "./FieldInfo";
import type { PageField } from "./use-page-fields";
import type { PageModel } from "./page-model";

const INPUT = "h-7 w-full min-w-0 rounded-md border bg-bg-tertiary px-2 text-right font-mono text-xs tabular-nums text-text-primary focus-ring disabled:cursor-not-allowed disabled:opacity-50";

/** Whether a field may be edited now, and why not while the vehicle may be armed. */
export function useFieldLock(field: PageField): { locked: boolean; reason: string | undefined } {
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const armed = isHardBlocked && isFrameGeometryParam(field.param);
  return { locked: armed || field.meta?.readOnly === true, reason: armed ? hardBlockMessage : undefined };
}

export function FieldRow({ field, model }: { field: PageField; model: PageModel }) {
  const t = useTranslations("fcWorkbench");
  const { locked, reason } = useFieldLock(field);
  const { param, label, unit, problem } = field;
  const problemId = useId();
  const changed = model.dirty.has(param);
  const numeric = field.kind === "number" || field.kind === "slider";
  const before = changed ? model.previous(param) : undefined;
  return (
    <div
      data-param={param}
      title={reason}
      className="flex min-h-9 flex-wrap items-center gap-x-2 rounded-md py-1"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="min-w-0 text-ui leading-tight text-text-secondary">
          {changed && <span aria-hidden className="mr-1.5 inline-block size-1.5 rounded-full bg-accent-primary align-middle" />}
          <span className={cn(changed && "text-text-primary")}>{label}</span>
          {before !== undefined && (
            <span className="block text-2xs text-text-tertiary">{t("was", { value: field.format(before) })}</span>
          )}
        </span>
        <HelpTip subject={label}><FieldInfo name={param} metadata={model.metadata} /></HelpTip>
      </div>
      <div className={cn("flex shrink-0 items-center gap-2", numeric ? "w-[42%] min-w-32" : "w-[46%] max-w-52 min-w-32", field.kind === "number" && "max-w-46", field.kind === "slider" && "max-w-64")}>
        <FieldControl field={field} model={model} locked={locked} describedBy={problem && problemId} />
        {/* Kept without a unit too, so the numbers of a card line up. */}
        {numeric && <span className="w-12 shrink-0 truncate text-2xs text-text-tertiary" title={unit}>{unit}</span>}
      </div>
      {problem && <p id={problemId} className="basis-full text-2xs text-status-error">{problem}</p>}
    </div>
  );
}

export function FieldControl({ field, model, locked, describedBy }: {
  field: PageField;
  model: PageModel;
  locked: boolean;
  /** The element that says what is wrong with the value. */
  describedBy?: string;
}) {
  const t = useTranslations("fcWorkbench");
  const [editingBits, setEditingBits] = useState(false);
  const { param, label, kind, meta, values: options, bitmask, scale, step, onValue } = field;
  const value = model.values.get(param);
  const set = (next: number) => model.set(param, next);

  if (value === undefined) {
    return model.loading
      ? <span className="h-7 w-full animate-pulse rounded-md bg-bg-tertiary" />
      : <span className="ml-auto text-xs text-text-tertiary">{t("notRead")}</span>;
  }

  const range = meta?.range;
  // The vehicle's own value may lie outside the advised range, as many
  // defaults do; only an edit is judged.
  const refused = model.dirty.has(param) ? describeRefusal(param, value, meta) : null;
  const wrong = refused !== null || field.problem !== undefined;

  switch (kind) {
    case "toggle":
      return (
        // With a number of its own the switch is on at that number only.
        <Toggle label={label} checked={onValue === undefined ? value !== 0 : value === onValue} disabled={locked}
          onChange={(on) => set(on ? onValue ?? 1 : 0)}
          className="ml-auto [&>span:first-child]:sr-only" />
      );
    case "enum": {
      const choices = [...options!].sort((a, b) => a[0] - b[0]).map(([code, text]) => ({ value: String(code), label: text }));
      if (!options!.has(value)) choices.push({ value: String(value), label: t("unlisted", { value }) });
      return (
        <div className="min-w-0 flex-1">
          <Select compact ariaLabel={label} options={choices} value={String(value)} disabled={locked}
            searchable={choices.length > 12} onChange={(v) => set(Number(v))} />
        </div>
      );
    }
    case "bitmask": {
      const { set: on, unknownBits } = decodeBitmaskFlags(value, bitmask!);
      const names = [...on, ...unknownBits.map((bit) => `bit ${bit}`)];
      return (
        <>
          <button type="button" disabled={locked} aria-label={label} title={names.join(", ") || undefined}
            onClick={() => setEditingBits(true)}
            className="h-7 min-w-0 flex-1 cursor-pointer truncate rounded-md border border-border-default bg-bg-tertiary px-2 text-left text-xs text-text-primary focus-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            {names.length === 0 ? t("noneSelected") : names.length === 1 ? names[0] : t("selected", { count: names.length })}
          </button>
          <BitmaskEditor open={editingBits} onClose={() => setEditingBits(false)} title={label}
            bitmask={new Map(bitmask)} value={value} onApply={set} />
        </>
      );
    }
    default: {
      const number = (
        <ParamNumberInput
          value={value}
          onStage={set}
          scale={scale}
          integer={model.isInteger(param)}
          aria-label={label}
          aria-invalid={wrong || undefined}
          aria-describedby={describedBy}
          title={refused ?? field.problem}
          disabled={locked}
          min={range && field.shown(range.min)}
          max={range && field.shown(range.max)}
          step={step ?? (meta?.increment ? field.shown(meta.increment) : "any")}
          className={cn(INPUT, wrong ? "border-status-error" : "border-border-default", kind === "slider" && "w-16! shrink-0")}
        />
      );
      if (kind !== "slider" || !range) return number;
      return (
        <>
          <Slider
            label={label}
            value={field.shown(value)}
            min={field.shown(range.min)}
            max={field.shown(range.max)}
            step={step ?? field.shown(meta?.increment ?? (range.max - range.min) / 100)}
            defaultMark={meta?.defaultValue === undefined ? undefined : field.shown(meta.defaultValue)}
            valueText={`${formatParamNumber(field.shown(value))} ${field.unit ?? ""}`.trim()}
            disabled={locked}
            onChange={(next) => set(next / scale)}
          />
          {number}
        </>
      );
    }
  }
}
