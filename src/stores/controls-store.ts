/**
 * @module controls-store
 * @description Settings › Controls on this surface: the controller binding
 * list (the spec defaults until the operator edits it), and whether this
 * device has seen the controller tour (one flag per device, any pad; Settings
 * › Controls can replay it). Stick mode, deadzone and stick calibration
 * live in the input store, which the stick stream reads.
 *
 * The export file is the spec's `export_format` (`kind: "ados-controls"`):
 * the complete effective binding list, never a diff. An import missing a
 * locked safety binding, or naming an unknown control or action, is refused.
 *
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { guardedLocalStorage } from "@/lib/storage/persistence-gate";

import {
  DS4_ACTIONS,
  DS4_CONTROLS,
  SPEC_BINDINGS,
  actionLabel,
  bindingConflicts,
  holdLimitsMs,
  stopHoldRow,
  missingLocked,
  type Ds4Binding,
} from "@/lib/input/ds4-bindings";
import { useInputStore } from "@/stores/input-store";

export interface ControlsExport {
  v: 1;
  kind: "ados-controls";
  pad: "ds4" | "generic";
  stick_mode: "mode1" | "mode2";
  deadzone: number;
  /** Missing in files from versions that did not carry it. */
  expo?: number;
  profile: "ados_default" | "user";
  bindings: Ds4Binding[];
}

interface ControlsState {
  /** The operator's binding list, or null for the spec defaults. */
  bindings: Ds4Binding[] | null;
  /** The controller tour was finished, skipped or closed on this device. */
  tourSeen: boolean;
  /** The tour card is on screen now (not persisted; tips wait for it). */
  tourVisible: boolean;
  setBindings: (bindings: Ds4Binding[]) => void;
  reset: () => void;
  markTourSeen: () => void;
  /** Show the tour again (Settings › Controls › Replay controller tour). */
  replayTour: () => void;
  setTourVisible: (visible: boolean) => void;
}

/** Earlier versions kept one flag per pad id; any pad that saw it counts. */
export function migrateTourSeen(persisted: unknown): boolean {
  if (typeof persisted === "boolean") return persisted;
  if (persisted && typeof persisted === "object") return Object.values(persisted).some((v) => v === true);
  return false;
}

export const useControlsStore = create<ControlsState>()(
  persist(
    (set) => ({
      bindings: null,
      tourSeen: false,
      tourVisible: false,
      setBindings: (bindings) => set({ bindings }),
      reset: () => set({ bindings: null }),
      markTourSeen: () => set({ tourSeen: true }),
      replayTour: () => set({ tourSeen: false }),
      setTourVisible: (tourVisible) => set({ tourVisible }),
    }),
    {
      name: "altcmd:cockpit-controls",
      version: 1,
      storage: createJSONStorage(() => guardedLocalStorage),
      partialize: (s) => ({ bindings: s.bindings, tourSeen: s.tourSeen }),
      migrate: (persisted, version) => {
        const p = (persisted ?? {}) as { bindings?: Ds4Binding[] | null; tourSeen?: unknown };
        return { bindings: p.bindings ?? null, tourSeen: version < 1 ? migrateTourSeen(p.tourSeen) : p.tourSeen === true } as ControlsState;
      },
    },
  ),
);

/** The bindings in force: the operator's, else the spec's. */
export function effectiveBindings(state: Pick<ControlsState, "bindings"> = useControlsStore.getState()): readonly Ds4Binding[] {
  return state.bindings ?? SPEC_BINDINGS;
}

/** Why a binding list cannot be saved or a file cannot be used: a message
 * under `configUi.controlsSettings.error`, and what it names. */
export interface ControlsProblem {
  key: "boundTwice" | "missingSafety" | "notAFile" | "unknownBinding" | "holdTooShort";
  detail?: string;
}

/** Why a binding list cannot be saved, or null when it can. */
export function bindingsSaveError(bindings: readonly Ds4Binding[]): ControlsProblem | null {
  if (bindingConflicts(bindings).size > 0) return { key: "boundTwice" };
  const missing = missingLocked(bindings);
  if (missing.length > 0) return { key: "missingSafety", detail: missing.join(", ") };
  const quick = bindings.find((b) => {
    const { min, safety } = holdLimitsMs(b.action);
    return safety && b.gesture === "hold" && (b.hold_ms ?? 0) < min;
  });
  return quick ? { key: "holdTooShort", detail: actionLabel(quick.action) } : null;
}

export function exportControls(): ControlsExport {
  const input = useInputStore.getState();
  const bindings = useControlsStore.getState().bindings;
  return {
    v: 1,
    kind: "ados-controls",
    pad: "ds4",
    stick_mode: input.txMode === 1 ? "mode1" : "mode2",
    deadzone: input.deadzone,
    expo: input.expo,
    profile: bindings ? "user" : "ados_default",
    bindings: [...(bindings ?? SPEC_BINDINGS)],
  };
}

const KNOWN_ACTIONS = new Set(DS4_ACTIONS.map((a) => a.id));
const KNOWN_CONTROLS = new Set(DS4_CONTROLS);
const isControl = (v: unknown): v is string => typeof v === "string" && KNOWN_CONTROLS.has(v);

function isBinding(v: unknown): v is Ds4Binding {
  if (!v || typeof v !== "object") return false;
  const b = v as Record<string, unknown>;
  return (
    isControl(b.control) &&
    Array.isArray(b.with) &&
    b.with.every(isControl) &&
    (b.gesture === "press" || b.gesture === "tap" || b.gesture === "hold" || b.gesture === "double_tap" || b.gesture === "analog") &&
    (b.hold_ms === null || typeof b.hold_ms === "number") &&
    (b.when === null || typeof b.when === "string") &&
    typeof b.action === "string" &&
    (KNOWN_ACTIONS.has(b.action) || /^skill:[^:]+:.+$/.test(b.action))
  );
}

/** Apply an export file. Returns why it was refused, or null on success. */
export function importControls(text: string): ControlsProblem | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { key: "notAFile" };
  }
  const f = raw as Partial<ControlsExport>;
  if (!f || f.kind !== "ados-controls" || f.v !== 1 || !Array.isArray(f.bindings)) return { key: "notAFile" };
  const bindings: Ds4Binding[] = [];
  for (const b of f.bindings) {
    if (!isBinding(b)) return { key: "unknownBinding", detail: JSON.stringify(b).slice(0, 80) };
    bindings.push(stopHoldRow({
      control: b.control,
      with: [...b.with],
      gesture: b.gesture,
      hold_ms: b.hold_ms,
      when: b.when,
      action: b.action,
      rumble: typeof b.rumble === "string" ? b.rumble : null,
      locked: b.locked === true,
      ...(typeof b.rate_full_dps === "number" ? { rate_full_dps: b.rate_full_dps } : {}),
    }));
  }
  const problem = bindingsSaveError(bindings);
  if (problem) return problem;
  const input = useInputStore.getState();
  if (f.stick_mode === "mode1" || f.stick_mode === "mode2") input.setTxMode(f.stick_mode === "mode1" ? 1 : 2);
  if (typeof f.deadzone === "number" && f.deadzone >= 0.04 && f.deadzone <= 0.2) input.setDeadzone(f.deadzone);
  if (typeof f.expo === "number" && f.expo >= 0 && f.expo <= 1) input.setExpo(f.expo);
  useControlsStore.getState().setBindings(f.profile === "ados_default" ? SPEC_BINDINGS.slice() : bindings);
  return null;
}
