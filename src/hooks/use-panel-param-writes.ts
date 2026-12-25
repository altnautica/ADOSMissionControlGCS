/**
 * @module hooks/use-panel-param-writes
 * @description The saving half of `usePanelParams`. A save belongs to the drone
 * it began on: the connection is taken once, and a write that finds another
 * drone selected is not sent and changes nothing on the page.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { cachePanelToIDB } from "@/lib/param-cache-idb";
import { isFrameGeometryParam } from "@/lib/fc/frame-geometry-params";
import { judgeValues } from "@/lib/fc/param-judgement";
import { commitWrites, confirmArmedParamWrite, droneMayBeArmed, writeParams } from "@/lib/fc/param-write";
import type { ParamLimits } from "@/lib/protocol/param-fixed-limits";
import { sameParamValue } from "@/lib/protocol/param-value-codec";
import type { DroneProtocol } from "@/lib/protocol/types";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { useDroneManager } from "@/stores/drone-manager";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { useSaveQuestionStore } from "@/stores/param-save-question-store";
import { dirtyNames, type PanelSaveChecks, type PanelValues, type SaveReport } from "./use-panel-params-types";
import type { FlashCommitOutcome } from "./use-flash-commit-toast";

interface WriteTarget {
  protocol: DroneProtocol;
  droneId: string;
  /** The drone's display name. */
  name: string;
}

/** The selected drone and its link; null while it has none. */
function selectedTarget(): WriteTarget | null {
  const { drones, getSelectedProtocol, selectedDroneId } = useDroneManager.getState();
  const protocol = getSelectedProtocol();
  if (!protocol?.isConnected || !selectedDroneId) return null;
  return { protocol, droneId: selectedDroneId, name: drones.get(selectedDroneId)?.name ?? selectedDroneId };
}

interface PanelWriteOptions {
  panelId: string;
  /** The drone whose values the page shows. */
  droneId: string | null;
  /** What the vehicle and its documentation say about a parameter's values. */
  limits: (name: string) => ParamLimits;
  checks: PanelSaveChecks | undefined;
  values: RefObject<PanelValues>;
  update: (change: (now: PanelValues) => PanelValues) => void;
  /** Told what reached the vehicle, so a read begun earlier does not put the old values back. */
  onWritten: (names: Iterable<string>) => void;
  /** Read the page again. */
  reread: () => Promise<void>;
}

const NONE: ReadonlyMap<string, number> = new Map();

export function usePanelParamWrites({ panelId, droneId, limits, checks, values, update, onWritten, reread }: PanelWriteOptions) {
  const t = useTranslations("panelCommit");
  const [saving, setSaving] = useState(false);
  const [saveError, setShownError] = useState<string | null>(null);
  const saveErrorRef = useRef<string | null>(null);
  const reportRef = useRef<SaveReport | null>(null);
  /** What the last save asked for, by name, to tell what the vehicle made of it. */
  const [asked, setAsked] = useState(NONE);
  const latest = useRef({ checks, reread });
  useEffect(() => { latest.current = { checks, reread }; });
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
    reportRef.current = null;
    const target = selectedTarget();
    if (!target || target.droneId !== droneId) return refuse(t("cannotSave"));
    const { protocol } = target;

    // What is saved is what is staged now; an edit typed meanwhile stays staged.
    const { params, originals } = values.current;
    const dirty = dirtyNames(values.current);
    if (dirty.size === 0) return true;

    // Frame and actuator geometry is hard-blocked while the vehicle may be
    // armed: an edit staged before arming is refused, not merely confirmed.
    // Checked again after the questions, since the vehicle can arm meanwhile.
    const geometryRefusal = (): string | null => {
      const blocked = [...dirty].filter(isFrameGeometryParam);
      return blocked.length > 0 && droneMayBeArmed(target.droneId) ? t("geometryArmed", { names: blocked.join(", ") }) : null;
    };
    const { checks: page } = latest.current;
    const problem = geometryRefusal() ?? page?.problem(params, dirty) ?? null;
    if (problem) return refuse(problem);

    // A value the vehicle cannot hold stops the whole save, so nothing in it is
    // written; one outside its documented range is the operator's decision.
    const { refusals, outOfRange } = judgeValues(
      [...dirty].map((name) => [name, params.get(name)!] as const), limits,
      (key, words) => t(`limits.${key}`, words), page?.words && ((name) => page.words!(name, params)),
    );
    if (refusals.length > 0) return refuse(t("notSaved", { reason: refusals.join("; ") }));
    if (!(await useSaveQuestionStore.getState().askOutOfRange(outOfRange))) return refuse(t("notSavedByChoice"));

    if (await page?.confirm(params, dirty) === false) return refuse(t("notSavedByChoice"));
    // Shared with the raw Parameters grid, so both surfaces ask the same
    // question in the same words, about the drone this panel writes to.
    if (!(await confirmArmedParamWrite(target.droneId, panelId, [...dirty]))) return refuse(t("cancelledArmed"));
    const armedNow = geometryRefusal();
    if (armedNow) return refuse(armedNow);

    const isShown = () => useDroneManager.getState().selectedDroneId === target.droneId;
    const onMsp = Boolean(protocol.facets?.msp);
    const { written, failed, stopped } = await writeParams(
      protocol,
      [...dirty].map((name) => ({ name, value: params.get(name)!, oldValue: originals.get(name), rebootRequired: limits(name).meta?.rebootRequired })),
      {
        panelId,
        // The drone id tells a reconnect from a switch.
        stop: () => (!isShown() ? "selection" : selectedTarget()?.protocol !== protocol ? "connection" : null),
      },
    );
    // An MSP board that took a write but keeps another value has answered it:
    // the row says what it holds now.
    if (failed.size > 0) useParamSafetyStore.getState().noteSaveRefused();
    const landed = new Map(written);
    const failures: string[] = [];
    for (const [name, { value, message }] of failed) {
      // Also a value the vehicle uses but may not have stored: it is what the page has to show.
      if (value !== undefined && (onMsp || sameParamValue(value, params.get(name)!))) landed.set(name, value);
      if (value === undefined || !onMsp) failures.push(t("valueFailed", { label: page?.words?.(name, params).label ?? name, reason: message }));
    }

    // Everything written goes to the board's storage in one go. It checks the
    // whole configuration on that write and changes what does not fit together.
    const stores = onMsp && landed.size > 0 && stopped === null;
    const flash = stores ? await commitWrites(protocol) : null;

    const failure = stopped
      ? t("stopped", { reason: t(`stopReasons.${stopped}`), written: landed.size, total: dirty.size })
      : failures.length > 0 ? t("notSaved", { reason: failures.join("; ") })
      : flash === "failed" ? t("memoryOnly") : null;
    if (!isShown()) {
      // The page shows another drone by now; only the caller hears why.
      saveErrorRef.current = failure;
      return failure === null;
    }

    if (landed.size > 0) {
      onWritten(landed.keys());
      update((now) => {
        const next = { params: new Map(now.params), originals: new Map(now.originals) };
        for (const [name, stored] of landed) {
          next.originals.set(name, stored);
          if (now.params.get(name) === params.get(name)) next.params.set(name, stored);
        }
        return next;
      });
      // The write dropped every cached copy of these; put this page's own back,
      // so returning here shows what was saved.
      const held = new Map(values.current.originals);
      usePanelCacheStore.getState().cachePanel(panelId, held, held);
      cachePanelToIDB(target.droneId, panelId, held).catch(() => {});
    }
    // The write emptied the adapter's copies, so this asks the board itself.
    if (stores) await latest.current.reread();
    const sent = new Map([...landed.keys()].map((name) => [name, params.get(name)!]));
    setAsked(sent);
    const changed = [...sent].filter(([name, value]) => !sameParamValue(values.current.originals.get(name) ?? value, value)).length;
    if (changed > 0) reportRef.current = { message: t("boardChanged", { count: changed }), level: "warning" };
    else if (flash === "unacknowledged") reportRef.current = { message: t("flashUnacknowledged"), level: "warning" };
    else if (flash) reportRef.current = { message: t("flashWritten"), level: "success" };
    return failure === null || refuse(failure);
  }, [droneId, limits, onWritten, panelId, setSaveError, t, update, values]);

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
      useDiagnosticsStore.getState().logEvent("flash_commit", "Flash commit", { id: target.droneId, name: target.name });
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
  const lastSaveReport = useCallback(() => reportRef.current, []);
  /** The operator or a read replaced what the last save left. */
  const forgetAsked = useCallback((name?: string) => setAsked((now) => {
    if (name === undefined || now.size === 0) return NONE;
    const next = new Map(now);
    next.delete(name);
    return next;
  }), []);
  return { saving, isSaving, saveError, setSaveError, lastSaveError, lastSaveReport, asked, forgetAsked, saveAllToRam, commitToFlash };
}
