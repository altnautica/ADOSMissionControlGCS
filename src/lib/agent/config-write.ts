/**
 * @module agent/config-write
 * @description The agent config-write contract, transport-independent.
 *
 * `PUT /api/config` has these outcomes: the value landed (200, `persisted:
 * true`); the value was rejected (200 with `{error}` in the body); the value
 * failed the field's schema (422 `{detail: {error: {code: "E_VALIDATION", key,
 * messages}}}`); the value broke a cross-field rule (422 `{error: "E_INVALID",
 * field, message}`); the mode is one the node keeps locked (422 `{error:
 * "swarm_motion_locked", field, message}`); or the config file could not be written (500 with
 * `persisted: false` and the agent's `persist_error`). Only the first took
 * effect, and it may have done so in part: `applied: false` says the value is
 * stored but a service could not be brought in line (`configNotApplied`).
 *
 * Every caller on every lane (the direct LAN client, the server-side config
 * proxy, the ground station's relay-proxy) therefore derives success from
 * `configWriteFailure` and nothing else, and every transport hands a refusal
 * body back as a result (`configWriteRefusalBody`) rather than a bare HTTP
 * error, so the operator sees the node's own reason. Kept free of store and
 * React imports so every transport can use it.
 * @license GPL-3.0-only
 */

import { agentRefusal, refusalSentence } from "@/lib/agent/agent-client/transport";
import { refusalText } from "@/lib/hud/refusal";

/** The refusal code of a swarm mode the node keeps locked. */
export const SWARM_MOTION_LOCKED = "swarm_motion_locked";

/** One key of a config write. The agent reads text as the field's own type. */
export interface ConfigChange {
  key: string;
  value: string;
}

/** Response shape of the agent's config write: the landed value, or a refusal
 * body `agentRefusal` reads. */
export interface ConfigWriteResult {
  status?: string;
  key?: string;
  value?: unknown;
  error?: unknown;
  detail?: unknown;
  /** False when the config file could not be written (a non-root agent, a
   * full or read-only `/etc`, a lock/rename failure); the write then had no
   * effect. */
  persisted?: boolean;
  /** The agent's reason for the failed disk write. */
  persist_error?: string;
  /** False when the value is stored but not every service took it. */
  applied?: boolean;
  /** What failed while applying it. */
  side_effect_failures?: string[];
  /** `"pending"` when the radio must restart onto the written fleet address:
   * the node does that itself once the vehicle is disarmed. */
  radio_restart?: string;
}

/** What the operator is told when the node could not store a value. Names
 * the consequence (nothing changed) and the action (fix the node's own config
 * path). */
export const PERSIST_FAILED_MESSAGE =
  "The node could not write this value to its config file, so nothing was changed. Check the agent's own config path (/etc/ados/config.yaml) — a non-root agent or a full/read-only filesystem cannot persist — then apply it again.";

/**
 * The write route's refusal carried by a non-2xx response (the 500 persist
 * failure, or a body naming what is wrong with the value), or null when the
 * body is anything else. Transports return it as the write's result so
 * `configWriteFailure` names the node's reason.
 */
export function configWriteRefusalBody(body: unknown): ConfigWriteResult | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  // A JSON object body; every field is read optionally and type-checked.
  const row = body as ConfigWriteResult;
  if (row.persisted === false || row.error === SWARM_MOTION_LOCKED) return row;
  const code = agentRefusal(row)?.code;
  return code === "E_INVALID" || code === "E_VALIDATION" || code === "E_REDACTED_SENTINEL" ? row : null;
}

/**
 * The reason a config write did not land, or null when it did.
 *
 * ONE truth check for every caller: a caller that hand-rolls half of the pair
 * reports "Saved" for a change the node never stored.
 */
export function configWriteFailure(
  res: ConfigWriteResult | null | undefined,
): string | null {
  if (!res) return null;
  if (res.persisted === false) {
    const reason =
      typeof res.persist_error === "string" && res.persist_error.length > 0
        ? res.persist_error
        : null;
    return reason
      ? `${PERSIST_FAILED_MESSAGE} (node reported: ${reason})`
      : PERSIST_FAILED_MESSAGE;
  }
  if (res.error === SWARM_MOTION_LOCKED) return refusalText(SWARM_MOTION_LOCKED);
  const refusal = agentRefusal(res);
  return refusal && (refusalSentence(refusal) ?? "The node refused this value.");
}

/** What the node could not apply of a value it stored, or null when all of it
 * took. */
export function configNotApplied(res: ConfigWriteResult): string | null {
  if (res.applied !== false) return null;
  return (res.side_effect_failures ?? []).join("; ") || "applied: false";
}
