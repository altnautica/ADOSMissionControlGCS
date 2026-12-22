"use client";

/**
 * @module fc/shared/ParamFieldRow
 * @description One parameter as a labelled row: a bit editor, a list of the
 * parameter's own options or a number, chosen from its metadata, with an
 * optional slider. A parameter the vehicle did not report says so and cannot
 * be edited, so a stand-in value never reaches the vehicle.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BitmaskEditor } from "@/components/ui/bitmask-editor";
import { useParamLabel } from "@/hooks/use-param-label";
import { resolveParamName } from "@/lib/fc/param-renames";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { summarizeBitmask } from "@/lib/protocol/param-display";
import { cn } from "@/lib/utils";
import { EnumSelect } from "../parameters/EnumSelect";
import { ParamFieldLabel } from "../parameters/ParamFieldLabel";
import { ParamNumberInput } from "./ParamNumberInput";

export interface ParamRowField {
  param: string;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  /** Type a number even though the metadata names some values (a pin). */
  asNumber?: boolean;
  /** Options or bits for a parameter whose metadata does not list them. */
  values?: ReadonlyMap<number, string>;
  bits?: Map<number, string>;
}

/** What a page hands every row it renders. */
export interface ParamRowContext {
  params: ReadonlyMap<string, number>;
  dirtyParams: ReadonlySet<string>;
  metadata: ReadonlyMap<string, ParamMetadata>;
  hasLoaded: boolean;
  setLocalValue: (name: string, value: number) => void;
}

interface ParamFieldRowProps extends ParamRowField {
  page: ParamRowContext;
  /** Show a slider over min..max beside the number. */
  slider?: boolean;
  locked?: boolean;
  lockedReason?: string;
  /** Width of the label column. */
  labelWidth?: number;
}

export function ParamFieldRow({
  param: current, label, min, max, step, asNumber = false, values, bits, page, slider = false, locked = false, lockedReason, labelWidth = 200,
}: ParamFieldRowProps) {
  const t = useTranslations("fcShared");
  const { paramName } = useParamLabel();
  const [editingBits, setEditingBits] = useState(false);
  const { name: param } = resolveParamName(current, page.params);
  const native = paramName(param);
  const meta = page.metadata.get(native) ?? page.metadata.get(param);
  const value = page.params.get(param);
  const stage = (next: number) => page.setLocalValue(param, next);
  const border = page.dirtyParams.has(param) ? "border-status-warning" : "border-border-default";
  const title = locked ? lockedReason : undefined;
  const bitmask = meta?.bitmask?.size ? meta.bitmask : bits;
  const options = meta?.values?.size ? meta.values : values;

  let control;
  if (value === undefined) {
    control = (
      <span className="text-xs font-mono text-text-tertiary">{page.hasLoaded ? t("notPresent") : "—"}</span>
    );
  } else if (bitmask?.size) {
    control = (
      <>
        <button
          type="button"
          disabled={locked}
          title={title}
          onClick={() => setEditingBits(true)}
          className={cn(
            "w-full h-7 truncate px-1.5 bg-bg-tertiary border text-xs font-mono text-text-primary text-left focus:outline-none hover:border-accent-primary transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            border,
          )}
        >
          {summarizeBitmask(value, bitmask)}
        </button>
        <BitmaskEditor
          open={editingBits}
          onClose={() => setEditingBits(false)}
          title={native}
          bitmask={bitmask}
          value={value}
          onApply={stage}
        />
      </>
    );
  } else if (options?.size && !slider && !asNumber) {
    control = <EnumSelect values={options} value={value} onChange={stage} disabled={locked} />;
  } else {
    const number = (
      <ParamNumberInput
        value={value}
        onStage={stage}
        aria-label={label}
        disabled={locked}
        title={title}
        min={meta?.range?.min ?? min}
        max={meta?.range?.max ?? max}
        step={step ?? meta?.increment ?? "any"}
        className={cn(
          "w-full h-7 px-1.5 bg-bg-tertiary border text-xs font-mono text-text-primary text-right focus:outline-none focus:border-accent-primary transition-colors",
          border,
        )}
      />
    );
    control = slider && min !== undefined && max !== undefined ? (
      <div className="grid grid-cols-[1fr_80px] items-center gap-3">
        <div className="relative">
          <input
            type="range" min={min} max={max} step={step} value={value} aria-label={label} disabled={locked}
            onChange={(e) => stage(Number(e.target.value))}
            className="w-full h-1.5 bg-bg-tertiary appearance-none cursor-pointer accent-accent-primary [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:bg-accent-primary [&::-webkit-slider-thumb]:cursor-pointer"
          />
          <div className="flex justify-between text-2xs text-text-tertiary font-mono mt-0.5"><span>{min}</span><span>{max}</span></div>
        </div>
        {number}
      </div>
    ) : number;
  }

  return (
    <div className="grid items-center gap-3" style={{ gridTemplateColumns: `${labelWidth}px 1fr` }}>
      <ParamFieldLabel label={label} param={native} meta={meta} />
      {control}
    </div>
  );
}
