/**
 * The one way a flight-controller parameter is written from this GCS.
 *
 * Two panels write parameters: the curated FC panels through `usePanelParams`,
 * and the raw Parameters grid. They used to be two independent implementations
 * with different safety semantics — the grid had no armed confirmation and
 * recorded nothing in the param-safety store, so the same edit to the same byte
 * on the same vehicle produced a confirmation dialog and a pending-write
 * highlight from one surface and neither from the other. Both now call through
 * here, so there is one write contract and one place to change it.
 *
 * What a write owes the operator, and what this enforces:
 *   - an armed vehicle gets an explicit confirmation naming the parameters
 *   - a write the vehicle does not store itself is pending until a flash commit
 *   - a reboot-required parameter is recorded so the banner can say so
 *   - the vehicle's own answer is returned, never swallowed
 *
 * @module fc/param-write
 * @license GPL-3.0-only
 */

import { droneSelection } from "@/stores/drone-selection";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useArmedConfirmStore } from "@/stores/armed-confirm-store";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { noteParamWritten } from "@/stores/param-list-cache";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import type { CommandResult } from "@/lib/protocol/types";
import { isParamValueRefused } from "@/lib/protocol/param-fixed-limits";
import { isFrameGeometryParam } from "./frame-geometry-params";
import { managedDroneId } from "./vehicle-restart";

/** The part of a protocol a parameter write needs. */
export interface ParamWriter {
  readonly storesParamsOnWrite: boolean;
  setParameter(name: string, value: number): Promise<CommandResult>;
}

export interface ParamWriteRequest {
  writer: ParamWriter;
  name: string;
  value: number;
  /** Value on the vehicle before this write, for the pending-write record; undefined when it was never read. */
  oldValue: number | undefined;
  /** Panel the pending-write record is attributed to. */
  panelId: string;
  /** True when this parameter needs an FC restart to take effect. */
  rebootRequired?: boolean;
}

/**
 * Whether a drone may be armed: its link is up and it did not say it is
 * disarmed. Read from its own registry entry and connection, never from the
 * selected drone's store.
 */
export function droneMayBeArmed(droneId: string): boolean {
  return droneSelection().drones.get(droneId)?.protocol.isConnected === true
    && useNodeRegistryStore.getState().getEntry(droneId)?.fc.armState !== "disarmed";
}

/**
 * Ask the operator to confirm a write while the target vehicle may be armed.
 *
 * The arm state and link are read for `droneId`, the drone the write goes to,
 * from its own registry entry and managed connection, never from the selected
 * drone's single-slot store: a write queued for one drone must not pass or
 * block on another drone's arm state.
 *
 * Returns true when the write may proceed: either the vehicle is positively
 * known to be disarmed, the link is down (nothing is flying on it), or the
 * operator explicitly opted in. An open link whose arm state has not been read
 * yet is treated as possibly armed, so it asks too. A disarmed vehicle is
 * never interrupted.
 */
export async function confirmArmedParamWrite(
  droneId: string,
  panelId: string,
  paramNames: string[],
): Promise<boolean> {
  if (paramNames.length === 0 || !droneMayBeArmed(droneId)) return true;
  const armState = useNodeRegistryStore.getState().getEntry(droneId)?.fc.armState ?? "unknown";
  return useArmedConfirmStore
    .getState()
    .requestConfirm({ panelId, paramNames, armStateUnknown: armState === "unknown" });
}

/**
 * Write one parameter and record what it did, for the drone the writer belongs
 * to. Returns the vehicle's result, on success always with the `value` it holds
 * now; a thrown transport error propagates to the caller, which knows whether
 * it is writing one parameter or the twentieth of a batch.
 */
export async function writeParamToFc(
  req: ParamWriteRequest,
): Promise<CommandResult> {
  const { writer, name, value, oldValue, panelId, rebootRequired } = req;
  // A value outside a parameter's fixed limits never reaches the vehicle.
  if (isParamValueRefused(name, value)) {
    return { success: false, resultCode: -1, message: `${name} = ${value} is not a valid value` };
  }
  const droneId = managedDroneId(writer);
  // The shape of the airframe is never changed under a vehicle that may fly.
  if (droneId !== null && isFrameGeometryParam(name) && droneMayBeArmed(droneId)) {
    return { success: false, resultCode: -1, message: "frame geometry is not written while the vehicle may be armed" };
  }
  const result = await writer.setParameter(name, value);
  if (!result.success) return result;

  const stored = result.value ?? value;
  if (droneId !== null) {
    const safety = useParamSafetyStore.getState();
    // Pending until a flash commit: the value is in RAM on the vehicle and a
    // power cycle loses it, which is exactly what the grid's highlight means.
    if (!writer.storesParamsOnWrite) safety.trackWrite(droneId, name, oldValue, stored, panelId);
    if (rebootRequired) safety.trackRebootParam(droneId, name);
  }
  // Every cached copy of this parameter now holds the old value.
  usePanelCacheStore.getState().invalidateParam(name);
  noteParamWritten(writer, name, stored);
  useDiagnosticsStore.getState().logEvent("param_write", `${name} = ${stored}`);
  return { ...result, value: stored };
}

/** A writer that can also persist what it wrote. */
export interface ParamBatchWriter extends ParamWriter {
  commitParamsToFlash(): Promise<CommandResult>;
}

export interface ParamBatchEntry {
  name: string;
  value: number;
  /** Undefined when the vehicle's value was never read. */
  oldValue: number | undefined;
  rebootRequired?: boolean;
}

/**
 * What a flash commit achieved: `failed` never reached the vehicle (values are
 * RAM-only), `unacknowledged` went on the wire with no ACK, `acknowledged` was
 * confirmed by the vehicle. `skipped` means nothing landed, so nothing was sent.
 */
export type BatchFlashState = "skipped" | "failed" | "unacknowledged" | "acknowledged";

export interface ParamBatchOutcome {
  total: number;
  /** What the vehicle acknowledged, with the values it holds now. */
  written: Map<string, number>;
  /** `NAME: reason` for every write that did not land. */
  failures: string[];
  flash: BatchFlashState;
  /** True when a parameter that landed needs an FC restart. */
  rebootRequired: boolean;
}

/**
 * Write a batch through {@link writeParamToFc}, then commit what landed to
 * flash where the vehicle does not store writes itself. The caller runs
 * {@link confirmArmedParamWrite} first. A batch begun on a disarmed vehicle
 * stops when that changes: nobody agreed to the rest of it. Pending-write
 * records clear only when the flash commit actually went out; a failed commit
 * leaves the values RAM-only on the vehicle, which is what "pending" means.
 */
export async function writeParamBatch(
  writer: ParamBatchWriter,
  entries: ParamBatchEntry[],
  panelId: string,
  onProgress?: (current: number, total: number) => void,
): Promise<ParamBatchOutcome> {
  const droneId = managedDroneId(writer);
  const beganDisarmed = droneId !== null && !droneMayBeArmed(droneId);
  const written = new Map<string, number>();
  const failures: string[] = [];
  let rebootRequired = false;
  for (let i = 0; i < entries.length; i++) {
    if (beganDisarmed && droneMayBeArmed(droneId)) {
      failures.push(...entries.slice(i).map(({ name }) => `${name}: not sent, the vehicle may be armed`));
      break;
    }
    const entry = entries[i];
    onProgress?.(i + 1, entries.length);
    try {
      const result = await writeParamToFc({ writer, panelId, ...entry });
      if (result.success) {
        written.set(entry.name, result.value ?? entry.value);
        if (entry.rebootRequired) rebootRequired = true;
      } else {
        failures.push(`${entry.name}: ${result.message}`);
      }
    } catch {
      failures.push(`${entry.name}: write failed`);
    }
  }

  let flash: BatchFlashState = "skipped";
  if (written.size > 0 && writer.storesParamsOnWrite) {
    flash = "acknowledged";
  } else if (written.size > 0) {
    let commit: CommandResult | null = null;
    try { commit = await writer.commitParamsToFlash(); } catch { commit = null; }
    if (!commit || !commit.success) flash = "failed";
    else flash = commit.acknowledged === false ? "unacknowledged" : "acknowledged";
    if (flash !== "failed" && droneId !== null) useParamSafetyStore.getState().commitFlash(droneId);
  }
  return { total: entries.length, written, failures, flash, rebootRequired };
}

/** The operator-facing summary of a batch write, one toast per batch. */
export function describeParamBatch(
  outcome: ParamBatchOutcome,
): { message: string; level: "success" | "info" | "error" } {
  if (outcome.written.size === 0) {
    return { message: `Failed to write ${outcome.failures.length} parameter(s)`, level: "error" };
  }
  const wrote = `Wrote ${outcome.written.size}/${outcome.total} parameter(s) to FC`;
  switch (outcome.flash) {
    case "acknowledged":
      return { message: `${wrote} and saved to flash`, level: outcome.failures.length > 0 ? "info" : "success" };
    case "unacknowledged":
      return { message: `${wrote}; flash commit sent (unacknowledged)`, level: "info" };
    default:
      return { message: `${wrote} — flash commit FAILED, changes are RAM-only`, level: "error" };
  }
}
