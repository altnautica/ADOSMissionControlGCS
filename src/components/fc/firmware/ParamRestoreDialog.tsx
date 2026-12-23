"use client";

/**
 * Reviewed parameter restore: a diff of a parameter set (a .param file or the
 * backup taken before a flash) against what the flight controller holds now.
 * Unchanged and read-only entries are skipped, the operator picks what to
 * write, and nothing is written while the vehicle is armed.
 *
 * @module fc/firmware/ParamRestoreDialog
 */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import type { DroneProtocol } from "@/lib/protocol/types";
import { compareParams, type ParamDiff, type ParsedParam, type ParsedWord } from "@/lib/formats/param-file-parser";
import { documentedParam } from "@/lib/fc/documented-param";
import { importParams } from "@/lib/fc/import-params";
import { judgeValues, limitsOf } from "@/lib/fc/param-judgement";
import { describeParamBatch, writeParamBatch } from "@/lib/fc/param-write";
import { formatParamNumber } from "@/lib/protocol/param-display";
import { paramRefusal } from "@/lib/protocol/param-fixed-limits";
import { useSaveQuestionStore } from "@/stores/param-save-question-store";
import { isReadOnly } from "@/components/fc/parameters/parameter-grid-utils";

/** Pending-write records from this surface are attributed to the firmware panel. */
const PANEL_ID = "firmware";

const NO_WORDS: readonly ParsedWord[] = [];

interface ParamRestoreDialogProps {
  open: boolean;
  /** Where the values come from, e.g. a file name or "backup from <time>". */
  sourceLabel: string;
  /** The vehicle being written, named in the title. */
  targetLabel: string;
  entries: readonly ParsedParam[];
  /** Settings of the file whose value is a word. */
  words?: readonly ParsedWord[];
  protocol: DroneProtocol | null;
  onClose: () => void;
  /** Called once at least one parameter landed. */
  onApplied?: () => void;
}

export function ParamRestoreDialog({
  open, sourceLabel, targetLabel, entries, words = NO_WORDS, protocol, onClose, onApplied,
}: ParamRestoreDialogProps) {
  const tl = useTranslations("fcPanels.paramRestoreDialog");
  const tCommit = useTranslations("panelCommit");
  const metadata = useParamMetadataMap();
  const { toast } = useToast();
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const [diffs, setDiffs] = useState<ParamDiff[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [writing, setWriting] = useState(false);

  // Diff against a fresh read of the vehicle each time the dialog opens.
  useEffect(() => {
    if (!open || !protocol) return;
    let cancelled = false;
    setDiffs(null);
    setLoadError(null);
    protocol.getAllParameters()
      .then(async (fcParams) => {
        const fc = new Map(fcParams.filter((p) => p.text === undefined).map((p) => [p.name, p.value]));
        const { params } = await importParams({ params: [...entries], words: [...words] }, protocol, fc, metadata);
        if (cancelled) return;
        const rows = compareParams(params, fc)
          .filter((d) => d.status !== "unchanged" && !isReadOnly(d.name, documentedParam(metadata, d.name)));
        setDiffs(rows);
        setSelected(new Set(rows.filter((d) => d.status === "changed").map((d) => d.name)));
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => { cancelled = true; };
  }, [open, protocol, entries, words, metadata]);

  const toggle = useCallback((name: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  const limits = useCallback((name: string) => limitsOf(protocol, metadata, name), [protocol, metadata]);
  // The list is whole, so what is not in it cannot be written.
  const offered = useCallback((d: ParamDiff) => d.fcValue !== null && !paramRefusal(d.name, d.fileValue, limits(d.name)), [limits]);
  const chosen = useMemo(() => (diffs ?? []).filter((d) => selected.has(d.name) && offered(d)), [diffs, selected, offered]);

  const apply = useCallback(async () => {
    if (!protocol || chosen.length === 0 || isHardBlocked) return;
    const { outOfRange } = judgeValues(
      chosen.map((d) => [d.name, d.fileValue] as const), limits, (key, values) => tCommit(`limits.${key}`, values),
    );
    if (!(await useSaveQuestionStore.getState().askOutOfRange(outOfRange))) return;
    setWriting(true);
    try {
      const outcome = await writeParamBatch(
        protocol,
        chosen.map((d) => ({ name: d.name, value: d.fileValue, oldValue: d.fcValue ?? undefined, rebootRequired: limits(d.name).meta?.rebootRequired })),
        PANEL_ID,
      );
      const { message, level, failures } = describeParamBatch(outcome, (key, values) => tCommit(`batch.${key}`, values));
      toast(failures.length > 0 ? `${message}. ${failures.slice(0, 5).join(", ")}` : message, level);
      if (outcome.written.size > 0) onApplied?.();
      onClose();
    } finally {
      setWriting(false);
    }
  }, [protocol, chosen, limits, isHardBlocked, toast, tCommit, onApplied, onClose]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tl("title", { target: targetLabel })}
      role="alertdialog"
      size="md"
      closeBlocked={writing}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={writing}>{tl("cancel")}</Button>
          <Button
            variant="danger"
            onClick={() => void apply()}
            disabled={!protocol || chosen.length === 0 || isHardBlocked || writing}
            loading={writing}
          >
            {tl("write", { count: chosen.length })}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-xs">
        <p className="text-text-secondary">
          {tl("about", { source: sourceLabel, target: targetLabel })}
        </p>
        {isHardBlocked && <p className="text-status-error" role="alert">{hardBlockMessage}</p>}
        {!protocol && <p className="text-status-warning">{tl("connectTheFlightControllerTo")}</p>}
        {loadError && <p className="text-status-error" role="alert">{tl("readFailed", { reason: loadError })}</p>}
        {protocol && !diffs && !loadError && <p className="text-text-tertiary">{tl("readingCurrentParameters")}</p>}
        {diffs && diffs.length === 0 && <p className="text-text-tertiary">{tl("nothingToRestoreEveryValue")}</p>}
        {diffs && diffs.length > 0 && (
          <div className="max-h-[50vh] overflow-y-auto border border-border-default">
            <table className="w-full font-mono">
              <thead className="bg-bg-tertiary text-text-tertiary text-2xs">
                <tr>
                  <th className="w-6" />
                  <th className="text-left px-2 py-1">{tl("name")}</th>
                  <th className="text-right px-2 py-1">{tl("now")}</th>
                  <th className="text-right px-2 py-1">{tl("restore")}</th>
                </tr>
              </thead>
              <tbody>
                {diffs.map((d) => (
                  <tr key={d.name} className="border-t border-border-default">
                    <td className="px-1 text-center">
                      <input
                        type="checkbox"
                        checked={selected.has(d.name) && offered(d)}
                        disabled={!offered(d)}
                        onChange={() => toggle(d.name)}
                        aria-label={tl("restoreParam", { name: d.name })}
                      />
                    </td>
                    <td className="px-2 py-1 text-text-primary">{d.name}</td>
                    <td className="px-2 py-1 text-right text-text-tertiary">{d.fcValue === null ? tl("notOnVehicle") : formatParamNumber(d.fcValue)}</td>
                    <td className="px-2 py-1 text-right text-text-primary">{formatParamNumber(d.fileValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
