"use client";

/**
 * @module cockpit/confirm/AltitudeStepper
 * @description The take-off altitude on the confirm sheet: a stepper whose
 * value is the altitude actually commanded. What is typed stays as typed; an
 * entry that is blank or out of range reports null, so the sheet cannot be
 * confirmed with it.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import type { ConfirmAltitude } from "@/lib/skills/types";
import { parseTakeoffAltitude } from "@/lib/skills/builtins/takeoff";
import { specString } from "@/lib/cockpit/spec-strings";
import { blurOnWheel } from "@/components/ui/number-input-guard";

/** The unit after the input: the spec's metre format with the number, which
 *  the input itself carries, left out. */
const METRE_UNIT = specString("cockpit.unit.m", { n: "" }).trim();

/** The altitude (m) `text` commands, or null when it is not a take-off
 *  altitude inside the sheet's own range. */
export function parseAltitudeEntry(text: string, spec: ConfirmAltitude): number | null {
  const altitudeM = parseTakeoffAltitude(text);
  return altitudeM !== null && altitudeM >= spec.minM && altitudeM <= spec.maxM ? altitudeM : null;
}

interface AltitudeStepperProps {
  spec: ConfirmAltitude;
  /** The altitude to command, or null while the entry is invalid. */
  value: number | null;
  onChange: (altitudeM: number | null) => void;
}

export function AltitudeStepper({ spec, value, onChange }: AltitudeStepperProps) {
  const t = useTranslations("flight");
  const [draft, setDraft] = useState(() => String(value ?? spec.defaultM));

  const step = (delta: number) => {
    if (value === null) return;
    const next = Math.max(spec.minM, Math.min(spec.maxM, value + delta));
    setDraft(String(next));
    onChange(next);
  };

  const stepClass =
    "flex h-10 w-10 items-center justify-center rounded-md border border-border-default text-text-primary hover:border-accent-primary disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary";

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="skill-confirm-altitude" className="text-xs text-text-secondary">
          {specString("flow.launch.alt_m")}
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => step(-spec.stepM)}
            disabled={value === null || value <= spec.minM}
            aria-label={specString("confirm.altitude_down")}
            className={stepClass}
          >
            <Minus size={14} aria-hidden="true" />
          </button>
          <input
            id="skill-confirm-altitude"
            type="number"
            onWheel={blurOnWheel}
            inputMode="decimal"
            min={spec.minM}
            max={spec.maxM}
            step={spec.stepM}
            value={draft}
            aria-invalid={value === null}
            aria-describedby={value === null ? "skill-confirm-altitude-error" : undefined}
            onChange={(e) => {
              setDraft(e.target.value);
              onChange(parseAltitudeEntry(e.target.value, spec));
            }}
            className="h-10 w-16 rounded-md border border-border-default bg-bg-primary text-center font-mono text-sm tabular-nums text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary aria-invalid:border-status-error"
          />
          <span className="text-xs text-text-tertiary">{METRE_UNIT}</span>
          <button
            type="button"
            onClick={() => step(spec.stepM)}
            disabled={value === null || value >= spec.maxM}
            aria-label={specString("confirm.altitude_up")}
            className={stepClass}
          >
            <Plus size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
      {value === null && (
        <p id="skill-confirm-altitude-error" role="alert" className="text-2xs text-status-error">
          {t("takeoffAltitudeOutOfRange", { min: spec.minM, max: spec.maxM })}
        </p>
      )}
    </div>
  );
}
