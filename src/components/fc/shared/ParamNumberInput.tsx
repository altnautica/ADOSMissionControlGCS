"use client";

/**
 * @module fc/shared/ParamNumberInput
 * @description The number inputs of the FC pages. A value is staged as it is
 * typed, but text that is not a number stages nothing: clearing a field puts
 * the value it had back, so an emptied gain can never be saved as 0. A value
 * the vehicle never reported shows as not present, never as a number.
 * @license GPL-3.0-only
 */

import { useRef, useState, type ChangeEvent, type ComponentProps, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { formatParamNumber } from "@/lib/protocol/param-display";

interface NumberDraftOptions {
  /** Stored value; undefined when the vehicle has not reported it. */
  value: number | undefined;
  onStage: (value: number) => void;
  /** Displayed units per stored unit (0.01 shows centivolts as volts). */
  scale?: number;
  /** The stored value is an integer. */
  integer?: boolean;
  /** Text for a value that is not a 32-bit parameter (a coordinate). */
  format?: (value: number) => string;
}

/** Text the operator is typing, held only while it still belongs to the staged value. */
function useNumberDraft({ value, onStage, scale = 1, integer = false, format = formatParamNumber }: NumberDraftOptions) {
  const [draft, setDraft] = useState<{ text: string; staged: number | undefined } | null>(null);
  /** The value when typing began: what an emptied field goes back to. */
  const before = useRef(value);
  const typing = draft !== null && draft.staged === value;
  const shown = value === undefined ? "" : format(scale === 1 ? value : Number((value * scale).toPrecision(9)));

  return {
    value: typing ? draft.text : shown,
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      if (!typing) before.current = value;
      const text = e.target.value;
      const typed = text.trim() === "" ? NaN : Number(text);
      const stored = integer ? Math.round(typed / scale) : typed / scale;
      const next = Number.isFinite(stored) ? stored : before.current;
      setDraft({ text, staged: next });
      if (next !== undefined && next !== value) onStage(next);
    },
    onBlur: () => setDraft(null),
  };
}

/** A bare number input, for a page that lays out its own label. */
export function ParamNumberInput({
  value, onStage, scale, integer, format, ...rest
}: NumberDraftOptions & Omit<ComponentProps<"input">, "value" | "onChange" | "onBlur" | "type">) {
  const draft = useNumberDraft({ value, onStage, scale, integer, format });
  return (
    <input {...rest} {...draft} type="number" inputMode="decimal"
      disabled={rest.disabled || value === undefined} placeholder={value === undefined ? "—" : rest.placeholder} />
  );
}

/** What stands in for a value the vehicle did not report. */
export function ParamAbsent({ label, loaded }: { label?: ReactNode; loaded: boolean }) {
  const t = useTranslations("fcShared");
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {label && <div className="text-xs text-text-secondary">{label}</div>}
      <span className="flex h-8 items-center text-xs text-text-tertiary">{loaded ? t("notPresent") : "—"}</span>
    </div>
  );
}

/** A labelled number field with its unit. */
export function ParamNumberField({
  value, onStage, scale, integer, format, loaded, ...rest
}: NumberDraftOptions & {
  /** The page finished reading, so a missing value means the vehicle lacks it. */
  loaded: boolean;
} & Omit<ComponentProps<typeof Input>, "value" | "onChange" | "onBlur" | "type">) {
  const draft = useNumberDraft({ value, onStage, scale, integer, format });
  if (value === undefined) return <ParamAbsent label={rest.label} loaded={loaded} />;
  return <Input {...rest} {...draft} type="number" inputMode="decimal" />;
}
