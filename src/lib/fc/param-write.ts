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
 * A batch over MAVLink keeps a few writes on the way at once, since each waits
 * a round trip for its echo. MSP carries whole blocks of settings, so there a
 * batch is handed over together and the adapter writes each block once.
 *
 * @module fc/param-write
 * @license GPL-3.0-only
 */

import { droneSelection } from "@/stores/drone-selection";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useArmedConfirmStore } from "@/stores/armed-confirm-store";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { listedParamType, noteParamsWritten } from "@/stores/param-list-cache";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import type { CommandResult, DroneProtocol } from "@/lib/protocol/types";
import { paramRefusal } from "@/lib/protocol/param-fixed-limits";
import { isFrameGeometryParam } from "./frame-geometry-params";
import { managedDroneId } from "./vehicle-restart";
import { inWriteOrder } from "./write-order";

/** The part of a protocol a parameter write needs. */
export interface ParamWriter {
  readonly storesParamsOnWrite: boolean;
  setParameter(name: string, value: number): Promise<CommandResult>;
  /** On an MSP link, the write of several at once. */
  readonly facets?: { readonly msp?: Pick<NonNullable<DroneProtocol["facets"]["msp"]>, "setParameters"> };
}

export interface ParamBatchEntry {
  name: string;
  value: number;
  /** Value on the vehicle before this write, for the pending-write record; undefined when it was never read. */
  oldValue: number | undefined;
  /** True when this parameter needs an FC restart to take effect. */
  rebootRequired?: boolean;
}

export interface ParamWriteRequest extends ParamBatchEntry {
  writer: ParamWriter;
  /** Panel the pending-write record is attributed to. */
  panelId: string;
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

const refused = (message: string): CommandResult => ({ success: false, resultCode: -1, message });

/** Why this write must not be sent, checked again right before each one; null when it may. */
function refusalOf(writer: ParamWriter, droneId: string | null, name: string, value: number): CommandResult | null {
  // A value the vehicle cannot hold never reaches it, whatever asked for it.
  if (paramRefusal(name, value, { type: listedParamType(writer, name) })) return refused("not a valid value");
  // The shape of the airframe is never changed under a vehicle that may fly.
  if (droneId !== null && isFrameGeometryParam(name) && droneMayBeArmed(droneId)) {
    return refused("frame geometry is not written while the vehicle may be armed");
  }
  return null;
}

/** Everything that follows from writes that landed, once for all of them. */
function recordWritten(
  writer: ParamWriter,
  droneId: string | null,
  panelId: string,
  entries: readonly ParamBatchEntry[],
  written: ReadonlyMap<string, number>,
): void {
  if (written.size === 0) return;
  const landed = entries.filter(({ name }) => written.has(name));
  if (droneId !== null) {
    const safety = useParamSafetyStore.getState();
    // Pending until a flash commit: the value is in RAM on the vehicle and a
    // power cycle loses it, which is exactly what the grid's highlight means.
    if (!writer.storesParamsOnWrite) {
      safety.trackWrites(droneId, landed.map(({ name, oldValue }) => ({ panel: panelId, paramName: name, oldValue, newValue: written.get(name)! })));
    }
    for (const { name, rebootRequired, oldValue } of landed) {
      if (rebootRequired) safety.trackRebootParam(droneId, name, { before: oldValue, now: written.get(name)! });
    }
  }
  // Every cached copy of these parameters now holds the old value.
  usePanelCacheStore.getState().invalidateParams(new Set(written.keys()));
  noteParamsWritten(writer, written);
  const name = droneId === null ? undefined : droneSelection().drones.get(droneId)?.name;
  const drone = droneId !== null && name !== undefined ? { id: droneId, name } : null;
  for (const [param, value] of written) {
    useDiagnosticsStore.getState().logEvent("param_write", `${param} = ${value}`, drone);
  }
}

/**
 * Write one parameter and record what it did, for the drone the writer belongs
 * to. Returns the vehicle's result, on success always with the `value` it holds
 * now; a thrown transport error propagates to the caller.
 */
export async function writeParamToFc({ writer, panelId, ...entry }: ParamWriteRequest): Promise<CommandResult> {
  const { name, value } = entry;
  const droneId = managedDroneId(writer);
  const refusal = refusalOf(writer, droneId, name, value);
  if (refusal) return refusal;
  const result = await writer.setParameter(name, value);
  if (!result.success) return result;
  const stored = result.value ?? value;
  recordWritten(writer, droneId, panelId, [entry], new Map([[name, stored]]));
  return { ...result, value: stored };
}

/** Writes on the way at once over MAVLink: enough to hide a slow link's round trip, few enough not to flood it. */
const WRITE_WINDOW = 4;
/** Names handed to an MSP board together, so a whole restored file still shows progress and can be stopped. */
const MSP_CHUNK = 32;

/** What ended a batch before its last write: the vehicle armed, the operator cancelled, or the caller's own reason. */
export type ParamStop = "armed" | "cancelled" | (string & {});

export interface ParamWriteOptions {
  panelId: string;
  /** Asked before every write; an answer ends the batch, and what is already on the way still lands. */
  stop?: () => string | null;
  /** Lets the operator stop a long batch. */
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

export interface ParamWrites {
  /** What the vehicle acknowledged, with the values it holds now. */
  written: Map<string, number>;
  /** The answer to each write that did not land as asked. */
  failed: Map<string, CommandResult>;
  stopped: ParamStop | null;
  /** Never sent, because the batch ended first. */
  unsent: string[];
}

/**
 * Write several parameters and record what landed. The first goes alone, so a
 * vehicle that refuses or does not answer is asked once before the rest
 * follow. A batch begun on a disarmed vehicle ends when that changes: nobody
 * agreed to the rest of it.
 */
export async function writeParams(
  writer: ParamWriter,
  asked: readonly ParamBatchEntry[],
  { panelId, stop, signal, onProgress }: ParamWriteOptions,
): Promise<ParamWrites> {
  const entries = inWriteOrder(asked);
  const droneId = managedDroneId(writer);
  const beganDisarmed = droneId !== null && !droneMayBeArmed(droneId);
  const written = new Map<string, number>();
  const failed = new Map<string, CommandResult>();
  let next = 0;
  let stopped: ParamStop | null = null;
  const ended = (): boolean => {
    stopped ??= stop?.() ?? (signal?.aborted ? "cancelled" : beganDisarmed && droneMayBeArmed(droneId) ? "armed" : null);
    return stopped !== null || next >= entries.length;
  };
  const settle = ({ name, value }: ParamBatchEntry, result: CommandResult) => {
    if (result.success) written.set(name, result.value ?? value);
    else failed.set(name, result);
    onProgress?.(written.size + failed.size, entries.length);
  };

  const msp = writer.facets?.msp;
  if (msp) {
    while (!ended()) {
      const chunk = entries.slice(next, next += MSP_CHUNK);
      const send: ParamBatchEntry[] = [];
      for (const entry of chunk) {
        const refusal = refusalOf(writer, droneId, entry.name, entry.value);
        if (refusal) settle(entry, refusal);
        else send.push(entry);
      }
      if (send.length === 0) continue;
      const answers = await msp.setParameters(new Map(send.map(({ name, value }) => [name, value])));
      for (const entry of send) settle(entry, answers.get(entry.name) ?? refused("no answer"));
    }
  } else {
    const writeNext = async (): Promise<void> => {
      const entry = entries[next++];
      const refusal = refusalOf(writer, droneId, entry.name, entry.value);
      try {
        settle(entry, refusal ?? await writer.setParameter(entry.name, entry.value));
      } catch (err) {
        settle(entry, refused(err instanceof Error ? err.message : String(err)));
      }
    };
    if (!ended()) await writeNext();
    await Promise.all(Array.from({ length: WRITE_WINDOW }, async () => {
      while (!ended()) await writeNext();
    }));
  }

  recordWritten(writer, droneId, panelId, entries, written);
  return { written, failed, stopped, unsent: entries.slice(next).map(({ name }) => name) };
}

/** A writer that can also persist what it wrote. */
export interface ParamBatchWriter extends ParamWriter {
  commitParamsToFlash(): Promise<CommandResult>;
}

/**
 * What a flash commit achieved: `failed` never reached the vehicle (values are
 * RAM-only), `unacknowledged` went on the wire with no ACK, `acknowledged` was
 * confirmed by the vehicle. `skipped` means nothing landed, so nothing was sent.
 */
export type BatchFlashState = "skipped" | "failed" | "unacknowledged" | "acknowledged";

export interface ParamBatchOutcome extends ParamWrites {
  total: number;
  flash: BatchFlashState;
  /** True when a parameter that landed needs an FC restart. */
  rebootRequired: boolean;
}

/** Store what is in the vehicle's memory. The pending records of a drone clear only when the command went out. */
export async function commitWrites(writer: ParamBatchWriter): Promise<Exclude<BatchFlashState, "skipped">> {
  if (writer.storesParamsOnWrite) return "acknowledged";
  const droneId = managedDroneId(writer);
  const commit = await writer.commitParamsToFlash().catch(() => null);
  if (!commit?.success) return "failed";
  if (droneId !== null) useParamSafetyStore.getState().commitFlash(droneId);
  return commit.acknowledged === false ? "unacknowledged" : "acknowledged";
}

/**
 * {@link writeParams}, then what landed goes to flash where the vehicle does
 * not store writes itself. The caller runs {@link confirmArmedParamWrite}
 * first. Pending-write records clear only when the flash commit actually went
 * out; a failed commit leaves the values RAM-only, which is what "pending" means.
 */
export async function writeParamBatch(
  writer: ParamBatchWriter,
  entries: readonly ParamBatchEntry[],
  panelId: string,
  options: Omit<ParamWriteOptions, "panelId"> = {},
): Promise<ParamBatchOutcome> {
  const writes = await writeParams(writer, entries, { panelId, ...options });
  return {
    ...writes,
    total: entries.length,
    flash: writes.written.size > 0 ? await commitWrites(writer) : "skipped",
    rebootRequired: entries.some(({ name, rebootRequired }) => rebootRequired === true && writes.written.has(name)),
  };
}

export interface ParamBatchReport {
  message: string;
  level: "success" | "info" | "error";
  /** "NAME: reason" for every write that did not land. */
  failures: string[];
}

/** What a batch did, for the operator. `t` reads `panelCommit.batch`. */
export function describeParamBatch(
  { written, failed, unsent, stopped, flash, total }: ParamBatchOutcome,
  t: (key: string, values?: Record<string, string | number>) => string,
): ParamBatchReport {
  const failures = [
    ...[...failed].map(([name, result]) => t("failure", { name, reason: result.message })),
    ...unsent.map((name) => t(stopped === "armed" ? "unsentArmed" : "unsent", { name })),
  ];
  if (written.size === 0) return { message: t("none", { count: failures.length }), level: "error", failures };
  const counts = { written: written.size, total };
  switch (flash) {
    case "acknowledged":
      return { message: t("stored", counts), level: failures.length > 0 ? "info" : "success", failures };
    case "unacknowledged":
      return { message: t("unacknowledged", counts), level: "info", failures };
    default:
      return { message: t("memoryOnly", counts), level: "error", failures };
  }
}
