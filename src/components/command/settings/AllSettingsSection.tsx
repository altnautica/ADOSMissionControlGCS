"use client";

/**
 * @module command/settings/AllSettingsSection
 * @description Every key of the node's config, drawn from the schema the node
 * serves: one card per block, folded until it is opened or searched. The rows,
 * ranges and restart marks are the ones the other pages use. Nothing is written
 * before Save, switches and lists included, because many of these keys have no
 * page that explains them. Secrets show only whether one is set.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { InfoNote } from "./Section";
import {
  ConfigNumberField, ConfigSecretField, ConfigSelectField, ConfigTextField, ConfigToggleField, ReadoutRow,
} from "./ConfigFields";
import { configLabel, groupByBlock, keyWords } from "./config-words";
import { useSettingsForm } from "./SettingsForm";
import type { SettingFocus } from "./settings-nav";
import { readConfigPath } from "./use-node-config";
import type { ConfigLeaf } from "@/lib/agent/config-schema";
import { SWARM_CONFIG_KEYS, swarmModeLocked } from "@/lib/swarm/config-keys";
import { cn } from "@/lib/utils";

export function AllSettingsSection({ focus }: { focus: SettingFocus | null }) {
  const t = useTranslations("nodeSettings.all");
  const { schema, drafts, errors, readOnly, loading } = useSettingsForm();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(focus ? [focus.key.split(".")[0]] : []));
  // A search result can name a key while this page is already open.
  const [shownFocus, setShownFocus] = useState(focus);
  if (shownFocus !== focus) {
    setShownFocus(focus);
    if (focus) {
      setQuery("");
      setOpen(new Set([...open, focus.key.split(".")[0]]));
    }
  }

  const blocks = useMemo(() => (schema ? groupByBlock(schema) : []), [schema]);
  const parts = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = blocks
    .map(({ block, leaves }) => ({
      block,
      total: leaves.length,
      changed: leaves.filter((l) => drafts.has(l.key)).length,
      // A refused value must not hide in a folded block.
      refused: leaves.some((l) => errors.has(l.key)),
      leaves: parts.length === 0 ? leaves : leaves.filter((l) => parts.every((p) => keyWords(l).includes(p))),
    }))
    .filter((b) => b.leaves.length > 0);

  if (!schema) return <InfoNote>{loading || !readOnly ? t("reading") : t("noSchema")}</InfoNote>;
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-text-tertiary" aria-hidden />
        <input
          type="search"
          aria-label={t("search")}
          placeholder={t("search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-9 w-full rounded-md border border-border-default bg-bg-tertiary pr-3 pl-8 text-ui text-text-primary placeholder:text-text-tertiary focus-ring"
        />
      </div>
      {shown.length === 0 && <p className="py-6 text-center text-xs text-text-tertiary">{t("noMatch")}</p>}
      {shown.map(({ block, total, changed, refused, leaves }) => {
        const expanded = parts.length > 0 || refused || open.has(block);
        const Icon = expanded ? ChevronDown : ChevronRight;
        return (
          <section key={block} className="rounded-lg border border-border-default bg-bg-secondary">
            <h3>
              <button
                type="button"
                aria-expanded={expanded}
                disabled={parts.length > 0}
                onClick={() =>
                  setOpen((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(block)) next.add(block);
                    return next;
                  })}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 text-left focus-ring disabled:cursor-default"
              >
                <Icon size={14} className="text-text-tertiary" aria-hidden />
                <span className="text-ui font-medium text-text-primary">{configLabel(block)}</span>
                <span className={cn("ml-auto text-2xs", changed > 0 ? "text-accent-primary" : "text-text-tertiary")}>
                  {changed > 0 ? t("changed", { count: changed }) : t("count", { count: total })}
                </span>
              </button>
            </h3>
            {expanded && (
              <div className="border-t border-border-default px-3 pb-2">
                <Rows block={block} leaves={leaves} />
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** The rows of one block, with a heading where a deeper block starts. */
function Rows({ block, leaves }: { block: string; leaves: readonly ConfigLeaf[] }) {
  const byParent = new Map<string, ConfigLeaf[]>();
  for (const leaf of leaves) {
    const parent = leaf.key.split(".").slice(0, -1).join(".") || block;
    byParent.set(parent, [...(byParent.get(parent) ?? []), leaf]);
  }
  // The block's own keys come before the deeper ones.
  const groups = [...byParent].sort(([a], [b]) => Number(a !== block) - Number(b !== block));
  return groups.map(([parent, rows]) => (
    <div key={parent} className="@container">
      {parent !== block && (
        <h4 className="mt-3 mb-1 text-xs font-medium text-text-secondary">
          {parent.split(".").slice(1).map(configLabel).join(" › ")}
        </h4>
      )}
      <div className="grid gap-x-10 @min-[760px]:grid-cols-2">
        {rows.map((leaf) => <LeafRow key={leaf.key} leaf={leaf} />)}
      </div>
    </div>
  ));
}

function LeafRow({ leaf }: { leaf: ConfigLeaf }) {
  const t = useTranslations("nodeSettings.all");
  const tSwarm = useTranslations("nodeSettings.swarm");
  const { config, drafts } = useSettingsForm();
  const field = {
    staged: true,
    configKey: leaf.key,
    label: configLabel(leaf.key.split(".").pop() ?? leaf.key),
    help: (
      <>
        {leaf.description && <p className="mb-1.5">{leaf.description}</p>}
        <p className="font-mono text-2xs break-all">{leaf.key}</p>
      </>
    ),
  };
  if (leaf.secret) return <ConfigSecretField {...field} />;
  switch (leaf.kind.type) {
    case "bool":
      return <ConfigToggleField {...field} />;
    case "number":
      return <ConfigNumberField {...field} />;
    case "choice":
      return (
        <ConfigSelectField
          {...field}
          options={leaf.kind.values.map((value) => {
            // A save writes every draft at once, so an unlock held for it counts.
            const unlock = drafts.get(SWARM_CONFIG_KEYS.experimentalMotion);
            const unlocked = unlock ? unlock.value === "true" : readConfigPath(config, SWARM_CONFIG_KEYS.experimentalMotion);
            const disabled = leaf.key === SWARM_CONFIG_KEYS.mode && swarmModeLocked(value, unlocked);
            return { value, label: value || t("emptyChoice"), ...(disabled ? { disabled, description: tSwarm("modeLocked") } : {}) };
          })}
        />
      );
    case "text":
      return <ConfigTextField {...field} />;
    case "opaque": {
      const value = readConfigPath(config, leaf.key);
      const entries = Array.isArray(value) ? value.length : value && typeof value === "object" ? Object.keys(value).length : null;
      return (
        <div data-config-key={leaf.key}>
          <ReadoutRow text label={field.label} help={field.help} value={entries === null ? null : t("entries", { count: entries })} />
        </div>
      );
    }
  }
}
