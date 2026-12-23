"use client";

/**
 * @module config/operator/registry-fields
 * @description The parts the operator's record editors share: the name in a
 * table row that opens the record, and a number field that saves only a value
 * the record can hold.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";

/** A record's name in its table row. The row itself also takes a click; this
 * is what the keyboard and assistive tech reach. */
export function OpenRecordButton({ name, open, onOpen }: { name: string; open: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={open}
      className="min-h-7 cursor-pointer rounded-sm text-left text-text-primary hover:underline focus-ring pointer-coarse:min-h-12"
    >
      {name}
    </button>
  );
}

interface AmountFieldProps {
  label: string;
  value: number | undefined;
  /** Called with each valid entry, and with undefined when the field is emptied. */
  onChange: (value: number | undefined) => void;
  max?: number;
  /** Only whole numbers: a count. */
  whole?: boolean;
  placeholder?: string;
}

/** An amount of zero or more. Anything else stays in the field with the reason
 * under it and is not saved. */
export function AmountField({ label, value, onChange, max, whole = false, placeholder }: AmountFieldProps) {
  const t = useTranslations("operatorRegistry");
  // Null while the field shows the saved value.
  const [draft, setDraft] = useState<string | null>(null);
  const problem = (text: string) => {
    const n = Number(text);
    if (!Number.isFinite(n) || n < 0) return t("notNegative");
    if (max !== undefined && n > max) return t("atMost", { max });
    if (whole && !Number.isInteger(n)) return t("wholeNumber");
    return undefined;
  };
  const error = draft ? problem(draft) : undefined;
  return (
    <Input
      label={label}
      type="number"
      min={0}
      max={max}
      step={whole ? 1 : "any"}
      placeholder={placeholder}
      value={draft ?? value?.toString() ?? ""}
      error={error}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        if (text === "") onChange(undefined);
        else if (!problem(text)) onChange(Number(text));
      }}
      onBlur={() => {
        if (!error) setDraft(null);
      }}
    />
  );
}
