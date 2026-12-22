"use client";

/**
 * @module command/settings/SettingsForm
 * @description The save model of a node settings page. Switches and lists
 * write at once; text and numbers are drafts held here until Save. The form
 * shows the change bar, asks once for every confirmation the drafts need, and
 * registers with the leave guard. A write that fails keeps its draft.
 * @license GPL-3.0-only
 */

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from "react";
import { useTranslations } from "next-intl";
import { ChangeBar } from "@/components/ui/change-bar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import type { PanelSaveResult } from "@/stores/dirty-panels-store";
import { readConfigPath, type SetConfigValue } from "./use-node-config";

/** The confirmation copy a gated write shows. */
export interface WriteConfirm {
  title: string;
  message: string;
  confirmLabel: string;
}

/** Reads a config key as text, with any unsaved draft of it applied. */
export type ReadDraft = (configKey: string) => string;

export interface FieldDraft {
  value: string;
  label: string;
  before: string;
  /** Unit shown after both values in the review list. */
  unit?: string;
  validate?: (value: string, read: ReadDraft) => string | null;
  confirm?: WriteConfirm;
}

/** Writes one value; resolves false when it landed but was not read back. */
export type FieldWrite = (value: string) => Promise<boolean | void>;

interface SettingsFormValue {
  config: Record<string, unknown> | null;
  /** The first read of the config is still in flight. */
  loading: boolean;
  readOnly: boolean;
  setValue: SetConfigValue;
  drafts: ReadonlyMap<string, FieldDraft>;
  errors: ReadonlyMap<string, string>;
  saving: boolean;
  stage: (id: string, draft: FieldDraft | null) => void;
  /** Give the form the current writer of a field; returns the release. */
  registerWrite: (id: string, write: FieldWrite) => () => void;
  /** Enter in a field saves the page. */
  submit: () => void;
  /** Run one write that applies at once, with the shared feedback. */
  apply: (write: () => Promise<boolean | void>) => Promise<boolean>;
}

const SettingsFormContext = createContext<SettingsFormValue | null>(null);

export function useSettingsForm(): SettingsFormValue {
  const form = useContext(SettingsFormContext);
  if (!form) throw new Error("useSettingsForm needs a SettingsForm around it");
  return form;
}

/** A config value as the text its field shows; absent reads as empty. */
export function configText(config: Record<string, unknown> | null, key: string): string {
  const raw = readConfigPath(config, key);
  return raw === undefined || raw === null || typeof raw === "object" ? "" : String(raw);
}

interface SettingsFormProps {
  /** Names the page to the leave guard. */
  panelId: string;
  config: Record<string, unknown> | null;
  loading?: boolean;
  readOnly: boolean;
  setValue: SetConfigValue;
  children: ReactNode;
}

interface PendingSave {
  confirms: WriteConfirm[];
  resolve: (result: PanelSaveResult) => void;
}

const withUnit = (text: string, unit?: string) => (text && unit ? `${text} ${unit}` : text);

export function SettingsForm({ panelId, config, loading = false, readOnly, setValue, children }: SettingsFormProps) {
  const t = useTranslations("nodeSettings");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();
  const [drafts, setDrafts] = useState<ReadonlyMap<string, FieldDraft>>(() => new Map());
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<PendingSave | null>(null);
  const writes = useRef(new Map<string, FieldWrite>());

  const stage = useCallback((id: string, draft: FieldDraft | null) => {
    setDrafts((prev) => {
      const next = new Map(prev);
      if (draft) next.set(id, draft);
      else next.delete(id);
      return next;
    });
  }, []);

  const registerWrite = useCallback((id: string, write: FieldWrite) => {
    writes.current.set(id, write);
    return () => {
      if (writes.current.get(id) === write) writes.current.delete(id);
    };
  }, []);

  const errors = useMemo(() => {
    const read: ReadDraft = (key) => drafts.get(key)?.value ?? configText(config, key);
    const found = new Map<string, string>();
    for (const [id, draft] of drafts) {
      const error = draft.validate?.(draft.value.trim(), read);
      if (error) found.set(id, error);
    }
    return found;
  }, [drafts, config]);

  const apply = useCallback(
    async (write: () => Promise<boolean | void>) => {
      try {
        const readBack = await write();
        if (readBack === false) toast(t("savedNotReRead"), "warning");
        else toast(t("applied"), "success");
        return true;
      } catch (err) {
        toast(describeAgentError(err, t("applyFailed")), "error");
        return false;
      }
    },
    [toast, t, describeAgentError],
  );

  const writeAll = async (): Promise<PanelSaveResult> => {
    setSaving(true);
    let readBack = true;
    let failure: unknown = null;
    let left = [...drafts];
    // The node refuses a value that breaks a rule against another key, so a
    // pair that is valid together can be refused in one order. Values refused
    // on one pass are tried again while the passes still land something.
    for (let before = -1; left.length > 0 && left.length !== before; ) {
      before = left.length;
      const refused: typeof left = [];
      for (const [id, draft] of left) {
        try {
          if ((await writes.current.get(id)?.(draft.value.trim())) === false) readBack = false;
          stage(id, null);
        } catch (err) {
          failure = err;
          refused.push([id, draft]);
        }
      }
      left = refused;
    }
    setSaving(false);
    if (left.length > 0) {
      const message = `${left[0][1].label}: ${describeAgentError(failure, t("applyFailed"))}`;
      toast(message, "error");
      return { ok: false, message };
    }
    toast(readBack ? t("applied") : t("savedNotReRead"), readBack ? "success" : "warning");
    return { ok: true };
  };

  const save = (): Promise<PanelSaveResult> => {
    if (saving || drafts.size === 0) return Promise.resolve({ ok: !saving });
    if (errors.size > 0) return Promise.resolve({ ok: false, message: t("fixErrors") });
    const byTitle = new Map([...drafts.values()].flatMap((d) => (d.confirm ? [[d.confirm.title, d.confirm] as const] : [])));
    const confirms = [...byTitle.values()];
    if (confirms.length === 0) return writeAll();
    return new Promise((resolve) => setPending({ confirms, resolve }));
  };

  const discard = useCallback(() => setDrafts(new Map()), []);

  useUnsavedGuard({ panelId, count: drafts.size, save, discard });

  const answer = (go: boolean) => {
    const asked = pending;
    setPending(null);
    if (!asked) return;
    if (go) void writeAll().then(asked.resolve);
    else asked.resolve({ ok: false, message: t("notSaved") });
  };

  const items = [...drafts].map(([id, d]) => ({
    id, label: d.label, before: withUnit(d.before, d.unit), after: withUnit(d.value.trim(), d.unit),
  }));

  return (
    <SettingsFormContext.Provider
      value={{
        config, loading: loading && config === null, readOnly, setValue, drafts, errors, saving,
        stage, registerWrite, submit: () => void save(), apply,
      }}
    >
      <div className="flex min-h-full flex-col">
        <div className="min-w-0 flex-1">{children}</div>
        <ChangeBar
          items={items}
          saving={saving}
          blocked={errors.size > 0 ? t("fixErrors") : undefined}
          onSave={() => void save()}
          onDiscard={discard}
        />
      </div>
      <ConfirmDialog
        open={pending !== null}
        variant="danger"
        title={pending?.confirms[0].title ?? ""}
        message={pending?.confirms.map((c) => c.message).join("\n\n") ?? ""}
        confirmLabel={pending?.confirms.length === 1 ? pending.confirms[0].confirmLabel : t("saveAll")}
        onCancel={() => answer(false)}
        onConfirm={() => answer(true)}
      />
    </SettingsFormContext.Provider>
  );
}

/** One text field's draft over its saved value. */
export function useDraftField({
  id, current, write, ...draft
}: Omit<FieldDraft, "value" | "before"> & { id: string; current: string; write: FieldWrite }) {
  const { drafts, errors, saving, stage, registerWrite, submit } = useSettingsForm();
  useEffect(() => registerWrite(id, write), [registerWrite, id, write]);
  // A field that leaves the page takes its draft along: nothing could write it.
  useEffect(() => () => stage(id, null), [stage, id]);
  const staged = drafts.get(id);
  return {
    value: staged?.value ?? current,
    changed: staged !== undefined,
    error: errors.get(id) ?? null,
    saving,
    onChange: (value: string) =>
      stage(id, value === current ? null : { ...draft, value, before: current }),
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      submit();
    },
  };
}
