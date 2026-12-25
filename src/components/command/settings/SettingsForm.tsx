"use client";

/**
 * @module command/settings/SettingsForm
 * @description The save model of a node settings page. Most switches and lists
 * write at once; everything else is a draft held here until Save. The form
 * shows the change bar, asks once for every confirmation the drafts need, and
 * registers with the leave guard. Config drafts go to the node as one write;
 * a card that talks to its own route saves its drafts through its own writer.
 * A write that fails keeps its draft, and one the node refuses because the
 * vehicle is armed asks the operator before it is sent again.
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
import { useArmedOverrideConfirm, type ArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import type { ConfigSchema } from "@/lib/agent/config-schema";
import type { PanelSaveResult } from "@/stores/dirty-panels-store";
import { readConfigPath, type NodeConfig, type SavedConfig, type SetConfigValue } from "./use-node-config";

/** The confirmation copy a gated write shows. */
export interface WriteConfirm {
  title: string;
  message: string;
  confirmLabel: string;
}

/** Reads a field as text, with any unsaved draft of it applied. */
export type ReadDraft = (configKey: string) => string;

/** Drafts of this group are config keys, saved to the node in one write. */
const CONFIG_GROUP = "config";

/** Turning this on hands the aircraft to the swarm runtime, so an armed vehicle
 * refuses it and there is nothing to override. */
const NEVER_WHILE_ARMED = "swarm.enabled";

export interface FieldDraft {
  value: string;
  label: string;
  before: string;
  /** What saves it together with the rest of its group. */
  group: string;
  /** Unit shown after both values in the review list. */
  unit?: string;
  /** Spaces at the ends are part of the value (a passphrase). */
  exact?: boolean;
  /** How a value reads in the review list; the value itself by default. */
  describe?: (value: string) => string;
  validate?: (value: string, read: ReadDraft) => string | null;
  confirm?: WriteConfirm;
}

/** Writes one value; resolves false when it landed but was not read back. */
export type FieldWrite = (value: string) => Promise<boolean | void>;

/** Writes the edited fields of one group, by field id. */
export type GroupWrite = (values: Readonly<Record<string, string>>) => Promise<boolean | void>;

interface SettingsFormValue {
  config: Record<string, unknown> | null;
  /** What each config key takes; null until the node says. */
  schema: ConfigSchema | null;
  /** The first read of the config is still in flight. */
  loading: boolean;
  readOnly: boolean;
  /** Write one config key as it is, with no armed prompt. */
  setValue: SetConfigValue;
  /** Write one config key; an armed refusal asks before it is sent again. */
  write: (key: string, value: string) => Promise<boolean>;
  /** The page's armed prompt, for a write through another route. */
  withArmedOverride: ArmedOverrideConfirm["withArmedOverride"];
  /** Read the config again after a write through another route. */
  refresh: () => Promise<boolean>;
  drafts: ReadonlyMap<string, FieldDraft>;
  errors: ReadonlyMap<string, string>;
  saving: boolean;
  stage: (id: string, draft: FieldDraft | null) => void;
  /** Give the form the current writer of a group; returns the release. */
  registerWriter: (group: string, write: GroupWrite) => () => void;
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

/** The node config a form reads and writes. */
export type FormConfig = Pick<NodeConfig, "config" | "schema" | "loading" | "readOnly" | "setValue" | "setValues" | "refresh">;

/** A page that has no config fields: every draft has its own writer. */
const NO_CONFIG: FormConfig = {
  config: null,
  schema: null,
  loading: false,
  readOnly: false,
  refresh: () => Promise.resolve(true),
  setValue: () => Promise.reject(new Error("This page writes no config")),
  setValues: () => Promise.reject(new Error("This page writes no config")),
};

interface SettingsFormProps {
  /** Names the page to the leave guard. */
  panelId: string;
  node?: FormConfig;
  children: ReactNode;
}

interface PendingSave {
  confirms: WriteConfirm[];
  resolve: (result: PanelSaveResult) => void;
}

type DraftEntry = [id: string, draft: FieldDraft];

const review = (draft: FieldDraft, value: string) => {
  const text = draft.describe ? draft.describe(value) : value;
  return text && draft.unit ? `${text} ${draft.unit}` : text;
};

/** A draft as it is checked and sent. */
const settled = (draft: FieldDraft) => (draft.exact ? draft.value : draft.value.trim());

export function SettingsForm({ panelId, node = NO_CONFIG, children }: SettingsFormProps) {
  const { config, schema, readOnly, setValue, setValues } = node;
  const t = useTranslations("nodeSettings");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();
  const [drafts, setDrafts] = useState<ReadonlyMap<string, FieldDraft>>(() => new Map());
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<PendingSave | null>(null);
  const writers = useRef(new Map<string, GroupWrite>());

  const stage = useCallback((id: string, draft: FieldDraft | null) => {
    setDrafts((prev) => {
      if (!draft && !prev.has(id)) return prev;
      const next = new Map(prev);
      if (draft) next.set(id, draft);
      else next.delete(id);
      return next;
    });
  }, []);

  const registerWriter = useCallback((group: string, write: GroupWrite) => {
    writers.current.set(group, write);
    return () => {
      if (writers.current.get(group) === write) writers.current.delete(group);
    };
  }, []);

  const errors = useMemo(() => {
    const read: ReadDraft = (key) => drafts.get(key)?.value ?? configText(config, key);
    const found = new Map<string, string>();
    for (const [id, draft] of drafts) {
      const error = draft.validate?.(settled(draft), read);
      if (error) found.set(id, error);
    }
    return found;
  }, [drafts, config]);

  const write = useCallback(
    (key: string, value: string) =>
      withArmedOverride((force) => (force ? setValue(key, value, { force }) : setValue(key, value))),
    [withArmedOverride, setValue],
  );

  const apply = useCallback(
    async (run: () => Promise<boolean | void>) => {
      try {
        const readBack = await run();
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

  /** Save one group and drop the drafts that landed. */
  const saveGroup = async (group: string, entries: DraftEntry[]): Promise<Omit<SavedConfig, "landed">> => {
    if (group !== CONFIG_GROUP) {
      try {
        // Its card can go while an earlier group is written; nothing is sent then.
        const write = writers.current.get(group);
        if (!write) throw new AgentWriteRefusal(t("applyFailed"));
        const readBack = await write(Object.fromEntries(entries.map(([id, d]) => [id, settled(d)])));
        for (const [id] of entries) stage(id, null);
        return { readBack: readBack !== false, failure: null, notApplied: null };
      } catch (failure) {
        return { readBack: true, failure, notApplied: null };
      }
    }
    const changes = entries.map(([key, d]) => ({ key, value: settled(d) }));
    const arms = changes.some((c) => c.key === NEVER_WHILE_ARMED && c.value === "true");
    try {
      const saved = await (arms
        ? setValues(changes)
        : withArmedOverride((force) => (force ? setValues(changes, { force }) : setValues(changes))));
      for (const key of saved.landed) stage(key, null);
      return saved;
    } catch (failure) {
      return { readBack: true, failure, notApplied: null };
    }
  };

  const writeAll = async (): Promise<PanelSaveResult> => {
    setSaving(true);
    const groups = new Map<string, DraftEntry[]>();
    for (const entry of drafts) {
      const group = groups.get(entry[1].group);
      if (group) group.push(entry);
      else groups.set(entry[1].group, [entry]);
    }
    let readBack = true;
    let refusal: string | null = null;
    const notApplied: string[] = [];
    for (const [group, entries] of groups) {
      const saved = await saveGroup(group, entries);
      if (saved.notApplied !== null) notApplied.push(saved.notApplied);
      if (saved.failure === null) readBack = readBack && saved.readBack;
      else refusal ??= named(describeAgentError(saved.failure, t("applyFailed")), entries);
    }
    setSaving(false);
    if (notApplied.length > 0) toast(t("savedNotApplied", { reason: notApplied.join("; ") }), "warning");
    if (refusal !== null) {
      toast(refusal, "error");
      return { ok: false, message: refusal };
    }
    if (!readBack) toast(t("savedNotReRead"), "warning");
    else if (notApplied.length === 0) toast(t("applied"), "success");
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

  useUnsavedGuard({ panelId, count: drafts.size, saving, save, discard });

  const answer = (go: boolean) => {
    const asked = pending;
    setPending(null);
    if (!asked) return;
    if (go) void writeAll().then(asked.resolve);
    else asked.resolve({ ok: false, message: t("notSaved") });
  };

  const items = [...drafts].map(([id, d]) => ({
    id, label: d.label, before: review(d, d.before), after: review(d, settled(d)),
  }));

  return (
    <SettingsFormContext.Provider
      value={{
        config, schema, loading: node.loading && config === null, readOnly, setValue, write, drafts, errors, saving,
        stage, registerWriter, submit: () => void save(), apply, withArmedOverride, refresh: node.refresh,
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
      {armedOverrideDialog}
    </SettingsFormContext.Provider>
  );
}

/** A refusal led by the label of the field it is about. The node names a field
 * by its key; with one field in the save there is no doubt which it was. */
function named(message: string, entries: readonly DraftEntry[]): string {
  const about = entries.find(([key]) => message.startsWith(`${key}: `));
  if (about) return `${about[1].label}${message.slice(about[0].length)}`;
  return entries.length === 1 ? `${entries[0][1].label}: ${message}` : message;
}

/** Save the drafts of `group` through a card's own route. */
export function useDraftGroup(group: string, write: GroupWrite): void {
  const { registerWriter } = useSettingsForm();
  useEffect(() => registerWriter(group, write), [registerWriter, group, write]);
}

export interface DraftFieldOptions extends Omit<FieldDraft, "value" | "before" | "group"> {
  id: string;
  current: string;
  /** The card's group that saves it; a config key without one. */
  group?: string;
  /** Saves this field alone, instead of the config or a group. */
  write?: FieldWrite;
  /** Keep the draft while the field is out of sight, for a page that filters
   * its rows. A field that leaves the page takes its draft along otherwise. */
  keep?: boolean;
}

/** One field's draft over its saved value. */
export function useDraftField({ id, current, group, write, keep = false, ...draft }: DraftFieldOptions) {
  const { drafts, errors, saving, stage, registerWriter, submit } = useSettingsForm();
  useEffect(
    () => (write ? registerWriter(id, (values) => write(values[id])) : undefined),
    [registerWriter, id, write],
  );
  useEffect(() => (keep ? undefined : () => stage(id, null)), [stage, id, keep]);
  const staged = drafts.get(id);
  return {
    value: staged?.value ?? current,
    changed: staged !== undefined,
    error: errors.get(id) ?? null,
    saving,
    onChange: (value: string) =>
      stage(
        id,
        value === current ? null : { ...draft, group: write ? id : (group ?? CONFIG_GROUP), value, before: current },
      ),
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      submit();
    },
  };
}
