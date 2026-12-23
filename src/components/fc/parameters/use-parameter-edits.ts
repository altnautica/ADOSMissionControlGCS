/**
 * Staged edits and every write the raw Parameters grid makes: the batch write
 * of staged values, the factory reset and the reboot a reboot-required write
 * asks for. Owns the downloaded list through {@link useParameterList}, so a
 * fresh list always clears the staged edits made against the old one.
 *
 * @module fc/parameters/use-parameter-edits
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { useDroneManager } from "@/stores/drone-manager";
import { confirmArmedParamWrite, describeParamBatch, writeParamBatch } from "@/lib/fc/param-write";
import { rebootVehicle } from "@/lib/fc/vehicle-restart";
import { sameParamValue } from "@/lib/protocol/param-value-codec";
import type { PanelSaveResult } from "@/stores/dirty-panels-store";
import type { ParameterValue } from "@/lib/protocol/types";
import { exportParamFile } from "./param-file-io";
import { describeRefusal } from "@/lib/protocol/param-fixed-limits";
import { vehicleMayBeArmed } from "../shared/RebootFcButton";
import { useParameterList, type ParameterListState } from "./use-parameter-list";

/**
 * Panel id every write from this surface is attributed to, in the armed-confirm
 * dialog and the pending-write records. The FC panels use their own ids.
 */
const PANEL_ID = "parameters";

export interface ParameterEditsState extends ParameterListState {
  /** Staged values by parameter name, not yet on the vehicle. */
  modified: Map<string, number>;
  /** Values the vehicle holds, without staged edits. */
  fcParamMap: Map<string, number>;
  saving: boolean;
  writeProgress: { current: number; total: number };
  /** The staged batch as old/new pairs, for the write confirmation. */
  writeChanges: { name: string; oldValue: number | undefined; newValue: number }[];
  showRebootPrompt: boolean;
  setShowRebootPrompt: (show: boolean) => void;
  stage: (name: string, value: number) => void;
  revert: () => void;
  /** Write every staged value; what landed leaves the staged set. */
  writeStaged: () => Promise<PanelSaveResult>;
  resetToDefaults: () => Promise<void>;
  reboot: () => Promise<void>;
  exportMissionPlanner: () => void;
  exportQgc: () => void;
}

export function useParameterEdits(): ParameterEditsState {
  const t = useTranslations("parameters");
  const tToast = useTranslations("fcToasts.parameters");
  const { toast } = useToast();
  const [modified, setModified] = useState<Map<string, number>>(new Map());
  const resetModified = useCallback(() => setModified(new Map()), []);
  const list = useParameterList(resetModified);
  const { parameters, metadata, setError, downloadParams, applyWritten } = list;
  const [saving, setSaving] = useState(false);
  const [writeProgress, setWriteProgress] = useState({ current: 0, total: 0 });
  const [showRebootPrompt, setShowRebootPrompt] = useState(false);

  // Pre-built Map for O(1) lookups instead of O(n) .find() calls
  const paramsByName = useMemo(() => {
    const map = new Map<string, ParameterValue>();
    for (const p of parameters) map.set(p.name, p);
    return map;
  }, [parameters]);

  // The compare view diffs a file against what the vehicle holds, so staged
  // (unwritten) grid edits stay out of its "FC Value" column.
  const fcParamMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of parameters) map.set(p.name, p.value);
    return map;
  }, [parameters]);

  const stage = useCallback((name: string, value: number) => {
    setModified((prev) => {
      const original = paramsByName.get(name);
      if (original && sameParamValue(original.value, value)) { const next = new Map(prev); next.delete(name); return next; }
      return new Map(prev).set(name, value);
    });
  }, [paramsByName]);

  const writeStaged = useCallback(async (): Promise<PanelSaveResult> => {
    const { selectedDroneId } = useDroneManager.getState();
    const protocol = useDroneManager.getState().getSelectedProtocol();
    if (!protocol || !selectedDroneId) return { ok: false, message: t("noDroneConnected") };
    if (modified.size === 0) return { ok: true };

    const entries = Array.from(modified.entries());
    // The write dialog refuses these too; leaving the page with Save skips it.
    const refusals = entries.flatMap(([name, value]) => describeRefusal(name, value, metadata.get(name)) ?? []);
    if (refusals.length > 0) {
      const message = `Not saved: ${refusals.join("; ")}`;
      setError(message);
      return { ok: false, message };
    }
    // Armed-write guard, the same one every FC panel pops: an armed vehicle
    // gets an explicit confirmation naming the parameters about to change.
    const confirmed = await confirmArmedParamWrite(
      selectedDroneId,
      PANEL_ID,
      entries.map(([name]) => name),
    );
    if (!confirmed) return { ok: false };

    setSaving(true); setError(null);
    // Which names the FC actually acknowledged. A lossy link makes a batch
    // PARTIALLY land, and the grid has to show the vehicle's real state: the
    // writes that succeeded are no longer pending, and the ones that failed
    // still are. Reporting the whole batch as failed left all N rows marked
    // modified with their old values, so Save re-wrote what had already landed
    // and Revert silently discarded the record that the vehicle had changed.
    setWriteProgress({ current: 0, total: entries.length });
    const outcome = await writeParamBatch(
      protocol,
      entries.map(([name, value]) => ({
        name,
        value,
        oldValue: paramsByName.get(name)?.value,
        rebootRequired: metadata.get(name)?.rebootRequired,
      })),
      PANEL_ID,
      (current, total) => setWriteProgress({ current, total }),
    );
    const { written, failures } = outcome;
    const summary = describeParamBatch(outcome);
    toast(summary.message, summary.level);
    setSaving(false); setWriteProgress({ current: 0, total: 0 });

    const failure = failures.length > 0
      ? `Failed to write ${failures.length} of ${entries.length} param(s): ${failures.join(", ")}`
      : undefined;
    // The grid shows another drone by now: nothing below is about it, a reboot
    // prompt least of all.
    if (useDroneManager.getState().selectedDroneId !== selectedDroneId) return { ok: failure === undefined, message: failure };

    // Commit what landed, whether or not the rest did.
    if (written.size > 0) {
      applyWritten(protocol, written);
      setModified((prev) => new Map([...prev].filter(([name, value]) => !written.has(name) || value !== modified.get(name))));
    }
    if (failure) setError(failure);

    // Only the parameters that landed can require a reboot.
    if (outcome.rebootRequired) setShowRebootPrompt(true);
    return { ok: failure === undefined, message: failure };
  }, [modified, paramsByName, metadata, toast, applyWritten, setError, t]);

  const writeChanges = useMemo(() => Array.from(modified.entries()).map(([name, newValue]) => ({
    name, oldValue: paramsByName.get(name)?.value, newValue,
  })), [modified, paramsByName]);

  /** The reboot the "parameters need a restart" prompt offers. The FC can
   * refuse the command (wrong mode, armed, unsupported); closing the dialog on
   * a refusal reads as a reboot that happened, so report the refusal. */
  const reboot = useCallback(async () => {
    // The prompt can sit open while the vehicle arms; never reboot then.
    if (vehicleMayBeArmed()) return;
    const protocol = useDroneManager.getState().getSelectedProtocol();
    if (!protocol) { setShowRebootPrompt(false); return; }
    try {
      const result = await rebootVehicle(protocol);
      if (!result.success) {
        toast(result.message || tToast("rebootRefused"), "error");
      }
    } catch {
      toast(tToast("rebootFailed"), "error");
    } finally {
      setShowRebootPrompt(false);
    }
  }, [toast, tToast]);

  const resetToDefaults = useCallback(async () => {
    const { getSelectedProtocol, selectedDroneId } = useDroneManager.getState();
    const protocol = getSelectedProtocol();
    if (!protocol) { setError(t("noDroneConnected")); return; }
    // The confirmation can sit open while the vehicle arms; never reset then.
    if (vehicleMayBeArmed()) { toast(tToast("resetNotSentArmed"), "error"); return; }
    setSaving(true); setError(null);
    try {
      const result = await protocol.resetParametersToDefault();
      if (result.success) {
        // Give the FC a moment to apply the reset before re-reading it.
        const settled = Promise.withResolvers<void>();
        setTimeout(settled.resolve, 1000);
        await settled.promise;
        // Another drone is on screen: neither its list nor its reboot is meant.
        if (useDroneManager.getState().selectedDroneId !== selectedDroneId) return;
        await downloadParams();
        setShowRebootPrompt(true);
      } else {
        setError(`Reset failed: ${result.message}`);
      }
    } catch (err) { setError(err instanceof Error ? err.message : "Reset command failed"); }
    finally { setSaving(false); }
  }, [downloadParams, setError, t, toast, tToast]);

  const exportMissionPlanner = useCallback(() => {
    exportParamFile(parameters, modified, { format: "mp" });
  }, [parameters, modified]);

  const exportQgc = useCallback(() => {
    const vi = useDroneManager.getState().getSelectedDrone()?.vehicleInfo;
    exportParamFile(parameters, modified, {
      format: "qgc",
      systemId: vi?.systemId ?? 1,
      componentId: vi?.componentId ?? 1,
    });
  }, [parameters, modified]);

  return {
    ...list,
    modified, fcParamMap, saving, writeProgress, writeChanges,
    showRebootPrompt, setShowRebootPrompt,
    stage, revert: resetModified, writeStaged, resetToDefaults, reboot,
    exportMissionPlanner, exportQgc,
  };
}
