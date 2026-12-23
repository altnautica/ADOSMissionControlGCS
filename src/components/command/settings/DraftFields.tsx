"use client";

/**
 * @module command/settings/DraftFields
 * @description The controls whose edits wait in the change bar: text and
 * numbers, switches and lists. Bound to a value the caller reads; `ConfigFields`
 * binds the same controls to the node's config.
 * @license GPL-3.0-only
 */

import { useId, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { SelectOption } from "@/components/ui/select";
import { SettingRow, SettingSelect } from "@/components/ui/setting-row";
import { Toggle } from "@/components/ui/toggle";
import { numberProblem, type ConfigKind } from "@/lib/agent/config-schema";
import { cn } from "@/lib/utils";
import { useDraftField, useSettingsForm, type DraftFieldOptions } from "./SettingsForm";

const INPUT =
  "h-7 w-full min-w-0 rounded-md border bg-bg-tertiary px-2 text-xs text-text-primary placeholder:text-text-tertiary focus:border-accent-primary focus-ring disabled:cursor-not-allowed disabled:opacity-50";

/** The row a field shows until the node's config first arrives. */
export function LoadingRow({ label, help }: { label: string; help?: ReactNode }) {
  return (
    <SettingRow label={label} help={help}>
      <span className="h-7 w-full animate-pulse rounded-md bg-bg-tertiary" />
    </SettingRow>
  );
}

export interface DraftProps extends DraftFieldOptions {
  help?: ReactNode;
  disabled?: boolean;
  /** A short fact under the row, beside what the value was. */
  note?: string;
}

/** The facts under a field: what an edited value was, then the caller's own. */
function useNote(changed: boolean, before: string, note?: string): string | undefined {
  const t = useTranslations("ui.changeBar");
  return [changed && t("was", { value: before || t("empty") }), note].filter(Boolean).join(" · ") || undefined;
}

export function DraftInput({
  help, disabled, note, placeholder, mono, numeric, secret, stacked, ...draft
}: DraftProps & {
  placeholder?: string;
  mono?: boolean;
  numeric?: boolean;
  /** What is typed stays hidden here and in the review list. */
  secret?: boolean;
  stacked?: boolean;
}) {
  const inputId = useId();
  const { readOnly, loading } = useSettingsForm();
  const field = useDraftField({ ...draft, ...(secret ? { describe: (v: string) => (v ? "••••••" : "") } : {}) });
  const noteText = useNote(field.changed && !secret, draft.current, note);
  if (loading) return <LoadingRow label={draft.label} help={help} />;
  return (
    <SettingRow
      label={draft.label}
      help={help}
      htmlFor={inputId}
      changed={field.changed}
      error={field.error}
      note={noteText}
      stacked={stacked}
    >
      <div className="relative w-full">
        <input
          id={inputId}
          type={secret ? "password" : "text"}
          inputMode={numeric ? "decimal" : undefined}
          value={field.value}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete={secret ? "new-password" : "off"}
          onChange={(e) => field.onChange(e.target.value)}
          onKeyDown={field.onKeyDown}
          disabled={disabled || readOnly || field.saving}
          aria-invalid={field.error !== null || undefined}
          className={cn(
            INPUT,
            (mono || numeric) && "font-mono tabular-nums",
            numeric && "text-right",
            draft.unit && "pr-12",
            field.error ? "border-status-error" : "border-border-default",
          )}
        />
        {draft.unit && (
          <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-2xs text-text-tertiary">{draft.unit}</span>
        )}
      </div>
    </SettingRow>
  );
}

/** A switch that waits for Save. Its text is `"true"` or `"false"`. */
export function DraftToggle({ help, disabled, note, ...draft }: DraftProps) {
  const t = useTranslations("nodeSettings");
  const { readOnly, loading } = useSettingsForm();
  const describe = (value: string) => (value === "" ? "" : t(value === "true" ? "on" : "off"));
  const field = useDraftField({ ...draft, describe });
  const noteText = useNote(field.changed, describe(draft.current), note);
  if (loading) return <LoadingRow label={draft.label} help={help} />;
  return (
    <SettingRow label={draft.label} help={help} changed={field.changed} error={field.error} note={noteText}>
      <Toggle
        label={draft.label}
        checked={field.value === "true"}
        onChange={(on) => field.onChange(on ? "true" : "false")}
        disabled={disabled || readOnly || field.saving}
        className="[&>span:first-child]:sr-only"
      />
    </SettingRow>
  );
}

/** A list that waits for Save. */
export function DraftSelect({ help, disabled, note, options, placeholder, ...draft }: DraftProps & {
  options: SelectOption[];
  placeholder?: string;
}) {
  const { readOnly, loading } = useSettingsForm();
  const describe = (value: string) => options.find((o) => o.value === value)?.label ?? value;
  const field = useDraftField({ ...draft, describe });
  const noteText = useNote(field.changed, describe(draft.current), note);
  if (loading) return <LoadingRow label={draft.label} help={help} />;
  return (
    <SettingSelect
      label={draft.label}
      help={help}
      note={noteText}
      error={field.error}
      options={options}
      value={field.value}
      onChange={field.onChange}
      disabled={disabled || readOnly || field.saving}
      placeholder={placeholder}
    />
  );
}

/** Says what a number setting takes when the typed text is not it. */
export function useNumberError(): (text: string, kind: Extract<ConfigKind, { type: "number" }> | null) => string | null {
  const t = useTranslations("nodeSettings");
  return (text, kind) => {
    if (numberProblem(text, kind) === null) return null;
    const { integer = true, min, max, above } = kind ?? {};
    if (min !== undefined && max !== undefined) return t(integer ? "intInvalid" : "numberInvalid", { min, max });
    if (above !== undefined && max !== undefined) return t("numberAboveTo", { above, max });
    if (min !== undefined) return t("numberAtLeast", { min });
    if (above !== undefined) return t("numberAbove", { above });
    if (max !== undefined) return t("numberAtMost", { max });
    return t(integer ? "wholeNumber" : "anyNumber");
  };
}
