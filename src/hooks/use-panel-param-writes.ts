/**
 * @module hooks/use-panel-param-writes
 * @description The saving half of `usePanelParams`. A save belongs to the drone
 * it began on: the connection is taken once, and a write that finds another
 * drone selected is not sent and changes nothing on the page.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { cachePanelToIDB } from "@/lib/param-cache-idb";
import { isFrameGeometryParam } from "@/lib/fc/frame-geometry-params";
import { confirmArmedParamWrite, droneMayBeArmed, writeParamToFc } from "@/lib/fc/param-write";
import { describeRefusal } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { DroneProtocol } from "@/lib/protocol/types";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { useDroneManager } from "@/stores/drone-manager";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { dirtyNames, type PanelSaveChecks, type PanelValues } from "./use-panel-params-types";
import type { FlashCommitOutcome } from "./use-flash-commit-toast";

interface WriteTarget {
  protocol: DroneProtocol;
  droneId: string;
}

/** The selected drone and its link; null while it has none. */
function selectedTarget(): WriteTarget | null {
  const { getSelectedProtocol, selectedDroneId } = useDroneManager.getState();
  const protocol = getSelectedProtocol();
  return protocol?.isConnected && selectedDroneId ? { protocol, droneId: selectedDroneId } : null;
}

interface PanelWriteOptions {
  panelId: string;
  /** The drone whose values the page shows. */
  droneId: string | null;
  metadata: ReadonlyMap<string, ParamMetadata>;
  checks: PanelSaveChecks | undefined;
  values: RefObject<PanelValues>;
  update: (change: (now: PanelValues) => PanelValues) => void;
  /** Told each name that reached the vehicle, so a read begun earlier does not put its old value back. */
  onWritten: (name: string) => void;
}

export function usePanelParamWrites({ panelId, droneId, metadata, checks, values, update, onWritten }: PanelWriteOptions) {
  const [saving, setSaving] = useState(false);
  const [saveError, setShownError] = useState<string | null>(null);
  const saveErrorRef = useRef<string | null>(null);
  const checksRef = useRef(checks);
  useEffect(() => { checksRef.current = checks; });
  const inFlight = useRef<Promise<boolean> | null>(null);

  const setSaveError = useCallback((message: string | null) => {
    saveErrorRef.current = message;
    setShownError(message);
  }, []);

  const save = useCallback(async (): Promise<boolean> => {
    const refuse = (message: string): false => {
      setSaveError(message);
      return false;
    };
    setSaveError(null);
    const target = selectedTarget();
    if (!target || target.droneId !== droneId) return refuse("Cannot save: not connected");
    const { protocol } = target;

    // What is saved is what is staged now; an edit typed meanwhile stays staged.
    const { params, originals } = values.current;
    const dirty = dirtyNames(values.current);
    if (dirty.size === 0) return true;
    /** Panels use canonical names, metadata the vehicle's own. */
    const metaFor = (name: string) =>
      metadata.get(protocol.getFirmwareHandler?.()?.mapParameterName(name) ?? name) ?? metadata.get(name);

    // Frame and actuator geometry is hard-blocked while the vehicle may be
    // armed: an edit staged before arming is refused, not merely confirmed.
    // Checked again after the questions, since the vehicle can arm meanwhile.
    const geometryRefusal = (): string | null => {
      const blocked = [...dirty].filter(isFrameGeometryParam);
      return blocked.length > 0 && droneMayBeArmed(target.droneId)
        ? `Frame geometry not written while the vehicle may be armed: ${blocked.join(", ")}`
        : null;
    };
    const problem = geometryRefusal() ?? checksRef.current?.problem(params, dirty) ?? null;
    if (problem) return refuse(problem);

    // A value outside its parameter's range blocks the whole save, by the
    // button or by Ctrl+S, so nothing in the batch is written.
    const refusals = [...dirty].flatMap((name) => describeRefusal(name, params.get(name)!, metaFor(name)) ?? []);
    if (refusals.length > 0) return refuse(`Not saved: ${refusals.join("; ")}`);

    if (await checksRef.current?.confirm(params, dirty) === false) return refuse("Not saved");
    // Shared with the raw Parameters grid, so both surfaces ask the same
    // question in the same words, about the drone this panel writes to.
    if (!(await confirmArmedParamWrite(target.droneId, panelId, [...dirty]))) {
      return refuse("Save cancelled: the vehicle is armed");
    }
    const armedNow = geometryRefusal();
    if (armedNow) return refuse(armedNow);

    const isShown = () => useDroneManager.getState().selectedDroneId === target.droneId;
    const beganDisarmed = !droneMayBeArmed(target.droneId);
    /** Why the rest may not be sent. The drone id tells a reconnect from a switch. */
    const stopReason = (): string | null => {
      if (!isShown()) return "another drone was selected";
      if (selectedTarget()?.protocol !== protocol) return "the connection changed";
      return beganDisarmed && droneMayBeArmed(target.droneId) ? "the vehicle may be armed" : null;
    };

    let written = 0;
    let failure: string | null = null;
    for (const name of dirty) {
      const reason = stopReason();
      if (reason) {
        const message = `Stopped: ${reason}. ${written} of ${dirty.size} values were written.`;
        if (isShown()) return refuse(message);
        // The page shows another drone by now; only the caller hears why.
        saveErrorRef.current = message;
        return false;
      }
      const value = params.get(name)!;
      try {
        const result = await writeParamToFc({
          writer: protocol, name, value, oldValue: originals.get(name), panelId,
          rebootRequired: metaFor(name)?.rebootRequired,
        });
        if (!result.success) {
          failure ??= `Not saved: ${name}: ${result.message}`;
          continue;
        }
        written += 1;
        if (!isShown()) continue;
        const stored = result.value ?? value;
        onWritten(name);
        update((now) => ({
          params: now.params.get(name) === value ? new Map(now.params).set(name, stored) : now.params,
          originals: new Map(now.originals).set(name, stored),
        }));
        // The write dropped every cached copy of this parameter; put this
        // page's own back, so returning here shows what was saved.
        const held = new Map(values.current.originals);
        usePanelCacheStore.getState().cachePanel(panelId, held, held);
        cachePanelToIDB(target.droneId, panelId, held).catch(() => {});
      } catch (err) {
        failure ??= `Not saved: ${name}: ${err instanceof Error ? err.message : String(err)}`;
      }
    }
    if (failure === null) return true;
    if (isShown()) return refuse(failure);
    saveErrorRef.current = failure;
    return false;
  }, [droneId, metadata, onWritten, panelId, setSaveError, update, values]);

  /** A second press while a save writes joins it. */
  const saveAllToRam = useCallback((): Promise<boolean> => {
    if (inFlight.current) return inFlight.current;
    setSaving(true);
    const run = save().finally(() => {
      inFlight.current = null;
      setSaving(false);
    });
    inFlight.current = run;
    return run;
  }, [save]);

  const commitToFlash = useCallback(async (): Promise<FlashCommitOutcome> => {
    const target = selectedTarget();
    if (!target) return { sent: false, acknowledged: false };
    try {
      const result = await target.protocol.commitParamsToFlash();
      if (!result.success) return { sent: false, acknowledged: false };
      useParamSafetyStore.getState().commitFlash(target.droneId);
      useDiagnosticsStore.getState().logEvent("flash_commit", "Flash commit");
      // The command is deliberately fire-and-forget, so a `success` here means
      // "reached the wire", not "the vehicle stored it"; the caller is told which.
      return { sent: true, acknowledged: result.acknowledged !== false };
    } catch (err) {
      console.error(`[${panelId}] commitParamsToFlash error:`, err);
      return { sent: false, acknowledged: false };
    }
  }, [panelId]);

  const isSaving = useCallback(() => inFlight.current !== null, []);
  const lastSaveError = useCallback(() => saveErrorRef.current, []);
  return { saving, isSaving, saveError, setSaveError, lastSaveError, saveAllToRam, commitToFlash };
}
