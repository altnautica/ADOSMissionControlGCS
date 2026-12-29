"use client";

import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import { useTranslations } from "next-intl";
import { useVirtualizer } from "@tanstack/react-virtual";
import { BitmaskEditor } from "@/components/ui/bitmask-editor";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useFavouriteParams } from "@/hooks/use-favourite-params";
import { useParamRecords } from "@/hooks/use-param-records";
import type { ParamDocContext } from "@/lib/protocol/param-docs";
import { storedBits } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { FirmwareType, ParameterValue } from "@/lib/protocol/types";
import type { ParamColumnVisibility } from "@/stores/settings-store";
import { ParameterRow } from "./ParameterRow";
import { buildSearchHaystack, filterBySearch, isReadOnly, riskyValue, type RiskyValueKey } from "./parameter-grid-utils";

interface ParameterGridProps {
  parameters: ParameterValue[];
  modified: Map<string, number>;
  onModify: (name: string, value: number) => void;
  /** Take one edit back. */
  onUnstage: (name: string) => void;
  /** Decides what the vehicle takes; Betaflight and iNav check ranges themselves. */
  firmware?: FirmwareType | null;
  filter: string;
  showModifiedOnly: boolean;
  metadata?: Map<string, ParamMetadata>;
  /** Defaults by name; null or absent means unknown, and nothing is marked. */
  defaults?: ReadonlyMap<string, number> | null;
  columnVisibility: ParamColumnVisibility;
  docContext?: ParamDocContext | null;
  docsLinkLabel?: string;
  /** Exact parameter name to highlight, scroll to and focus (e.g. from the
   *  command palette), so "RTL_ALT" lands on RTL_ALT, not RTL_ALT_FINAL. */
  focusParam?: string | null;
  /** Bumped on every jump to `focusParam`, so picking the same parameter
   *  again focuses its row again. */
  focusRequest?: number;
}

const ROW_HEIGHT = 32;

/** Every column in order: the least it needs in pixels, and its share of what is left.
 *  The ones shown by default fit beside the category list of a 1280 px window. */
const COLUMNS: readonly { key?: keyof ParamColumnVisibility; min: number; grow?: number }[] = [
  { min: 28 }, // The star.
  { key: "index", min: 54 },
  { key: "name", min: 210, grow: 2 },
  { key: "description", min: 120, grow: 1.5 },
  { key: "value", min: 140, grow: 2 },
  { key: "options", min: 124, grow: 1.5 },
  { key: "range", min: 124, grow: 1 },
  { key: "units", min: 60, grow: 0.5 },
  { key: "type", min: 72, grow: 0.5 },
];

const HEADER_CLASS = "px-3 py-2 text-left text-xs font-medium whitespace-nowrap text-text-tertiary";

export function ParameterGrid({ parameters, modified, onModify, onUnstage, firmware = null, filter, showModifiedOnly, metadata, defaults = null, columnVisibility, docContext = null, docsLinkLabel, focusParam = null, focusRequest = 0 }: ParameterGridProps) {
  const tr = useTranslations("fcPanels.parameterGrid");
  const t = useTranslations("parameters");
  const [bitmaskEditParam, setBitmaskEditParam] = useState<string | null>(null);
  /** A value that is asked about before it is staged. */
  const [asked, setAsked] = useState<{ name: string; value: number; key: RiskyValueKey } | null>(null);
  const parentRef = useRef<HTMLDivElement>(null);
  const { isFavourite, toggle } = useFavouriteParams();
  const { pendingWrites } = useParamRecords();

  const stage = useCallback((name: string, value: number) => {
    const key = riskyValue(name, value);
    if (key) setAsked({ name, value, key });
    else onModify(name, value);
  }, [onModify]);

  const vis = columnVisibility;

  const { template, minWidth } = useMemo(() => {
    const shown = COLUMNS.filter(({ key }) => !key || vis[key]);
    return {
      template: shown.map(({ min, grow }) => (grow ? `minmax(${min}px, ${grow}fr)` : `${min}px`)).join(" "),
      minWidth: shown.reduce((sum, { min }) => sum + min, 0),
    };
  }, [vis]);

  // Per-metadata search haystack (name + humanName + description + all enum /
  // bitmask labels), built once per metadata load so a keystroke is one
  // `.includes` rather than re-walking every param's option Maps.
  const searchHaystack = useMemo(
    () => buildSearchHaystack(metadata, metadata ? [...metadata.keys()] : []),
    [metadata],
  );

  const filtered = useMemo(() => {
    let result = parameters;
    if (showModifiedOnly) {
      result = result.filter((p) => modified.has(p.name));
    }
    if (filter) result = filterBySearch(result, searchHaystack, filter);
    return result;
  }, [parameters, filter, showModifiedOnly, modified, searchHaystack]);

  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  });

  // The target is focused once per jump (`focusRequest`); it stays highlighted (and
  // focusable) until the owner clears it, so a later filter edit neither
  // pulls focus back to the row nor drops the row the operator landed on.
  const focusIndex = focusParam ? filtered.findIndex((p) => p.name === focusParam) : -1;
  const focusedJump = useRef<string | null>(null);
  useEffect(() => {
    if (!focusParam) { focusedJump.current = null; return; }
    const jump = `${focusRequest}:${focusParam}`;
    if (focusIndex < 0 || focusedJump.current === jump) return;
    focusedJump.current = jump;
    rowVirtualizer.scrollToIndex(focusIndex, { align: "center" });
    const frame = requestAnimationFrame(() => {
      parentRef.current?.querySelector<HTMLElement>('[data-param-focus="true"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusParam, focusRequest, focusIndex, rowVirtualizer]);

  const bits = bitmaskEditParam === null ? undefined : metadata?.get(bitmaskEditParam);
  const bitsParam = bitmaskEditParam === null ? undefined : parameters.find((p) => p.name === bitmaskEditParam);
  const header = (label: string) => <div role="columnheader" className={HEADER_CLASS}>{label}</div>;

  return (
    <div ref={parentRef} role="table" aria-label={t("title")} aria-rowcount={filtered.length + 1} className="flex-1 overflow-auto">
      <div className="text-xs" style={{ minWidth }}>
        <div
          role="row"
          className="sticky top-0 z-10 grid items-center border-b border-border-default bg-bg-secondary"
          style={{ gridTemplateColumns: template }}
        >
          <div role="columnheader" aria-label={t("favouriteColumn")} />
          {vis.index && header("#")}
          {vis.name && header(tr("name"))}
          {vis.description && header(tr("description"))}
          {vis.value && header(tr("value"))}
          {vis.options && header(t("optionsColumn"))}
          {vis.range && header(tr("range"))}
          {vis.units && header(tr("units"))}
          {vis.type && header(tr("type"))}
        </div>

        <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: "relative" }}>
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-text-tertiary">
              {t(parameters.length === 0 ? "noParamsLoaded" : !showModifiedOnly ? "noResults" : modified.size === 0 ? "noneModified" : "noneModifiedMatch")}
            </div>
          ) : (
            rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const param = filtered[virtualRow.index];
              return (
                <ParameterRow
                  key={`${param.name}-${param.index}`}
                  param={param}
                  meta={metadata?.get(param.name)}
                  firmware={firmware}
                  staged={modified.get(param.name)}
                  unstored={pendingWrites.has(param.name)}
                  defaultValue={param.text === undefined ? defaults?.get(param.name) : undefined}
                  favourite={isFavourite(param.name)}
                  focused={param.name === focusParam}
                  columns={vis}
                  template={template}
                  start={virtualRow.start}
                  rowIndex={virtualRow.index + 2}
                  docContext={docContext}
                  docsLinkLabel={docsLinkLabel}
                  onStage={stage}
                  onUnstage={onUnstage}
                  onToggleFavourite={toggle}
                  onEditBits={setBitmaskEditParam}
                />
              );
            })
          )}
        </div>
      </div>

      {bitmaskEditParam !== null && bits?.bitmask && (
        <BitmaskEditor
          open
          title={t("bitmaskTitle", { name: bitmaskEditParam })}
          bitmask={bits.bitmask}
          value={modified.get(bitmaskEditParam) ?? bitsParam?.value ?? 0}
          readOnly={isReadOnly(bitmaskEditParam, bits)}
          onApply={(next) => onModify(bitmaskEditParam, storedBits(next, { meta: bits, type: bitsParam?.type }))}
          onClose={() => setBitmaskEditParam(null)}
        />
      )}
      <ConfirmDialog
        open={asked !== null}
        title={t("riskyTitle", { name: asked?.name ?? "" })}
        message={asked ? t(`risky.${asked.key}`) : ""}
        confirmLabel={t("riskyConfirm", { value: asked?.value ?? 0 })}
        variant="danger"
        onCancel={() => setAsked(null)}
        onConfirm={() => {
          if (asked) onModify(asked.name, asked.value);
          setAsked(null);
        }}
      />
    </div>
  );
}
