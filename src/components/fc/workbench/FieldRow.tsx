"use client";

/**
 * @module fc/workbench/FieldRow
 * @description One parameter in one 36 px row: label, info tip, control and
 * unit. A changed row carries a dot and the value it had. A value outside the
 * documented range is marked where it is typed.
 * @license GPL-3.0-only
 */

import { useId, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ListChecks } from "lucide-react";
import { BitmaskEditor } from "@/components/ui/bitmask-editor";
import { HelpTip } from "@/components/ui/help-tip";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { decodeBitmaskFlags, formatParamNumber, optionCode } from "@/lib/protocol/param-display";
import { isFrameGeometryParam } from "@/lib/fc/frame-geometry-params";
import { cn } from "@/lib/utils";
import { ParamNumberInput } from "../shared/ParamNumberInput";
import { useLockReasonId } from "./ArmedFields";
import { FieldInfo } from "./FieldInfo";
import { shownNumber, type PageField } from "./use-page-fields";
import type { PageModel } from "./page-model";

const INPUT = "h-7 w-full min-w-0 rounded-md border bg-bg-tertiary px-2 text-right font-mono text-xs tabular-nums text-text-primary focus-ring disabled:cursor-not-allowed disabled:opacity-50";

/** Whether a field may be edited now, and why not while the vehicle may be armed. */
export function useFieldLock(field: PageField): { locked: boolean; reason: string | undefined } {
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const armed = isHardBlocked && isFrameGeometryParam(field.param);
  return { locked: armed || field.meta?.readOnly === true, reason: armed ? hardBlockMessage : undefined };
}

export interface FieldNote {
  text: string;
  tone: "error" | "warning" | "muted";
}

const NOTE_TONE = { error: "text-status-error", warning: "text-status-warning", muted: "text-text-tertiary" } as const;
export const noteClass = ({ tone }: FieldNote) => cn("text-2xs", NOTE_TONE[tone]);

/** What there is to say about a field's value: what is wrong with an edit, else what the vehicle made of the last save. */
export function useFieldNote(model: PageModel): (field: PageField) => FieldNote | null {
  const t = useTranslations("fcWorkbench");
  return (field) => {
    const wrong = model.judge(field.param);
    if (wrong) {
      const limits = "min" in wrong ? { min: shownNumber(field, wrong.min), max: shownNumber(field, wrong.max) } : undefined;
      return { text: t(`limits.${wrong.kind}`, limits), tone: wrong.refused ? "error" : "warning" };
    }
    if (field.problem) return { text: field.problem, tone: "error" };
    const settled = model.settledAt(field.param);
    return settled ? { text: t("settled", { value: field.format(settled.held) }), tone: "warning" } : null;
  };
}

/** A label with its info icon. The label keeps the icon's room after its last word, so the icon never starts a line of its own. */
export function TippedLabel({ subject, tip, className, children }: { subject: string; tip: ReactNode; className?: string; children: ReactNode }) {
  return (
    <>
      <span className="pr-5"><span className={className}>{children}</span></span>
      <HelpTip subject={subject} className="-ml-4 align-[-3px]">{tip}</HelpTip>
    </>
  );
}

/** A list starts where a number does and grows to the left for a longer name. */
const LIST_WIDTH = "w-auto min-w-[clamp(8rem,40%,13rem)] max-w-[70%]";
const CONTROL_WIDTH = {
  number: "w-[40%] min-w-32 max-w-52", slider: "w-[55%] min-w-32 max-w-96", toggle: "min-w-9", enum: LIST_WIDTH, bitmask: LIST_WIDTH,
} as const;

export function FieldRow({ field, model }: { field: PageField; model: PageModel }) {
  const t = useTranslations("fcWorkbench");
  const { locked, reason } = useFieldLock(field);
  const { param, label, unit } = field;
  const said = useFieldNote(model)(field);
  // Its card says once why it is locked.
  const reasonId = useLockReasonId();
  const note: FieldNote | null = said ?? (reason && !reasonId ? { text: reason, tone: "muted" } : null);
  const noteId = useId();
  const changed = model.dirty.has(param);
  const numeric = field.kind === "number" || field.kind === "slider";
  const before = changed ? model.previous(param) : undefined;
  return (
    <div
      data-param={param}
      className={cn("flex min-h-9 flex-wrap items-center gap-x-2 rounded-md py-1", field.kind === "slider" && "col-span-full")}
    >
      <span className="min-w-0 flex-1 text-ui leading-tight break-words text-text-secondary">
        {changed && <span aria-hidden className="mr-1.5 inline-block size-1.5 rounded-full bg-accent-primary align-middle" />}
        <TippedLabel subject={label} className={cn(changed && "text-text-primary")} tip={<FieldInfo name={param} metadata={model.metadata} field={field} />}>
          {label}
        </TippedLabel>
        {before !== undefined && (
          <span className="block text-2xs text-text-tertiary">{t("was", { value: field.format(before) })}</span>
        )}
      </span>
      <div className={cn("flex shrink-0 items-center gap-2", CONTROL_WIDTH[field.kind])}>
        <FieldControl field={field} model={model} locked={locked} note={note} describedBy={note ? noteId : reason && reasonId} />
        {/* Kept without a unit too, so the numbers of a card line up. */}
        {numeric && <span className="w-12 shrink-0 truncate text-2xs text-text-tertiary" title={unit}>{unit}</span>}
      </div>
      {note && <p id={noteId} className={cn("basis-full", noteClass(note))}>{note.text}</p>}
    </div>
  );
}

export function FieldControl({ field, model, locked, note, describedBy }: {
  field: PageField;
  model: PageModel;
  locked: boolean;
  /** What `useFieldNote` says about the value. */
  note?: FieldNote | null;
  /** The element that shows the note. */
  describedBy?: string;
}) {
  const t = useTranslations("fcWorkbench");
  const tParameters = useTranslations("parameters");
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

  switch (kind) {
    case "toggle":
      return (
        // With a number of its own the switch is on at that number only.
        <Toggle label={label} checked={onValue === undefined ? value !== 0 : value === onValue} disabled={locked}
          onChange={(on) => set(on ? onValue ?? 1 : 0)}
          className="ml-auto [&>span:first-child]:sr-only" />
      );
    case "enum": {
      // The vehicle's 0.10000000149 is the option 0.1.
      const chosen = optionCode(options!, value);
      const choices = [...options!].sort((a, b) => a[0] - b[0]).map(([code, text]) => ({ value: String(code), label: text }));
      if (chosen === undefined) choices.push({ value: String(value), label: t("unlisted", { value }) });
      return (
        <div className="min-w-0 flex-1">
          <Select compact ariaLabel={label} options={choices} value={String(chosen ?? value)} disabled={locked}
            searchable={choices.length > 12} onChange={(v) => set(Number(v))} />
        </div>
      );
    }
    case "bitmask": {
      const { set: on, unknownBits } = decodeBitmaskFlags(value, bitmask!);
      const names = [...on, ...unknownBits.map((bit) => tParameters("unknownBit", { bit }))];
      return (
        <>
          <button type="button" data-bitmask disabled={locked} aria-label={label} aria-describedby={describedBy} title={names.join(", ") || undefined}
            onClick={() => setEditingBits(true)}
            className="flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-md border border-border-default bg-bg-tertiary px-2 text-left text-xs text-text-primary focus-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="min-w-0 flex-1 truncate">
              {names.length === 0 ? t("noneSelected") : names.length === 1 ? names[0] : t("selected", { count: names.length })}
            </span>
            <ListChecks size={14} className="shrink-0 text-text-tertiary" aria-hidden />
          </button>
          <BitmaskEditor open={editingBits} onClose={() => setEditingBits(false)} title={label}
            bitmask={new Map(bitmask)} value={value} onApply={(bits) => set(model.storedBits(param, bits))} />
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
          aria-invalid={note?.tone === "error" || undefined}
          aria-describedby={describedBy}
          title={note?.text}
          disabled={locked}
          min={range && field.shown(range.min)}
          max={range && field.shown(range.max)}
          step={step ?? (meta?.increment ? field.shown(meta.increment) : "any")}
          className={cn(INPUT, note?.tone === "error" ? "border-status-error" : note?.tone === "warning" ? "border-status-warning" : "border-border-default", kind === "slider" && "w-16! shrink-0")}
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
