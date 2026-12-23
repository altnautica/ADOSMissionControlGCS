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
import { useCallback, useEffect, useMemo, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { useDroneManager } from "@/stores/drone-manager";
import { judgeValues, limitsOf } from "@/lib/fc/param-judgement";
import { confirmArmedParamWrite, describeParamBatch, writeParamBatch } from "@/lib/fc/param-write";
import { rebootVehicle } from "@/lib/fc/vehicle-restart";
import { sameParamValue } from "@/lib/protocol/param-value-codec";
import type { PanelSaveResult } from "@/stores/dirty-panels-store";
import type { ParameterValue } from "@/lib/protocol/types";
import { exportParamFile } from "./param-file-io";
import { useFcPanelActionsStore } from "@/stores/fc-panel-actions-store";
import { useSaveQuestionStore } from "@/stores/param-save-question-store";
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
  /** Take one edit back. */
  unstage: (name: string) => void;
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
  const tCommit = useTranslations("panelCommit");
  const { toast } = useToast();
  const [staged, setStaged] = useState<Map<string, number>>(new Map());
  const resetModified = useCallback(() => setStaged(new Map()), []);
  const list = useParameterList(resetModified);
  const { parameters, partial, loading, metadata, setError, downloadParams, applyWritten } = list;
  const [saving, setSaving] = useState(false);
  const [writeProgress, setWriteProgress] = useState({ current: 0, total: 0 });
  const [showRebootPrompt, setShowRebootPrompt] = useState(false);

  // Pre-built Map for O(1) lookups instead of O(n) .find() calls
  const paramsByName = useMemo(() => {
    const map = new Map<string, ParameterValue>();
    for (const p of parameters) map.set(p.name, p);
    return map;
  }, [parameters]);

  // What is edited is what the vehicle does not hold: a value staged while the
  // list was read again is dropped when the vehicle turns out to have it.
  const modified = useMemo(
    () => new Map([...staged].filter(([name, value]) => {
      const held = paramsByName.get(name);
      return !held || !sameParamValue(held.value, value);
    })),
    [staged, paramsByName],
  );

  // The compare view diffs a file against what the vehicle holds, so staged
  // (unwritten) grid edits stay out of its "FC Value" column.
  const fcParamMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of parameters) if (p.text === undefined) map.set(p.name, p.value);
    return map;
  }, [parameters]);

  const stage = useCallback((name: string, value: number) => {
    setStaged((prev) => new Map(prev).set(name, value));
  }, []);

  /** Take one edit back. */
  const unstage = useCallback((name: string) => {
    setStaged((prev) => new Map([...prev].filter(([other]) => other !== name)));
  }, []);

  const writeStaged = useCallback(async (): Promise<PanelSaveResult> => {
    const { selectedDroneId } = useDroneManager.getState();
    const protocol = useDroneManager.getState().getSelectedProtocol();
    if (!protocol || !selectedDroneId) return { ok: false, message: t("noDroneConnected") };
    if (modified.size === 0) return { ok: true };
    // The values being read decide what an edit is.
    if (loading) return { ok: false, message: t("stillReading") };

    const entries = Array.from(modified.entries());
    const { refusals, outOfRange } = judgeValues(
      entries, (name) => limitsOf(protocol, metadata, name), (key, words) => tCommit(`limits.${key}`, words),
    );
    if (refusals.length > 0) {
      const message = tCommit("notSaved", { reason: refusals.join("; ") });
      setError(message);
      return { ok: false, message };
    }
    if (!(await useSaveQuestionStore.getState().askOutOfRange(outOfRange))) return { ok: false };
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
      {
        stop: () => (useDroneManager.getState().getSelectedProtocol() === protocol ? null : "selection"),
        onProgress: (current, total) => setWriteProgress({ current, total }),
      },
    );
    const { written } = outcome;
    const { message, level, failures } = describeParamBatch(outcome, (key, words) => tCommit(`batch.${key}`, words));
    toast(message, level);
    setSaving(false); setWriteProgress({ current: 0, total: 0 });

    const failure = failures.length > 0
      ? t("writeFailed", { failed: failures.length, total: entries.length, failures: failures.join(", ") })
      : undefined;
    // The grid shows another drone by now: nothing below is about it, a reboot
    // prompt least of all.
    if (useDroneManager.getState().selectedDroneId !== selectedDroneId) return { ok: failure === undefined, message: failure };

    // Commit what landed, whether or not the rest did.
    if (written.size > 0) {
      applyWritten(protocol, written);
      setStaged((prev) => new Map([...prev].filter(([name, value]) => !written.has(name) || value !== modified.get(name))));
    }
    if (failure) setError(failure);

    // Only the parameters that landed can require a reboot.
    if (outcome.rebootRequired) setShowRebootPrompt(true);
    return { ok: failure === undefined, message: failure };
  }, [modified, loading, paramsByName, metadata, toast, applyWritten, setError, t, tCommit]);

  // Ctrl+S and Ctrl+R, as on the configuration pages.
  useEffect(() => {
    const { register, unregister } = useFcPanelActionsStore.getState();
    const save = async () => (modified.size === 0 ? { attempted: 0, ok: true } : { attempted: modified.size, ...(await writeStaged()) });
    register(save, downloadParams);
    return () => unregister(save);
  }, [modified, writeStaged, downloadParams]);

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
        // The vehicle does not answer this command; the list just read shows what came of it.
        if (result.acknowledged === false) toast(t("resetUnconfirmed"), "info");
        setShowRebootPrompt(true);
      } else {
        setError(t("resetFailed", { reason: result.message }));
      }
    } catch (err) { setError(t("resetFailed", { reason: err instanceof Error ? err.message : String(err) })); }
    finally { setSaving(false); }
  }, [downloadParams, setError, t, toast, tToast]);

  const exportMissionPlanner = useCallback(() => exportParamFile(parameters, { format: "mp", partial }), [parameters, partial]);

  const exportQgc = useCallback(() => {
    const vi = useDroneManager.getState().getSelectedDrone()?.vehicleInfo;
    exportParamFile(parameters, { format: "qgc", partial, systemId: vi?.systemId, componentId: vi?.componentId });
  }, [parameters, partial]);

  return {
    ...list,
    modified, fcParamMap, saving, writeProgress, writeChanges,
    showRebootPrompt, setShowRebootPrompt,
    stage, unstage, revert: resetModified, writeStaged, resetToDefaults, reboot,
    exportMissionPlanner, exportQgc,
  };
}
