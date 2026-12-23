"use client";

/**
 * @module plugins/parameters/SettingsPanelView
 * @description A plugin's settings as the operator sees them: section cards,
 * drawings and rows over one set of staged edits, with the change bar at the
 * end. It knows nothing about a drone, so the preview page draws a manifest
 * with the same component an installed extension uses.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Info } from "lucide-react";

import { BELOW_TOP_BAR, useFlightRoot } from "@/components/cockpit/flight/flight-sheet";
import { Button } from "@/components/ui/button";
import { ChangeBar } from "@/components/ui/change-bar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import type { PluginLocaleBundle } from "@/lib/plugins/plugin-locale";
import { layoutSettings, type PanelSection, type PluginSettings } from "@/lib/plugins/parameters/plugin-settings";
import { defaultFor, resolveBinding, type PluginParameter } from "@/lib/plugins/parameters/schema";
import { parameterLabel } from "@/lib/plugins/parameters/words";
import { cn } from "@/lib/utils";

import type { RowState } from "./ParameterRow";
import { usePanelModel } from "./panel-model";
import { SettingsSectionCard } from "./SettingsSectionCard";
import type { PluginConfig } from "./use-plugin-config";
import type { LiveReadings } from "./use-live-readings";
import { useSettingEdits, type CrossedPair } from "./use-setting-edits";

/**
 * `page`: changes wait in the change bar. `drawer`: a narrow surface used in
 * flight, where a change is written when it is released.
 */
export type SettingsPanelVariant = "page" | "drawer";

export interface SettingsPanelViewProps {
  settings: PluginSettings;
  strings: PluginLocaleBundle;
  config: PluginConfig;
  variant?: SettingsPanelVariant;
  /** Names the panel's unsaved edits; absent, leaving asks nothing. */
  guardId?: string;
  droneId?: string;
  live?: LiveReadings;
  /** Padding of the content. The change bar keeps the full width. */
  className?: string;
}

const NO_READINGS: LiveReadings = {};

/** Neighbouring sections without a drawing flow in columns together. The
 * blocks come from what the plugin declares, never from the current values: a
 * section that moved to another block while a value changed would be built
 * again, folded and without the focus. */
function blocksOf(sections: readonly PanelSection[]): PanelSection[][] {
  const blocks: PanelSection[][] = [];
  for (const section of sections) {
    const last = blocks[blocks.length - 1];
    if (last && !section.visual && !last[0].visual) last.push(section);
    else blocks.push([section]);
  }
  return blocks;
}

export function SettingsPanelView({
  settings,
  strings,
  config,
  variant = "page",
  guardId,
  droneId,
  live = NO_READINGS,
  className,
}: SettingsPanelViewProps) {
  const t = useTranslations("plugins.parameters");
  const { toast } = useToast();
  const { parameters, sections } = settings;
  const { stored, readState } = config;

  const labelOf = useCallback(
    (key: string) => {
      const param = parameters.find((p) => p.key === key);
      return param ? parameterLabel(param, strings) : key;
    },
    [parameters, strings],
  );
  const crossedText = ({ low, high }: CrossedPair) => t("mustBeBelow", { low: labelOf(low), high: labelOf(high) });

  // The question of a risky value. One at a time: a second replaces the first,
  // which then counts as answered no.
  const [asking, setAsking] = useState<readonly PluginParameter[]>([]);
  // On the flight screen the question stays below the bar that holds STOP.
  const flightRoot = useFlightRoot();
  const answer = useRef<((yes: boolean) => void) | null>(null);
  useEffect(() => () => answer.current?.(false), []);
  const settleQuestion = (yes: boolean) => {
    answer.current?.(yes);
    answer.current = null;
    setAsking([]);
  };
  const confirm = (params: readonly PluginParameter[]) => {
    answer.current?.(false);
    setAsking(params);
    const { promise, resolve } = Promise.withResolvers<boolean>();
    answer.current = resolve;
    return promise;
  };

  const edits = useSettingEdits({
    parameters,
    stored,
    live: variant === "drawer",
    write: config.write,
    confirm,
    notify: (reason) => toast(reason, "warning"),
    crossedText,
  });
  const panel = usePanelModel({ droneId, parameters, strings, live, locked: readState === "loading", edits });
  useUnsavedGuard({
    panelId: guardId ?? "plugin-settings",
    count: guardId ? edits.staged.size : 0,
    saving: edits.saving,
    save: edits.save,
    discard: edits.discard,
  });

  const blocks = useMemo(() => blocksOf(layoutSettings(parameters, sections)), [parameters, sections]);
  const visible = blocks
    .map((block) => ({
      id: block[0].id,
      cards: block
        .map((section) => ({ section, rows: section.parameters.filter((p) => panel.shown(p.key)) }))
        .filter(({ rows }) => rows.length > 0),
    }))
    .filter(({ cards }) => cards.length > 0);

  const untouched = !parameters.some((p) => resolveBinding(p) === "plugin.config" && stored[p.key] !== undefined);

  const problems = new Map(edits.crossed.flatMap((pair) => [[pair.low, crossedText(pair)], [pair.high, crossedText(pair)]] as const));
  const rowState = (param: PluginParameter): RowState => ({
    changed: edits.staged.has(param.key),
    // With nothing stored at all, one line says so for every setting.
    notStored:
      readState === "read" &&
      !untouched &&
      resolveBinding(param) === "plugin.config" &&
      stored[param.key] === undefined &&
      !edits.staged.has(param.key),
    problem: problems.get(param.key),
  });

  const valueText = (key: string, value: unknown): string =>
    typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? panel.text(key, value) : t("notSet");
  const items = [...edits.staged].map(([key, after]) => {
    const param = panel.param(key);
    const fallback = param && defaultFor(param.schema);
    return {
      id: key,
      label: labelOf(key),
      before: valueText(key, stored[key] ?? fallback),
      after: valueText(key, after ?? fallback),
    };
  });

  if (parameters.length === 0) return null;
  const plain = variant === "drawer";
  return (
    <div className="flex min-w-0 flex-col">
      <div className={cn("@container/panel w-full min-w-0 max-w-[1120px]", className)}>
        {readState === "unread" && (
          <div role="status" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-bg-tertiary px-3 py-1.5 text-xs text-text-secondary">
            <Info size={14} aria-hidden className="shrink-0 text-text-tertiary" />
            <span className="min-w-0 flex-1 basis-48">{t("unreadNote")}</span>
            <Button size="sm" variant="ghost" onClick={config.reload}>{t("retry")}</Button>
          </div>
        )}
        {readState === "read" && untouched && <p className="mb-2 text-xs text-text-tertiary">{t("allDefault")}</p>}
        <div className={cn("flex flex-col", plain ? "gap-4" : "gap-3")}>
          {visible.map(({ id, cards }) => (
            <div
              key={id}
              className={cn(
                "flex flex-col",
                plain ? "gap-4" : "gap-3",
                cards.length > 1 && "@min-[960px]/panel:block @min-[960px]/panel:columns-2 @min-[960px]/panel:gap-3 @min-[960px]/panel:[&>*:not(:last-child)]:mb-3",
              )}
            >
              {cards.map(({ section, rows }) => (
                <SettingsSectionCard
                  key={section.id}
                  panel={panel}
                  section={section}
                  rows={rows}
                  rowState={rowState}
                  plain={plain}
                  wide={cards.length === 1}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <ChangeBar
        items={items}
        saving={edits.saving}
        blocked={edits.blocked ? t("blocked") : undefined}
        onSave={() => {
          void edits.save().then((result) => {
            if (!result.ok && result.message) toast(result.message, "error");
          });
        }}
        onDiscard={edits.discard}
      />
      <ConfirmDialog
        open={asking.length > 0}
        overlayArea={flightRoot ? { container: flightRoot, style: BELOW_TOP_BAR } : undefined}
        title={asking.length === 1 ? labelOf(asking[0].key) : t("confirmTitle")}
        message={asking.map((p) => panel.sentence(p.ui?.confirm) ?? t("confirmFallback")).join("\n\n")}
        confirmLabel={t("confirmWrite")}
        onConfirm={() => settleQuestion(true)}
        onCancel={() => settleQuestion(false)}
      />
    </div>
  );
}
