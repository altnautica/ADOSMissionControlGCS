"use client";

import { useState, useCallback, useRef } from "react";
import { useTranslations } from "next-intl";
import type { DroneProtocol, UnifiedFlightMode } from "@/lib/protocol/types";
import type { FirmwareHandler } from "@/lib/protocol/types/firmware";
import { px4ModeToSlot, px4SlotToMode } from "@/lib/protocol/firmware/px4-flight-mode-slots";
import { bitmaskToSet, setToBitmask } from "@/lib/rc-options";
import {
  PX4_DEFAULT_CALIBRATION, type Px4ChannelCalibration,
} from "@/lib/protocol/firmware/px4-mode-channel";
import { confirmArmedParamWrite, writeParamToFc } from "@/lib/fc/param-write";
import type { ParameterReadOptions } from "@/lib/protocol/types/protocol";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import type { PanelSaveResult } from "@/stores/dirty-panels-store";
import {
  MODE_SLOT_COUNT,
  defaultSlot,
  defaultGlobalConfig,
  rawSlotMode,
  rawSlotValue,
} from "./flight-mode-constants";
import type { ModeSlotConfig, FlightModeGlobalConfig } from "./flight-mode-constants";

type ToastFn = (msg: string, kind?: "success" | "warning" | "error" | "info") => void;

/**
 * Decode a value read from a mode-slot parameter (FLTMODEn / COM_FLTMODEx) into
 * a unified flight mode. PX4 stores a small mode-slot enum in these parameters,
 * so it needs its own decoder rather than the packed-custom_mode decoder used
 * by ArduPilot. A PX4 value with no mode of ours (unassigned, an external mode)
 * is kept as its raw slot value, never shown as some other mode.
 */
function decodeSlotMode(handler: FirmwareHandler | null, value: number): string {
  if (!handler) return "STABILIZE";
  if (handler.firmwareType === "px4") return px4SlotToMode(value) ?? rawSlotMode(value);
  return handler.decodeFlightMode(value);
}

/** The slot parameter value for a chosen mode, or null when PX4 has none for it. */
function encodeSlotMode(handler: FirmwareHandler, mode: string): number | null {
  if (handler.firmwareType === "px4") return rawSlotValue(mode) ?? px4ModeToSlot(mode as UnifiedFlightMode);
  return handler.encodeFlightMode(mode as UnifiedFlightMode).customMode;
}

/** The mode channel's calibration as PX4 applies it; unread values are PX4's defaults. */
async function readPx4Calibration(
  read: (name: string) => Promise<number | undefined>,
  channel: number,
): Promise<Px4ChannelCalibration> {
  if (channel < 1) return PX4_DEFAULT_CALIBRATION;
  const [min, trim, max, deadzone, reverse] = await Promise.all(
    ["MIN", "TRIM", "MAX", "DZ", "REV"].map((field) => read(`RC${channel}_${field}`)),
  );
  const d = PX4_DEFAULT_CALIBRATION;
  return {
    min: min ?? d.min, trim: trim ?? d.trim, max: max ?? d.max,
    deadzone: deadzone ?? d.deadzone, reversed: reverse === -1,
  };
}

/**
 * The mode-switch parameter names for a vehicle. ArduRover names its switch
 * channel MODE_CH and its slots MODE1..MODE6; every other ArduPilot vehicle
 * uses FLTMODE_CH / FLTMODE1..6, which the PX4 handler maps to RC_MAP_FLTMODE /
 * COM_FLTMODE1..6.
 */
function modeParamNames(handler: FirmwareHandler | null): {
  channel: string;
  slotPrefix: string;
} {
  if (handler?.firmwareType !== "px4" && handler?.vehicleClass === "rover") {
    return { channel: "MODE_CH", slotPrefix: "MODE" };
  }
  return { channel: "FLTMODE_CH", slotPrefix: "FLTMODE" };
}

interface UseFlightModeParamsArgs {
  protocol: DroneProtocol | null;
  /** The drone `protocol` belongs to; the armed-write check reads its state. */
  droneId: string | null;
  firmwareHandler: FirmwareHandler | null;
  isCopter: boolean;
  toast: ToastFn;
}

export function useFlightModeParams({
  protocol,
  droneId,
  firmwareHandler,
  isCopter,
  toast,
}: UseFlightModeParamsArgs) {
  // PX4 stores flight-mode assignments in COM_FLTMODE1..6 (a small mode-slot
  // enum) and has no INITIAL_MODE, SIMPLE, or SUPER_SIMPLE parameters. Reading
  // or writing those ArduPilot-only names on PX4 times out, so they are gated
  // off for PX4 throughout this hook.
  const isPx4 = firmwareHandler?.firmwareType === "px4";
  const metadata = useParamMetadataMap();
  const t = useTranslations("fcToasts.flightModes");
  const tCommit = useTranslations("panelCommit");
  const { channel: channelParam, slotPrefix } = modeParamNames(firmwareHandler);

  const [slots, setSlots] = useState<ModeSlotConfig[]>(
    () => Array.from({ length: MODE_SLOT_COUNT }, defaultSlot),
  );
  const baselineRef = useRef<ModeSlotConfig[]>(
    Array.from({ length: MODE_SLOT_COUNT }, defaultSlot),
  );
  const [dirtySlots, setDirtySlots] = useState<Set<number>>(new Set());

  const [globalConfig, setGlobalConfig] = useState<FlightModeGlobalConfig>(defaultGlobalConfig);
  const globalBaselineRef = useRef<FlightModeGlobalConfig>(defaultGlobalConfig());
  const [globalDirty, setGlobalDirty] = useState(false);

  const [px4Calibration, setPx4Calibration] = useState(PX4_DEFAULT_CALIBRATION);

  const [loading, setLoading] = useState(false);
  // The protocol whose read last succeeded. Until a read of this vehicle
  // succeeds, the slots and channel are defaults, not the vehicle's values:
  // the panel shows them as not read and Save stays off.
  const [loadedFor, setLoadedFor] = useState<DroneProtocol | null>(null);
  const [loadError, setLoadError] = useState(false);
  const loaded = protocol !== null && loadedFor === protocol;
  const [saving, setSaving] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const [showCommitButton, setShowCommitButton] = useState(false);

  /** `fresh` re-reads the vehicle itself, for the Read button. */
  const fetchParams = useCallback(async (opts?: ParameterReadOptions) => {
    if (!protocol) return;
    setLoading(true);
    const get = (name: string) => (opts ? protocol.getParameter(name, opts) : protocol.getParameter(name));
    const getOptional = (name: string) => get(name).then((p) => p.value, () => undefined);
    try {
      const chParam = await get(channelParam);

      const g: FlightModeGlobalConfig = {
        modeChannel: String(chParam.value),
        initialMode: null,
      };
      // PX4 has no INITIAL_MODE and neither has ArduSub; without it the control
      // is not shown, and the slots still load.
      if (!isPx4) {
        const initialMode = firmwareHandler?.vehicleClass === "sub" ? undefined : await getOptional("INITIAL_MODE");
        g.initialMode = initialMode === undefined ? null : String(initialMode);
      } else {
        setPx4Calibration(await readPx4Calibration(getOptional, chParam.value));
      }
      const modeParams = await Promise.all(
        Array.from({ length: MODE_SLOT_COUNT }, (_, i) =>
          get(`${slotPrefix}${i + 1}`),
        ),
      );

      let simpleBitmask = 0;
      let superSimpleBitmask = 0;
      // Simple / Super Simple are ArduCopter concepts with no PX4 equivalent.
      if (isCopter && !isPx4) {
        const [simpleParam, superSimpleParam] = await Promise.all([
          get("SIMPLE"),
          get("SUPER_SIMPLE"),
        ]);
        simpleBitmask = simpleParam.value;
        superSimpleBitmask = superSimpleParam.value;
      }

      const simpleSet = bitmaskToSet(simpleBitmask);
      const superSimpleSet = bitmaskToSet(superSimpleBitmask);

      const newSlots: ModeSlotConfig[] = modeParams.map((p, i) => ({
        mode: decodeSlotMode(firmwareHandler, p.value),
        simple: simpleSet.has(i),
        superSimple: superSimpleSet.has(i),
      }));

      setGlobalConfig(g);
      globalBaselineRef.current = { ...g };
      setGlobalDirty(false);
      setSlots(newSlots);
      baselineRef.current = newSlots.map((s) => ({ ...s }));
      setDirtySlots(new Set());
      setShowCommitButton(false);
      setLoadedFor(protocol);
      setLoadError(false);
      toast(t("loaded"), "success");
    } catch {
      setLoadedFor(null);
      setLoadError(true);
      toast(t("loadFailed"), "error");
    } finally {
      setLoading(false);
    }
  }, [protocol, firmwareHandler, isPx4, isCopter, channelParam, slotPrefix, toast, t]);

  const totalDirtyCount = dirtySlots.size + (globalDirty ? 1 : 0);
  const isDirty = totalDirtyCount > 0;

  const saveParams = useCallback(async (): Promise<PanelSaveResult> => {
    if (!protocol || !droneId || !loaded) return { ok: false };
    if (!isDirty) return { ok: true };
    setSaving(true);
    try {
      const writes: { name: string; value: number; oldValue: number | undefined }[] = [];
      if (globalDirty) {
        const g = globalConfig;
        const gb = globalBaselineRef.current;
        if (g.modeChannel !== gb.modeChannel) {
          writes.push({ name: channelParam, value: Number(g.modeChannel), oldValue: Number(gb.modeChannel) });
        }
        if (g.initialMode !== null && g.initialMode !== gb.initialMode) {
          writes.push({ name: "INITIAL_MODE", value: Number(g.initialMode), oldValue: Number(gb.initialMode) });
        }
      }

      const baselineMask = (key: "simple" | "superSimple") =>
        setToBitmask(new Set(baselineRef.current.flatMap((b, i) => (b[key] ? [i] : []))));
      let simpleChanged = false;
      let superSimpleChanged = false;

      for (const idx of dirtySlots) {
        const slot = slots[idx];
        const base = baselineRef.current[idx];

        if (slot.mode !== base.mode && firmwareHandler) {
          const value = encodeSlotMode(firmwareHandler, slot.mode);
          if (value === null) {
            toast(t("noPx4Slot", { mode: slot.mode }), "warning");
          } else {
            writes.push({
              name: `${slotPrefix}${idx + 1}`, value,
              oldValue: encodeSlotMode(firmwareHandler, base.mode) ?? undefined,
            });
          }
        }

        if (slot.simple !== base.simple) simpleChanged = true;
        if (slot.superSimple !== base.superSimple) superSimpleChanged = true;
      }

      if (isCopter && !isPx4 && simpleChanged) {
        const simpleSet = new Set<number>();
        for (let i = 0; i < MODE_SLOT_COUNT; i++) {
          if (slots[i].simple) simpleSet.add(i);
        }
        writes.push({ name: "SIMPLE", value: setToBitmask(simpleSet), oldValue: baselineMask("simple") });
      }

      if (isCopter && !isPx4 && superSimpleChanged) {
        const ssSet = new Set<number>();
        for (let i = 0; i < MODE_SLOT_COUNT; i++) {
          if (slots[i].superSimple) ssSet.add(i);
        }
        writes.push({ name: "SUPER_SIMPLE", value: setToBitmask(ssSet), oldValue: baselineMask("superSimple") });
      }

      // Each write reports the vehicle's own answer; the edit counts as saved
      // only when every one of them landed, otherwise it stays dirty to retry.
      if (writes.length > 0 && !(await confirmArmedParamWrite(droneId, "flight-modes", writes.map((w) => w.name)))) {
        return { ok: false };
      }
      // The shared write path records what is waiting for a flash commit, so
      // the banner counts these like every other page's writes.
      const failures: string[] = [];
      for (const { name, value, oldValue } of writes) {
        const result = await writeParamToFc({
          writer: protocol, name, value, oldValue, panelId: "flight-modes",
          rebootRequired: metadata.get(firmwareHandler?.mapParameterName(name) ?? name)?.rebootRequired,
        }).catch(() => null);
        if (!result?.success) failures.push(`${name}: ${result?.message ?? t("writeFailed")}`);
      }
      if (failures.length > 0) {
        const message = t("partialSave", { failures: failures.join(", ") });
        toast(message, "error");
        return { ok: false, message };
      }

      baselineRef.current = slots.map((s) => ({ ...s }));
      globalBaselineRef.current = { ...globalConfig };
      setDirtySlots(new Set());
      setGlobalDirty(false);
      setShowCommitButton(true);
      toast(tCommit("saved"), "success");
      return { ok: true };
    } catch {
      toast(t("saveFailed"), "error");
      return { ok: false, message: t("saveFailed") };
    } finally {
      setSaving(false);
    }
  }, [protocol, droneId, loaded, firmwareHandler, isPx4, isCopter, channelParam, slotPrefix, slots, globalConfig, isDirty, globalDirty, dirtySlots, metadata, toast, t, tCommit]);

  const commitToFlash = useCallback(async () => {
    if (!protocol) return;
    setFlashing(true);
    try {
      const result = await protocol.commitParamsToFlash();
      if (result.success) {
        useParamSafetyStore.getState().commitFlash(true);
        setShowCommitButton(false);
        toast(t("flashWritten"), "success");
      } else {
        toast(t("flashFailed"), "error");
      }
    } catch {
      toast(t("flashFailed"), "error");
    } finally {
      setFlashing(false);
    }
  }, [protocol, toast, t]);

  const updateSlot = useCallback((idx: number, partial: Partial<ModeSlotConfig>) => {
    setSlots((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...partial };
      return next;
    });
    setDirtySlots((prev) => new Set(prev).add(idx));
  }, []);

  const resetSlot = useCallback((idx: number) => {
    setSlots((prev) => {
      const next = [...prev];
      next[idx] = { ...baselineRef.current[idx] };
      return next;
    });
    setDirtySlots((prev) => {
      const next = new Set(prev);
      next.delete(idx);
      return next;
    });
  }, []);

  const discard = useCallback(() => {
    setSlots(baselineRef.current.map((slot) => ({ ...slot })));
    setGlobalConfig({ ...globalBaselineRef.current });
    setDirtySlots(new Set());
    setGlobalDirty(false);
  }, []);

  const updateGlobal = useCallback((partial: Partial<FlightModeGlobalConfig>) => {
    setGlobalConfig((prev) => ({ ...prev, ...partial }));
    setGlobalDirty(true);
  }, []);

  return {
    slots,
    dirtySlots,
    globalConfig,
    globalDirty,
    loading,
    loaded,
    loadError,
    saving,
    flashing,
    showCommitButton,
    totalDirtyCount,
    isDirty,
    fetchParams,
    saveParams,
    commitToFlash,
    updateSlot,
    resetSlot,
    updateGlobal,
    discard,
    px4Calibration,
    metadata,
  };
}
