"use client";

/**
 * @module config/HoldTimeField
 * @description How long a controller hold takes before it acts, in seconds.
 * A safety action can only be made slower than it shipped, never quicker.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { holdLimitsMs, type Ds4Binding } from "@/lib/input/ds4-bindings";

export function HoldTimeField({ binding, onChange }: { binding: Ds4Binding; onChange: (holdMs: number) => void }) {
  const t = useTranslations("configUi.controlsSettings");
  // Null while the field shows the binding's own time.
  const [draft, setDraft] = useState<string | null>(null);
  const limits = holdLimitsMs(binding.action);
  const allowed = (text: string) => {
    const ms = Math.round(Number(text) * 1000);
    return text !== "" && ms >= limits.min && ms <= limits.max ? ms : null;
  };
  const range = { min: limits.min / 1000, max: limits.max / 1000 };
  const error =
    draft !== null && allowed(draft) === null
      ? t(limits.safety ? "holdSafetyRange" : "holdRange", range)
      : undefined;
  return (
    <Input
      type="number"
      label={t("holdFor")}
      aria-label={t("holdFor")}
      unit="s"
      step={0.1}
      min={range.min}
      max={range.max}
      value={draft ?? String((binding.hold_ms ?? limits.min) / 1000)}
      error={error}
      onChange={(e) => {
        setDraft(e.target.value);
        const ms = allowed(e.target.value);
        if (ms !== null) onChange(ms);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
