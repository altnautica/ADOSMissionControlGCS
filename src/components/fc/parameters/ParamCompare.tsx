"use client";

/**
 * A parameter file beside what the vehicle holds: what differs, what the
 * vehicle lacks, and a write of the chosen rows. The file is read in the
 * vehicle's own names and units first.
 *
 * @module fc/parameters/ParamCompare
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useVirtualizer } from "@tanstack/react-virtual";
import { CheckSquare, FileText, HardDrive, Search, Square, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Meter } from "@/components/ui/meter";
import { useToast } from "@/components/ui/toast";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { importParams } from "@/lib/fc/import-params";
import { judgeValues, limitsOf, plainWords, refusalText } from "@/lib/fc/param-judgement";
import { confirmArmedParamWrite, describeParamBatch, writeParamBatch } from "@/lib/fc/param-write";
import { compareParams, parseParamFile, type ParamDiff, type ParsedParam } from "@/lib/formats/param-file-parser";
import { formatParamNumber } from "@/lib/protocol/param-display";
import { paramRangeWarning, paramRefusal } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { DroneProtocol } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import { useDroneManager } from "@/stores/drone-manager";
import { useSaveQuestionStore } from "@/stores/param-save-question-store";
import { FILTER_KEYS, FILTER_MODES, STATUS_KEYS, STATUS_STYLES, type FilterMode } from "./param-compare-helpers";
import { isIdentityParam, isReadOnly } from "./parameter-grid-utils";

/** Pending-write records from this surface are attributed to the grid it opens from. */
const PANEL_ID = "parameters";
const ROW = 28;
const COLUMNS = "2rem minmax(0,1fr) 7rem 7rem 8rem";

export interface ParamCompareApplied {
  protocol: DroneProtocol;
  /** What landed, with the values the vehicle holds now. */
  written: ReadonlyMap<string, number>;
  /** Every selected parameter landed on the vehicle. */
  allLanded: boolean;
  /** A parameter that landed needs an FC restart. */
  rebootRequired: boolean;
}

interface ParamCompareProps {
  /** Every number the vehicle holds, by its own names. */
  fcParams: ReadonlyMap<string, number>;
  /** `fcParams` lacks some, so what is not in it may still be on the vehicle. */
  partial?: boolean;
  metadata: ReadonlyMap<string, ParamMetadata>;
  /** Called whenever at least one parameter landed. */
  onApplied: (result: ParamCompareApplied) => void;
  /** Told while a file is written, when the view must stay open. */
  onApplying?: (applying: boolean) => void;
}

interface LoadedFile {
  name: string;
  params: readonly ParsedParam[];
  /** Settings of the file that are text, which a file cannot write. */
  words: readonly string[];
}

export function ParamCompare({ fcParams, partial = false, metadata, onApplied, onApplying }: ParamCompareProps) {
  const tl = useTranslations("fcPanels.paramCompare");
  const tCommit = useTranslations("panelCommit");
  const t = useTranslations("fcToasts.parameters");
  // A whole file is not applied to a vehicle that may be armed.
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<LoadedFile | null>(null);
  /** What was written from here, over the values the view was opened with. */
  const [landed, setLanded] = useState<ReadonlyMap<string, number>>(new Map());
  /** Rows the operator ticked or cleared; the rest follow from what differs. */
  const [ticked, setTicked] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [search, setSearch] = useState("");
  const [applying, setApplying] = useState<AbortController | null>(null);

  const held = useMemo(() => (landed.size > 0 ? new Map([...fcParams, ...landed]) : fcParams), [fcParams, landed]);
  const diffs = useMemo(() => (file ? compareParams(file.params, held) : []), [file, held]);
  const limits = useCallback(
    (name: string) => limitsOf(useDroneManager.getState().getSelectedProtocol(), metadata, name),
    [metadata],
  );

  // Never offered for writing: a parameter the vehicle lacks, a read-only one,
  // a sensor's identity (another board's file would mark this one's
  // calibration as stale), and a value the vehicle cannot hold.
  const selectable = useMemo(() => new Set(diffs.filter((d) =>
    (d.status === "changed" || (d.status === "added" && partial))
    && !isReadOnly(d.name, metadata.get(d.name))
    && !isIdentityParam(d.name, metadata.get(d.name))
    && !paramRefusal(d.name, d.fileValue, limits(d.name))).map((d) => d.name)), [diffs, partial, metadata, limits]);
  const isSelected = useCallback(
    (d: ParamDiff) => selectable.has(d.name) && (ticked.get(d.name) ?? d.status === "changed"),
    [selectable, ticked],
  );
  const chosen = useMemo(() => diffs.filter(isSelected), [diffs, isSelected]);

  const stats = useMemo(() => {
    const counts = { changed: 0, added: 0, unchanged: 0 };
    for (const d of diffs) counts[d.status] += 1;
    return { ...counts, total: diffs.length };
  }, [diffs]);

  const rows = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return diffs.filter((d) => (filterMode === "all" || d.status === filterMode) && words.every((word) => d.name.toLowerCase().includes(word)));
  }, [diffs, filterMode, search]);

  /** What is wrong with a value of the file; the ones the vehicle has already are its own business. */
  const noteOf = (d: ParamDiff): RowNote | null => {
    if (d.status === "unchanged") return null;
    const known = limits(d.name);
    const refusal = paramRefusal(d.name, d.fileValue, known);
    const range = paramRangeWarning(d.name, d.fileValue, known);
    const { show } = plainWords(d.name, known.meta);
    if (refusal) return { text: tl("refused"), title: refusalText(refusal, show, (key, words) => tCommit(`limits.${key}`, words)) };
    return range && { text: tl("outside"), title: tl("outsideRange", { min: show(range.min), max: show(range.max) }) };
  };

  const load = async (picked: File) => {
    const protocol = useDroneManager.getState().getSelectedProtocol();
    if (!protocol) return;
    const { params, words } = await importParams(parseParamFile(await picked.text()), protocol, fcParams, metadata);
    if (params.length === 0) toast(t("noParamsInFile"), "error");
    setFile({ name: picked.name, params, words });
    setLanded(new Map());
    setTicked(new Map());
    setSearch("");
    setFilterMode("all");
  };

  const tickAll = (on: boolean) => setTicked(new Map([...selectable].map((name) => [name, on])));

  const progress = useRef<(done: number, total: number) => void>(() => {});
  const apply = async () => {
    const { selectedDroneId, getSelectedProtocol } = useDroneManager.getState();
    const protocol = getSelectedProtocol();
    if (!protocol || !selectedDroneId || chosen.length === 0 || isHardBlocked) return;
    const { outOfRange } = judgeValues(
      chosen.map((d) => [d.name, d.fileValue] as const), limits, (key, words) => tCommit(`limits.${key}`, words),
    );
    if (!(await useSaveQuestionStore.getState().askOutOfRange(outOfRange))) return;
    // Same armed-write guard as every other parameter write: one confirmation
    // naming the whole batch before anything reaches the vehicle.
    if (!(await confirmArmedParamWrite(selectedDroneId, PANEL_ID, chosen.map((d) => d.name)))) return;

    const run = new AbortController();
    setApplying(run);
    onApplying?.(true);
    const outcome = await writeParamBatch(
      protocol,
      chosen.map((d) => ({
        name: d.name, value: d.fileValue, oldValue: d.fcValue ?? undefined, rebootRequired: metadata.get(d.name)?.rebootRequired,
      })),
      PANEL_ID,
      { signal: run.signal, onProgress: (done, total) => progress.current(done, total) },
    );
    setApplying(null);
    onApplying?.(false);

    const { message, level, failures } = describeParamBatch(outcome, (key, words) => tCommit(`batch.${key}`, words));
    const shown = failures.slice(0, 5).join(", ");
    const more = failures.length - 5;
    toast(failures.length === 0 ? message
      : more > 0 ? t("batchFailedWithMore", { summary: message, params: shown, more })
      : t("batchFailed", { summary: message, params: shown }), level);

    // The drone the file went to may no longer be the one on screen.
    if (outcome.written.size > 0 && useDroneManager.getState().selectedDroneId === selectedDroneId) {
      // What landed now matches the file; what failed stays selected so the
      // operator can retry it without re-loading the file.
      setLanded((before) => new Map([...before, ...outcome.written]));
      onApplied({ protocol, written: outcome.written, allLanded: failures.length === 0, rebootRequired: outcome.rebootRequired });
    }
  };

  return (
    <div className="flex h-[70vh] flex-col gap-4">
      <div className="flex items-center gap-3">
        <Button variant="secondary" size="sm" icon={<Upload size={12} />} disabled={applying !== null} onClick={() => fileInputRef.current?.click()}>
          {tl("loadParamFile")}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".param,.params,.parm,.txt"
          className="hidden"
          aria-label={tl("loadParamFile")}
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) void load(picked);
            e.target.value = "";
          }}
        />
        {file && (
          <div className="flex items-center gap-1.5 text-xs text-text-secondary">
            <FileText size={12} aria-hidden />
            <span className="font-mono">{file.name}</span>
            <span className="text-text-tertiary">{tl("fileParamCount", { count: stats.total })}</span>
          </div>
        )}
      </div>

      {file && file.words.length > 0 && (
        <p className="text-xs text-text-secondary" title={file.words.join(", ")}>{tl("textNotApplied", { count: file.words.length })}</p>
      )}

      {diffs.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="warning" size="sm">{tl("changedCount", { count: stats.changed })}</Badge>
            <Badge variant="info" size="sm">{tl("addedCount", { count: stats.added })}</Badge>
            <Badge variant="neutral" size="sm">{tl("unchangedCount", { count: stats.unchanged })}</Badge>
            <Button variant="ghost" size="sm" icon={<CheckSquare size={12} />} onClick={() => tickAll(true)} disabled={selectable.size === 0 || applying !== null}>
              {tl("selectAll")}
            </Button>
            <Button variant="ghost" size="sm" icon={<Square size={12} />} onClick={() => tickAll(false)} disabled={chosen.length === 0 || applying !== null}>
              {tl("selectNone")}
            </Button>
          </div>
          {stats.added > 0 && !partial && <p className="text-xs text-text-secondary">{tl("notOnVehicleHint")}</p>}

          <div className="flex items-center gap-2">
            <label className="relative max-w-xs flex-1">
              <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label={tl("filterParams")}
                placeholder={tl("filterParams")}
                className="h-7 w-full rounded-md border border-border-default bg-bg-tertiary pl-7 pr-2 text-xs text-text-primary focus-ring placeholder:text-text-tertiary"
              />
            </label>
            {FILTER_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={filterMode === mode}
                onClick={() => setFilterMode(mode)}
                className={cn(
                  "cursor-pointer rounded-md px-2 py-1 text-xs transition-colors focus-ring",
                  filterMode === mode ? "bg-accent-primary/10 text-accent-primary" : "text-text-tertiary hover:text-text-secondary",
                )}
              >
                {tl(FILTER_KEYS[mode], { count: mode === "all" ? stats.total : stats[mode] })}
              </button>
            ))}
          </div>

          <DiffRows
            rows={rows}
            isSelectable={(d) => selectable.has(d.name) && applying === null}
            isSelected={isSelected}
            onToggle={(d) => setTicked((before) => new Map(before).set(d.name, !isSelected(d)))}
            noteOf={noteOf}
          />

          {applying && <ApplyProgress total={chosen.length} report={progress} onCancel={() => applying.abort()} />}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-text-tertiary">{tl("selectedOf", { selected: chosen.length, total: selectable.size })}</span>
            {isHardBlocked && <span role="alert" className="text-xs text-status-warning">{hardBlockMessage}</span>}
            <Button variant="primary" size="sm" icon={<HardDrive size={12} />} onClick={() => void apply()} disabled={chosen.length === 0 || isHardBlocked} loading={applying !== null}>
              {tl("applyN", { count: chosen.length })}
            </Button>
          </div>
        </>
      )}

      {!file && (
        <div className="flex flex-col items-center justify-center gap-2 py-8 text-text-tertiary">
          <FileText size={24} strokeWidth={1.5} aria-hidden />
          <p className="text-xs">{tl("loadAParamFileTo")}</p>
        </div>
      )}
    </div>
  );
}

/** Holds the count itself, so a write of hundreds of values redraws this line and nothing else. */
function ApplyProgress({ total, report, onCancel }: {
  total: number;
  report: React.RefObject<(done: number, total: number) => void>;
  onCancel: () => void;
}) {
  const tl = useTranslations("fcPanels.paramCompare");
  const [done, setDone] = useState(0);
  useEffect(() => {
    report.current = setDone;
    return () => { report.current = () => {}; };
  }, [report]);
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <Meter badWhen="none" label={tl("applyingProgress", { current: done, total })} value={(done / total) * 100} />
      </div>
      <Button variant="secondary" size="sm" onClick={onCancel}>{tl("stop")}</Button>
    </div>
  );
}

interface RowNote {
  text: string;
  title: string;
}

function DiffRows({ rows, isSelectable, isSelected, onToggle, noteOf }: {
  rows: readonly ParamDiff[];
  isSelectable: (d: ParamDiff) => boolean;
  isSelected: (d: ParamDiff) => boolean;
  onToggle: (d: ParamDiff) => void;
  noteOf: (d: ParamDiff) => RowNote | null;
}) {
  const tl = useTranslations("fcPanels.paramCompare");
  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => ROW, overscan: 10 });
  return (
    <div ref={scroller} role="table" aria-label={tl("fileValue")} aria-rowcount={rows.length + 1} className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border-default text-xs">
      <div role="row" className="sticky top-0 z-10 grid items-center border-b border-border-default bg-bg-tertiary py-1.5 text-2xs font-medium text-text-tertiary" style={{ gridTemplateColumns: COLUMNS }}>
        <span role="columnheader" aria-label={tl("chosen")} />
        <span role="columnheader" className="px-2">{tl("parameter")}</span>
        <span role="columnheader" className="px-2 text-right">{tl("fcValue")}</span>
        <span role="columnheader" className="px-2 text-right">{tl("fileValue")}</span>
        <span role="columnheader" className="px-2 text-center">{tl("status")}</span>
      </div>
      {rows.length === 0 && <p className="px-4 py-8 text-center text-text-tertiary">{tl("noParametersMatchTheCurrent")}</p>}
      <div className="relative" style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map(({ index, start }) => {
          const d = rows[index];
          const open = isSelectable(d);
          const on = isSelected(d);
          const note = noteOf(d);
          return (
            // The whole row is a target; the box inside it is the control.
            <label
              key={d.name}
              role="row"
              aria-rowindex={index + 2}
              className={cn("absolute inset-x-0 top-0 grid items-center border-b border-border-default/50", open && "cursor-pointer hover:bg-bg-tertiary/50", on && "bg-accent-primary/5")}
              style={{ height: ROW, transform: `translateY(${start}px)`, gridTemplateColumns: COLUMNS }}
            >
              <span role="cell" className="text-center">
                {open && <input type="checkbox" aria-label={d.name} checked={on} onChange={() => onToggle(d)} className="cursor-pointer accent-accent-primary" />}
              </span>
              <span role="cell" className="truncate px-2 font-mono text-text-primary">{d.name}</span>
              <span role="cell" className="truncate px-2 text-right font-mono text-text-secondary">{d.fcValue === null ? "—" : formatParamNumber(d.fcValue)}</span>
              <span
                role="cell"
                title={note?.title}
                className={cn("truncate px-2 text-right font-mono", d.status === "changed" ? "text-status-warning" : "text-text-secondary")}
              >
                {note && <span className="mr-1 font-sans text-2xs text-status-warning">{note.text}</span>}
                {formatParamNumber(d.fileValue)}
              </span>
              <span role="cell" className={cn("truncate px-2 text-center text-2xs", STATUS_STYLES[d.status])}>{tl(STATUS_KEYS[d.status])}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
