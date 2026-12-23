"use client";

/**
 * @module fc/shared/ParamNumberInput
 * @description The number input of the FC pages. A value is staged as it is
 * typed, but text that is not a number stages nothing: clearing a field puts
 * the value it had back, so an emptied gain can never be saved as 0. A value
 * the vehicle never reported is a dash that cannot be edited.
 * @license GPL-3.0-only
 */

import { useRef, useState, type ChangeEvent, type ComponentProps } from "react";
import { blurOnWheel } from "@/components/ui/number-input-guard";
import { formatParamNumber } from "@/lib/protocol/param-display";

interface NumberInputProps {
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

export function ParamNumberInput({
  value, onStage, scale = 1, integer = false, format = formatParamNumber, ...rest
}: NumberInputProps & Omit<ComponentProps<"input">, "value" | "onChange" | "onBlur" | "type">) {
  /** Text the operator is typing, held only while it still belongs to the staged value. */
  const [draft, setDraft] = useState<{ text: string; staged: number | undefined } | null>(null);
  /** The value when typing began: what an emptied field goes back to. */
  const before = useRef(value);
  const typing = draft !== null && draft.staged === value;
  const shown = value === undefined ? "" : format(scale === 1 ? value : Number((value * scale).toPrecision(9)));
  const type = (e: ChangeEvent<HTMLInputElement>) => {
    if (!typing) before.current = value;
    const text = e.target.value;
    const typed = text.trim() === "" ? NaN : Number(text);
    const stored = integer ? Math.round(typed / scale) : typed / scale;
    const next = Number.isFinite(stored) ? stored : before.current;
    setDraft({ text, staged: next });
    if (next !== undefined && next !== value) onStage(next);
  };
  return (
    <input {...rest} value={typing ? draft.text : shown} onChange={type} onBlur={() => setDraft(null)} onWheel={blurOnWheel} type="number" inputMode="decimal"
      disabled={rest.disabled || value === undefined} placeholder={value === undefined ? "—" : rest.placeholder} />
  );
}
