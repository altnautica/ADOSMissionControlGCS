"use client";

/**
 * @module command/settings/ConfigFields
 * @description The settings-page fields bound to one key of the node's config.
 * A switch or a list writes at once, after its confirmation when it has one;
 * text and numbers are drafts the page saves. A key the node did not report
 * reads as such and cannot be written from a guessed start.
 * @license GPL-3.0-only
 */

import { useId, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { SelectOption } from "@/components/ui/select";
import { SettingRow, SettingSelect, SettingSwitch } from "@/components/ui/setting-row";
import { cn } from "@/lib/utils";
import { readConfigPath } from "./use-node-config";
import {
  configText, useDraftField, useSettingsForm,
  type FieldWrite, type ReadDraft, type WriteConfirm,
} from "./SettingsForm";

const INPUT =
  "h-7 w-full min-w-0 rounded-md border bg-bg-tertiary px-2 text-xs text-text-primary placeholder:text-text-tertiary focus:border-accent-primary focus-ring disabled:cursor-not-allowed disabled:opacity-50";

/** The confirmation a change to `next` needs, or null when it needs none. */
export type ConfirmFor<T> = (next: T) => WriteConfirm | null;

interface BaseProps {
  configKey: string;
  label: string;
  help?: ReactNode;
  /** Locks this field alone, for a reason the page shows. */
  locked?: boolean;
  /** Replaces the plain config write. */
  write?: FieldWrite;
}

/** The row a field shows until the node's config first arrives. */
function LoadingRow({ label, help }: { label: string; help?: ReactNode }) {
  return (
    <SettingRow label={label} help={help}>
      <span className="h-7 w-full animate-pulse rounded-md bg-bg-tertiary" />
    </SettingRow>
  );
}

/** The write, pending value and confirmation a field that applies at once shares. */
function useImmediateWrite<T>(write: (next: T) => Promise<boolean | void>, confirmFor?: ConfirmFor<T>) {
  const { apply } = useSettingsForm();
  const [pending, setPending] = useState<T | null>(null);
  // A cancelled confirmation is a true no-op: nothing moved before it.
  const [asking, setAsking] = useState<{ next: T; copy: WriteConfirm } | null>(null);
  const run = async (next: T) => {
    setPending(next);
    await apply(() => write(next));
    setPending(null);
  };
  return {
    pending,
    change: (next: T) => {
      const copy = confirmFor?.(next) ?? null;
      if (copy) setAsking({ next, copy });
      else void run(next);
    },
    dialog: confirmFor && (
      <ConfirmDialog
        open={asking !== null}
        variant="danger"
        title={asking?.copy.title ?? ""}
        message={asking?.copy.message ?? ""}
        confirmLabel={asking?.copy.confirmLabel}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          const next = asking?.next;
          setAsking(null);
          if (next !== undefined) void run(next);
        }}
      />
    ),
  };
}

/** A list bound to a config key. A stored value the list does not carry is
 * added under its raw name, so it never reads as the placeholder. */
export function ConfigSelectField({
  configKey, label, help, options, placeholder, locked, write, confirm,
}: BaseProps & { options: SelectOption[]; placeholder?: string; confirm?: ConfirmFor<string> }) {
  const t = useTranslations("nodeSettings");
  const { config, loading, readOnly, setValue } = useSettingsForm();
  const { pending, change, dialog } = useImmediateWrite<string>(
    (next) => (write ? write(next) : setValue(configKey, next)),
    confirm,
  );
  const current = configText(config, configKey);
  const value = pending ?? current;
  const choices =
    current !== "" && !options.some((o) => o.value === current)
      ? [...options, { value: current, label: current }]
      : options;
  if (loading) return <LoadingRow label={label} help={help} />;
  return (
    <>
      <SettingSelect
        label={label}
        help={help}
        options={choices}
        value={value}
        onChange={(next) => next !== value && change(next)}
        disabled={readOnly || locked || pending !== null}
        placeholder={placeholder ?? t("notReported")}
      />
      {dialog}
    </>
  );
}

/** A switch bound to a config key. */
export function ConfigToggleField({
  configKey, label, help, locked, write, confirm,
}: BaseProps & { confirm?: ConfirmFor<boolean> }) {
  const t = useTranslations("nodeSettings");
  const { config, loading, readOnly, setValue } = useSettingsForm();
  const { pending, change, dialog } = useImmediateWrite<boolean>((next) => {
    const text = next ? "true" : "false";
    return write ? write(text) : setValue(configKey, text);
  }, confirm);
  // Several of these switches default to on at the node, so a key it did not
  // report is unknown, not off.
  const raw = readConfigPath(config, configKey);
  const known = typeof raw === "boolean";
  if (loading) return <LoadingRow label={label} help={help} />;
  return (
    <>
      <SettingSwitch
        label={label}
        help={help}
        note={known ? undefined : t("notReported")}
        checked={pending ?? raw === true}
        onChange={change}
        disabled={readOnly || locked || pending !== null || !known}
      />
      {dialog}
    </>
  );
}

/** The input every text and number draft shares. */
export function DraftInput({
  id, label, help, current, unit, placeholder, mono, numeric, stacked, disabled, validate, confirm, write,
}: {
  id: string;
  label: string;
  help?: ReactNode;
  current: string;
  unit?: string;
  placeholder?: string;
  mono?: boolean;
  numeric?: boolean;
  stacked?: boolean;
  disabled?: boolean;
  validate?: (value: string, read: ReadDraft) => string | null;
  confirm?: WriteConfirm;
  write: FieldWrite;
}) {
  const t = useTranslations("ui.changeBar");
  const inputId = useId();
  const { readOnly, loading } = useSettingsForm();
  const field = useDraftField({ id, label, current, unit, validate, confirm, write });
  if (loading) return <LoadingRow label={label} help={help} />;
  return (
    <SettingRow
      label={label}
      help={help}
      htmlFor={inputId}
      changed={field.changed}
      error={field.error}
      note={field.changed ? t("was", { value: current || t("empty") }) : undefined}
      stacked={stacked}
    >
        <div className="flex w-full items-center gap-2">
          <input
            id={inputId}
            type="text"
            inputMode={numeric ? "numeric" : undefined}
            value={field.value}
            placeholder={placeholder}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => field.onChange(e.target.value)}
            onKeyDown={field.onKeyDown}
            disabled={disabled || readOnly || field.saving}
            aria-invalid={field.error !== null || undefined}
            className={cn(
              INPUT,
              (mono || numeric) && "font-mono tabular-nums",
              numeric && "text-right",
              field.error ? "border-status-error" : "border-border-default",
            )}
          />
          {unit && <span className="w-10 shrink-0 text-2xs text-text-tertiary">{unit}</span>}
        </div>
    </SettingRow>
  );
}

/** Text bound to a config key; an empty value clears it. */
export function ConfigTextField({
  configKey, label, help, placeholder, validate, stacked, locked, write,
}: BaseProps & { placeholder?: string; stacked?: boolean; validate?: (value: string, read: ReadDraft) => string | null }) {
  const { config, setValue } = useSettingsForm();
  return (
    <DraftInput
      id={configKey}
      label={label}
      help={help}
      current={configText(config, configKey)}
      placeholder={placeholder}
      stacked={stacked}
      disabled={locked}
      validate={validate}
      write={write ?? ((value) => setValue(configKey, value))}
    />
  );
}

/** Parse an operator-typed integer within [min, max]. Null when invalid. */
export function parseBoundedInt(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n < min || n > max ? null : n;
}

/** An integer bound to a config key. `rule` adds a check against other keys. */
export function ConfigIntField({
  configKey, label, help, unit, min, max, rule, confirm, locked, write,
}: BaseProps & {
  unit?: string;
  min: number;
  max: number;
  rule?: (value: number, read: ReadDraft) => string | null;
  confirm?: WriteConfirm;
}) {
  const t = useTranslations("nodeSettings");
  const { config, setValue } = useSettingsForm();
  return (
    <DraftInput
      numeric
      id={configKey}
      label={label}
      help={help}
      unit={unit}
      current={configText(config, configKey)}
      disabled={locked}
      confirm={confirm}
      validate={(text, read) => {
        const n = parseBoundedInt(text, min, max);
        return n === null ? t("intInvalid", { min, max }) : (rule?.(n, read) ?? null);
      }}
      write={write ?? ((value) => setValue(configKey, value))}
    />
  );
}

/** A reported fact in a row of fields. Absent says so. */
export function ReadoutRow({ label, help, value, text, tone }: {
  label: string;
  help?: ReactNode;
  value: string | null;
  /** The value is words, not a number or an identifier. */
  text?: boolean;
  tone?: "warning" | "error";
}) {
  const t = useTranslations("nodeSettings");
  const { loading } = useSettingsForm();
  if (loading) return <LoadingRow label={label} help={help} />;
  return (
    <SettingRow label={label} help={help}>
        <span
          className={cn(
            "min-w-0 text-right text-xs break-words",
            value === null
              ? "text-text-tertiary"
              : tone === "error" ? "text-status-error" : tone === "warning" ? "text-status-warning" : "text-text-primary",
            value !== null && !text && "font-mono tabular-nums",
          )}
        >
          {value ?? t("notReported")}
        </span>
    </SettingRow>
  );
}

/** A config key this page shows but another surface owns. */
export function ConfigReadonlyRow({ configKey, label, help, format, text, warn }: {
  configKey: string;
  label: string;
  help?: ReactNode;
  format?: (raw: unknown) => string | null;
  text?: boolean;
  warn?: (raw: unknown) => boolean;
}) {
  const { config } = useSettingsForm();
  const raw = readConfigPath(config, configKey);
  const value = format && config ? format(raw) : configText(config, configKey) || null;
  return <ReadoutRow label={label} help={help} value={value} text={text} tone={warn?.(raw) ? "warning" : undefined} />;
}
