"use client";

/**
 * One parameter in the raw grid: its value with an editor that opens in place,
 * and what the documentation says about it.
 *
 * @module fc/parameters/ParameterRow
 * @license GPL-3.0-only
 */

import { memo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp, HardDrive, Lock, RotateCw, Undo2 } from "lucide-react";
import { parseNumber } from "@/lib/formats/param-file-parser";
import { refusalText, plainWords } from "@/lib/fc/param-judgement";
import { formatParamDisplayValue, formatParamNumber } from "@/lib/protocol/param-display";
import { differsFromDefault } from "@/lib/protocol/param-defaults";
import { getParamDocUrlFromContext, type ParamDocContext } from "@/lib/protocol/param-docs";
import { paramRangeWarning, paramRefusal, type ParamLimits } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { MAV_PARAM_TYPE_LABELS } from "@/lib/protocol/param-value-codec";
import type { FirmwareType, ParameterValue } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import type { ParamColumnVisibility } from "@/stores/settings-store";
import { EnumSelect } from "./EnumSelect";
import { ParamStar } from "./ParamStar";
import { ParamTooltip } from "./ParamTooltip";
import { isReadOnly } from "./parameter-grid-utils";

const STEP = "cursor-pointer rounded-sm p-0 leading-none text-text-tertiary hover:text-text-primary focus-ring";
const ICON = "shrink-0 cursor-pointer rounded-sm p-0.5 text-text-tertiary transition-colors hover:text-accent-primary focus-ring";

interface ParameterRowProps {
  param: ParameterValue;
  meta: ParamMetadata | undefined;
  firmware: FirmwareType | null;
  /** The staged value; undefined without one. */
  staged: number | undefined;
  /** Written to the vehicle's memory and not stored yet. */
  unstored: boolean;
  defaultValue: number | undefined;
  favourite: boolean;
  focused: boolean;
  columns: ParamColumnVisibility;
  template: string;
  start: number;
  rowIndex: number;
  docContext: ParamDocContext | null;
  docsLinkLabel: string | undefined;
  onStage: (name: string, value: number) => void;
  onUnstage: (name: string) => void;
  onToggleFavourite: (name: string) => void;
  onEditBits: (name: string) => void;
}

export const ParameterRow = memo(function ParameterRow({
  param, meta, firmware, staged, unstored, defaultValue, favourite, focused, columns: vis, template, start, rowIndex,
  docContext, docsLinkLabel, onStage, onUnstage, onToggleFavourite, onEditBits,
}: ParameterRowProps) {
  const t = useTranslations("parameters");
  const tRow = useTranslations("fcPanels.parameterGrid");
  const tLimits = useTranslations("panelCommit.limits");
  const { name } = param;
  const edited = staged !== undefined;
  const value = staged ?? param.value;
  const readOnly = param.text !== undefined || isReadOnly(name, meta);
  const options = meta?.values?.size ? meta.values : undefined;
  const hasBits = Boolean(meta?.bitmask?.size);
  const nonDefault = defaultValue !== undefined && differsFromDefault(value, defaultValue);
  const limits: ParamLimits = { meta, type: param.type, firmware };

  /** What is wrong with a value, in a sentence; null when nothing is. */
  const noteOn = (candidate: number): { text: string; refused: boolean } | null => {
    const refusal = paramRefusal(name, candidate, limits);
    const range = paramRangeWarning(name, candidate, limits);
    const { show } = plainWords(name, meta);
    if (refusal) return { text: refusalText(refusal, show, tLimits), refused: true };
    return range && { text: tRow("outsideRange", { min: show(range.min), max: show(range.max) }), refused: false };
  };
  const note = edited ? noteOn(value) : null;

  /** The text being typed; null while the value is shown. */
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const typed = draft === null ? null : parseNumber(draft);
  const typedNote = typed === null ? null : noteOn(typed);

  const open = () => {
    if (readOnly) return;
    if (hasBits) return onEditBits(name);
    setInvalid(false);
    setDraft(formatParamNumber(value));
    requestAnimationFrame(() => input.current?.focus());
  };
  const close = () => setDraft(null);
  const commit = (leaving: boolean) => {
    if (draft === null) return;
    // "1,5" is not 1. Leaving keeps the value there was; Enter says what is wrong.
    if (typed === null) return leaving ? close() : setInvalid(true);
    close();
    onStage(name, typed);
  };
  const step = (by: number) => {
    const next = Number((value + by).toFixed(10));
    if (!meta?.range || (next >= meta.range.min && next <= meta.range.max)) onStage(name, next);
  };

  const range = meta?.range ? `${formatParamNumber(meta.range.min)} .. ${formatParamNumber(meta.range.max)}` : undefined;
  const shown = param.text ?? formatParamDisplayValue(value, meta);
  const cell = "min-w-0 px-3";
  return (
    <div
      role="row"
      aria-rowindex={rowIndex}
      data-param-focus={focused ? "true" : undefined}
      tabIndex={focused ? -1 : undefined}
      aria-current={focused ? "true" : undefined}
      className={cn(
        "absolute inset-x-0 top-0 grid h-8 items-center border-b border-border-default transition-colors",
        focused ? "bg-accent-primary/15 outline outline-1 outline-accent-primary"
          : edited ? "bg-status-warning/5"
          : unstored ? "bg-status-serious/8"
          : nonDefault && "shadow-[inset_2px_0_0] shadow-accent-primary bg-accent-primary/5",
      )}
      style={{ transform: `translateY(${start}px)`, gridTemplateColumns: template }}
    >
      <div role="cell" className="text-center"><ParamStar name={name} on={favourite} onToggle={onToggleFavourite} /></div>
      {vis.index && <div role="cell" className="px-3 font-mono text-text-tertiary">{param.index}</div>}
      {vis.name && (
        <div role="rowheader" className={cn("truncate font-mono", cell, nonDefault && !edited ? "text-accent-primary" : "text-text-primary")}>
          <div className="flex items-center gap-1">
            <ParamTooltip meta={meta} docUrl={getParamDocUrlFromContext(name, docContext)} docsLinkLabel={docsLinkLabel}>
              <span className="min-w-0 cursor-default truncate" title={name}>{name}</span>
            </ParamTooltip>
            {readOnly && <Lock size={10} role="img" aria-label={t("readOnly")} className="shrink-0 text-text-tertiary" />}
          </div>
        </div>
      )}
      {vis.description && <div role="cell" className={cn("truncate text-text-secondary", cell)} title={meta?.description}>{meta?.humanName || meta?.description || "—"}</div>}
      {vis.value && (
        <div role="cell" className={cn("flex items-center gap-1 overflow-hidden", cell)}>
          {draft !== null && options ? (
            <EnumSelect values={options} value={value} onChange={(next) => onStage(name, next)} onClose={close} />
          ) : draft !== null ? (
            <>
              <input
                ref={input}
                type="text"
                inputMode="decimal"
                aria-label={name}
                aria-invalid={invalid || typedNote?.refused || undefined}
                value={draft}
                onChange={(e) => { setDraft(e.target.value); setInvalid(false); }}
                onKeyDown={(e) => { if (e.key === "Enter") commit(false); if (e.key === "Escape") close(); }}
                onBlur={() => commit(true)}
                title={typedNote?.text}
                className={cn(
                  "h-6 min-w-0 flex-1 rounded-sm border bg-bg-tertiary px-1.5 font-mono text-xs text-text-primary focus:outline-none",
                  invalid || typedNote?.refused ? "border-status-error" : typedNote ? "border-status-warning" : "border-accent-primary",
                )}
              />
              {invalid && <span role="alert" className="shrink-0 text-2xs text-status-error">{t("notANumber")}</span>}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={open}
                aria-disabled={readOnly || undefined}
                title={readOnly ? `${shown} · ${t("readOnly")}` : note?.text ?? (unstored && !edited ? tRow("ramOnlyNotFlashed") : shown)}
                className={cn(
                  "flex h-6 min-w-0 flex-1 items-center gap-1 rounded-sm px-1.5 text-left font-mono transition-colors focus-ring",
                  readOnly ? "cursor-not-allowed text-text-tertiary" : "cursor-pointer hover:bg-bg-tertiary",
                  !readOnly && (note?.refused ? "border border-status-error text-status-error"
                    : note ? "border border-status-warning/60 bg-status-warning/5 text-status-warning"
                    : edited ? "border border-status-warning/40 text-status-warning"
                    : unstored ? "border border-status-serious/40 text-status-serious" : "text-text-primary"),
                )}
              >
                <span className="truncate">{shown}</span>
                {note && <span aria-hidden className="text-2xs">!</span>}
                {unstored && !edited && <HardDrive size={10} aria-hidden className="shrink-0 text-status-serious" />}
              </button>
              {!readOnly && meta?.increment && !options && !hasBits && (
                <span className="flex flex-col">
                  <button type="button" aria-label={t("increase", { name })} onClick={() => step(meta.increment!)} className={STEP}><ChevronUp size={10} aria-hidden /></button>
                  <button type="button" aria-label={t("decrease", { name })} onClick={() => step(-meta.increment!)} className={STEP}><ChevronDown size={10} aria-hidden /></button>
                </span>
              )}
              {edited && <button type="button" aria-label={t("takeBack", { name })} title={t("takeBack", { name })} onClick={() => onUnstage(name)} className={ICON}><Undo2 size={10} aria-hidden /></button>}
              {nonDefault && !readOnly && (
                <button type="button" aria-label={t("setDefault", { name })} title={t("setDefault", { name })} onClick={() => onStage(name, defaultValue)} className={ICON}><RotateCw size={10} aria-hidden /></button>
              )}
              {defaultValue !== undefined && (
                <span className="shrink-0 font-mono text-2xs text-text-tertiary" title={t("defaultIs", { value: formatParamNumber(defaultValue) })}>d:{formatParamNumber(defaultValue)}</span>
              )}
            </>
          )}
        </div>
      )}
      {vis.options && (
        <div role="cell" className={cn("overflow-hidden", cell)}>
          {hasBits ? (
            <button type="button" onClick={() => onEditBits(name)} className="h-5 cursor-pointer rounded-sm border border-border-default px-2 text-2xs whitespace-nowrap text-text-secondary transition-colors hover:bg-bg-tertiary focus-ring">
              {t("setBitmask")}
            </button>
          ) : options ? (
            <button
              type="button"
              onClick={open}
              disabled={readOnly}
              title={[...options].map(([code, label]) => `${code}: ${label}`).join("\n")}
              className="w-full cursor-pointer truncate text-left font-mono text-text-tertiary hover:text-text-secondary focus-ring disabled:cursor-default"
            >
              {[...options].map(([code, label]) => `${code}:${label}`).join(" ")}
            </button>
          ) : <span className="text-text-tertiary">—</span>}
        </div>
      )}
      {vis.range && (
        <div role="cell" data-testid="param-range-cell" className="min-w-0 truncate px-3 font-mono whitespace-nowrap text-text-tertiary" title={range}>{range ?? "—"}</div>
      )}
      {vis.units && <div role="cell" className={cn("truncate text-text-tertiary", cell)} title={meta?.units}>{meta?.units || "—"}</div>}
      {vis.type && <div role="cell" className="px-3 font-mono text-text-tertiary">{MAV_PARAM_TYPE_LABELS[param.type] ?? `T${param.type}`}</div>}
    </div>
  );
});
