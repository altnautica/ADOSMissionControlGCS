/**
 * @module agent/config-batch
 * @description Saves a set of config changes to one node. The node judges the
 * whole set and stores it in one write, so a pair that is only valid together
 * lands together. A node whose agent takes one key per request is written key by
 * key, and the answer says which of them landed.
 * @license GPL-3.0-only
 */

import {
  setConfigValuesViaAccess,
  setConfigValueViaAccess,
  type ConfigAccess,
} from "@/lib/agent/config-access";
import {
  configNotApplied,
  configWriteFailure,
  type ConfigChange,
  type ConfigWriteResult,
} from "@/lib/agent/config-write";
import {
  AgentArmedRefusal,
  AgentHttpError,
  AgentWriteRefusal,
  type ArmedOverrideOptions,
} from "@/lib/agent/agent-client/transport";

export interface ConfigBatchResult {
  /** The keys the node stored. */
  landed: string[];
  /** Why the rest did not land; null when every key did. */
  failure: unknown;
  /** The radio restarts by itself once the vehicle is disarmed. */
  radioRestartPending: boolean;
  /** What the node could not apply of the values it stored; null when all of
   * them took. */
  notApplied: string | null;
}

/** An answer to a body with `changes` that names no reason: the agent does not
 * read that body. A reason it does give is returned as a result instead. */
function readsOneKeyOnly(err: unknown): boolean {
  return (
    err instanceof AgentHttpError &&
    !(err instanceof AgentArmedRefusal) &&
    (err.status === 400 || err.status === 403 || err.status === 422)
  );
}

/** The parts of a result a stored write decides. */
type Landing = Pick<ConfigBatchResult, "radioRestartPending" | "notApplied">;

function landedOrThrow(res: ConfigWriteResult): Landing {
  const failure = configWriteFailure(res);
  if (failure) throw new AgentWriteRefusal(failure);
  return { radioRestartPending: res.radio_restart === "pending", notApplied: configNotApplied(res) };
}

/**
 * Write `changes`, in one request where the node takes one. Rejects only with
 * `AgentArmedRefusal`, before anything is stored; every other failure is in the
 * result.
 */
export async function writeConfigChanges(
  access: ConfigAccess,
  changes: readonly ConfigChange[],
  opts?: ArmedOverrideOptions,
): Promise<ConfigBatchResult> {
  const keys = changes.map((c) => c.key);
  if (changes.length > 1) {
    try {
      const landing = landedOrThrow(await setConfigValuesViaAccess(access, changes, opts));
      return { landed: keys, failure: null, ...landing };
    } catch (failure) {
      if (failure instanceof AgentArmedRefusal) throw failure;
      if (!readsOneKeyOnly(failure)) return { landed: [], failure, radioRestartPending: false, notApplied: null };
    }
  }

  const landed: string[] = [];
  let failure: unknown = null;
  let radioRestartPending = false;
  const notApplied: string[] = [];
  let left = [...changes];
  // The node refuses a value that breaks a rule against another key, so a pair
  // that is valid together can be refused in one order. Values refused on one
  // pass are tried again while the passes still land something.
  for (let before = -1; left.length > 0 && left.length !== before; ) {
    before = left.length;
    const refused: ConfigChange[] = [];
    for (const change of left) {
      try {
        const landing = landedOrThrow(await setConfigValueViaAccess(access, change.key, change.value, opts));
        radioRestartPending ||= landing.radioRestartPending;
        if (landing.notApplied !== null) notApplied.push(landing.notApplied);
        landed.push(change.key);
      } catch (err) {
        if (err instanceof AgentArmedRefusal && landed.length === 0) throw err;
        failure = err;
        refused.push(change);
      }
    }
    left = refused;
  }
  return {
    landed,
    failure: left.length > 0 ? failure : null,
    radioRestartPending,
    notApplied: notApplied.join("; ") || null,
  };
}
