"use client";

/**
 * @module command/settings/ConfigFields
 * @description The settings-page fields bound to one key of the node's config.
 * A switch or a list writes at once, after its confirmation when it has one,
 * unless the page holds it for Save; text and numbers are always held. Ranges,
 * secrets and the "applies after a restart" mark come from the node's schema.
 * A key the node did not report reads as such and cannot be written from a
 * guessed start.
 * @license GPL-3.0-only
 */

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { SelectOption } from "@/components/ui/select";
import { SettingRow, SettingSelect, SettingSwitch } from "@/components/ui/setting-row";
import type { ConfigLeaf } from "@/lib/agent/config-schema";
import { cn } from "@/lib/utils";
import { DraftInput, DraftSelect, DraftToggle, LoadingRow, useNumberError } from "./DraftFields";
import { configText, useSettingsForm, type FieldWrite, type ReadDraft, type WriteConfirm } from "./SettingsForm";
import { useConfigConfirm } from "./use-config-confirm";
import { readConfigPath } from "./use-node-config";

interface BaseProps {
  configKey: string;
  label: string;
  help?: ReactNode;
  /** Locks this field alone, for a reason the page shows. */
  locked?: boolean;
  /** Replaces the plain config write. */
  write?: FieldWrite;
  /** `write` puts the value to use at once, so the restart mark is not true
   * of this field. */
  live?: boolean;
  /** Hold a switch or a list for Save too, and keep the draft of any field
   * while a filter hides its row. */
  staged?: boolean;
}

/** Marks where a key is on the page, for a search result to scroll to. */
function KeyAnchor({ configKey, children }: { configKey: string; children: ReactNode }) {
  return <div data-config-key={configKey}>{children}</div>;
}

/** What the node says about a key, and the mark of one that waits for a restart
 * or an upgrade. */
function useLeaf(configKey: string, live = false): { leaf: ConfigLeaf | null; mark: string | undefined } {
  const t = useTranslations("nodeSettings");
  const leaf = useSettingsForm().schema?.get(configKey) ?? null;
  if (leaf?.upgrade) return { leaf, mark: t("restart.upgradeMark") };
  return { leaf, mark: !live && leaf?.restart ? t("restart.mark") : undefined };
}

/** The write, pending value and confirmation a field that applies at once shares. */
function useImmediateWrite(configKey: string, ownWrite?: FieldWrite) {
  const { apply, write } = useSettingsForm();
  const confirmFor = useConfigConfirm();
  const [pending, setPending] = useState<string | null>(null);
  // A cancelled confirmation is a true no-op: nothing moved before it.
  const [asking, setAsking] = useState<{ next: string; copy: WriteConfirm } | null>(null);
  const run = async (next: string) => {
    setPending(next);
    await apply(() => (ownWrite ? ownWrite(next) : write(configKey, next)));
    setPending(null);
  };
  return {
    pending,
    change: (next: string) => {
      const copy = confirmFor(configKey, next);
      if (copy) setAsking({ next, copy });
      else void run(next);
    },
    dialog: (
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
  configKey, label, help, options, placeholder, locked, write, live, staged,
}: BaseProps & { options: SelectOption[]; placeholder?: string }) {
  const t = useTranslations("nodeSettings");
  const { config, loading, readOnly } = useSettingsForm();
  const { mark } = useLeaf(configKey, live);
  const confirmFor = useConfigConfirm();
  const { pending, change, dialog } = useImmediateWrite(configKey, write);
  const current = configText(config, configKey);
  const choices =
    current !== "" && !options.some((o) => o.value === current)
      ? [...options, { value: current, label: current }]
      : options;
  const shared = { label, help, options: choices, placeholder: placeholder ?? t("notReported"), note: mark };
  if (loading) return <LoadingRow label={label} help={help} />;
  if (staged) {
    return (
      <KeyAnchor configKey={configKey}>
        <DraftSelect
          {...shared}
          keep
          id={configKey}
          current={current}
          disabled={locked}
          confirm={confirmFor(configKey, "") ?? undefined}
          write={write}
        />
      </KeyAnchor>
    );
  }
  const value = pending ?? current;
  return (
    <KeyAnchor configKey={configKey}>
      <SettingSelect
        {...shared}
        value={value}
        onChange={(next) => next !== value && change(next)}
        disabled={readOnly || locked || pending !== null}
      />
      {dialog}
    </KeyAnchor>
  );
}

/** A switch bound to a config key. */
export function ConfigToggleField({ configKey, label, help, locked, write, live, staged }: BaseProps) {
  const t = useTranslations("nodeSettings");
  const { config, loading, readOnly } = useSettingsForm();
  const { mark } = useLeaf(configKey, live);
  const confirmFor = useConfigConfirm();
  const { pending, change, dialog } = useImmediateWrite(configKey, write);
  // Several of these switches default to on at the node, so a key it did not
  // report is unknown, not off.
  const raw = readConfigPath(config, configKey);
  const known = typeof raw === "boolean";
  if (loading) return <LoadingRow label={label} help={help} />;
  if (staged) {
    return (
      <KeyAnchor configKey={configKey}>
        <DraftToggle
          keep
          id={configKey}
          label={label}
          help={help}
          current={known ? String(raw) : ""}
          note={known ? mark : t("notReported")}
          disabled={locked || !known}
          // The only value a switch can be moved to is the other one.
          confirm={confirmFor(configKey, String(raw !== true)) ?? undefined}
          write={write}
        />
      </KeyAnchor>
    );
  }
  return (
    <KeyAnchor configKey={configKey}>
      <SettingSwitch
        label={label}
        help={help}
        note={known ? mark : t("notReported")}
        checked={pending === null ? raw === true : pending === "true"}
        onChange={(on) => change(on ? "true" : "false")}
        disabled={readOnly || locked || pending !== null || !known}
      />
      {dialog}
    </KeyAnchor>
  );
}

/** Text bound to a config key; an empty value clears it. */
export function ConfigTextField({
  configKey, label, help, placeholder, validate, stacked, locked, write, live, staged,
}: BaseProps & { placeholder?: string; stacked?: boolean; validate?: (value: string, read: ReadDraft) => string | null }) {
  const { config } = useSettingsForm();
  const { mark } = useLeaf(configKey, live);
  const confirmFor = useConfigConfirm();
  return (
    <KeyAnchor configKey={configKey}>
      <DraftInput
        id={configKey}
        label={label}
        help={help}
        note={mark}
        current={configText(config, configKey)}
        placeholder={placeholder}
        stacked={stacked}
        disabled={locked}
        validate={validate}
        confirm={confirmFor(configKey, "") ?? undefined}
        write={write}
        keep={staged}
      />
    </KeyAnchor>
  );
}

/** A secret the node never returns: its row says whether one is set, and only
 * what is typed is written. */
export function ConfigSecretField({ configKey, label, help, staged }: Pick<BaseProps, "configKey" | "label" | "help" | "staged">) {
  const t = useTranslations("nodeSettings");
  const { config } = useSettingsForm();
  const { mark } = useLeaf(configKey);
  const confirmFor = useConfigConfirm();
  const raw = readConfigPath(config, configKey);
  const state = typeof raw !== "string" ? t("notReported") : raw === "" ? t("secretNotSet") : t("secretSet");
  return (
    <KeyAnchor configKey={configKey}>
      <DraftInput
        secret
        id={configKey}
        label={label}
        help={help}
        note={mark}
        current=""
        placeholder={state}
        confirm={confirmFor(configKey, "") ?? undefined}
        keep={staged}
      />
    </KeyAnchor>
  );
}

/** A number bound to a config key, within the range the node declares. `rule`
 * adds a check against other keys. */
export function ConfigNumberField({
  configKey, label, help, unit, rule, locked, write, live, staged,
}: BaseProps & {
  unit?: string;
  rule?: (value: number, read: ReadDraft) => string | null;
}) {
  const { config } = useSettingsForm();
  const { leaf, mark } = useLeaf(configKey, live);
  const confirmFor = useConfigConfirm();
  const numberError = useNumberError();
  const kind = leaf?.kind.type === "number" ? leaf.kind : null;
  return (
    <KeyAnchor configKey={configKey}>
      <DraftInput
        numeric
        id={configKey}
        label={label}
        help={help}
        unit={unit}
        note={mark}
        current={configText(config, configKey)}
        disabled={locked}
        confirm={confirmFor(configKey, "") ?? undefined}
        validate={(text, read) => numberError(text, kind) ?? rule?.(Number(text), read) ?? null}
        write={write}
        keep={staged}
      />
    </KeyAnchor>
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
  return (
    <KeyAnchor configKey={configKey}>
      <ReadoutRow label={label} help={help} value={value} text={text} tone={warn?.(raw) ? "warning" : undefined} />
    </KeyAnchor>
  );
}
