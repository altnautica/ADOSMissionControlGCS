/**
 * @module components/fc/security/signing/enroll-key
 * @description Generate a signing key, send it to the flight controller
 * through the agent, and store it in this browser.
 *
 * The one rule this enforces: once a key may be on the FC, this browser keeps
 * it. ArduPilot never acknowledges SETUP_SIGNING, so a request that failed
 * after the agent may have sent a frame (a partial send, a timeout, a dropped
 * connection) leaves the FC holding either the new key or the old one. The new
 * key is stored as "unconfirmed" with the old key retained beside it, and the
 * operator settles which one the FC holds. Only an answer from the agent that
 * proves nothing was sent (a 4xx, the link-unavailable 503, a pre-send 500)
 * discards the new key. A send the agent completed but could not verify (it
 * saw no frame signed with the new key) is also kept as "unconfirmed".
 *
 * @license GPL-3.0-only
 */

import { generateRandomKey, keyBytesToHex, zeroize } from "@/lib/protocol/mavlink-signer";
import { importAndStore } from "@/lib/protocol/signing-keystore";
import { SigningPartialEnrollError, type AgentClient } from "@/lib/agent/client";
import type { Words } from "@/lib/i18n/words";
import type { EnrollAnswer } from "@/lib/agent/agent-api.generated";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";

export type EnrollOutcome =
  | {
      kind: "enrolled";
      keyId: string;
      enrolledAt: string;
      /** The raw key as hex, for the caller's one-shot export or cloud upload. */
      keyHex: string;
      /** The agent has the key and signs its own traffic with it. */
      nodeHoldsKey: boolean;
    }
  | {
      kind: "unconfirmed";
      keyId: string;
      enrolledAt: string;
      keyHex: string;
      /** The agent has the key and signs with it once the FC does; false when
       * it never answered. */
      nodeHoldsKey: boolean;
      /** The key kept beside the new one, if this browser had one. */
      previousKeyId: string | null;
      /** Why the FC's state is unknown, or null when the agent sent the key
       * and answered but did not see the FC sign with it. */
      reason: string | null;
    }
  | {
      kind: "failed";
      error: string;
    };

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export async function enrollNewKey(opts: {
  client: Pick<AgentClient, "enrollSigningKey">;
  droneId: string;
  linkId: number;
  /** Whether the node is to sign its own traffic with the key. Omitted, a node
   * that holds a key now gets the new one, and any other gets none. */
  agentHoldsKey?: boolean;
  /** `fcSigning.enrollProblem`. */
  words: Words;
}): Promise<EnrollOutcome> {
  const { client, droneId, linkId, agentHoldsKey, words } = opts;
  const rawBytes = generateRandomKey();
  const keyHex = keyBytesToHex(rawBytes);

  async function storeUnconfirmed(reason: string | null, nodeHoldsKey: boolean): Promise<EnrollOutcome> {
    try {
      const record = await importAndStore({
        droneId, userId: null, keyBytes: rawBytes, linkId,
        enrollmentState: "unconfirmed", keepPrevious: true,
      });
      return {
        kind: "unconfirmed",
        keyId: record.keyId,
        enrolledAt: record.enrolledAt,
        keyHex,
        previousKeyId: record.previous?.keyId ?? null,
        nodeHoldsKey,
        reason,
      };
    } catch (storeErr) {
      zeroize(rawBytes);
      return { kind: "failed", error: words("notStored", { lead: reason ?? words("notSeen"), reason: message(storeErr) }) };
    }
  }

  let result: EnrollAnswer;
  try {
    result = await client.enrollSigningKey(keyHex, linkId, agentHoldsKey);
  } catch (e) {
    if (e instanceof AgentHttpError) {
      // The agent answered and sent nothing: the FC still has its old key.
      zeroize(rawBytes);
      return { kind: "failed", error: message(e) };
    }
    // A partial send, or a request that may have landed before it failed.
    const reason = e instanceof SigningPartialEnrollError
      ? words("repeatFailed")
      : words("incomplete", { reason: message(e) });
    return storeUnconfirmed(reason, false);
  }

  if (!result.verified) {
    // Sent, but the FC was never seen signing with the new key.
    return storeUnconfirmed(null, result.agent_holds_key === true);
  }

  try {
    await importAndStore({ droneId, userId: null, keyBytes: rawBytes, linkId });
  } catch (storeErr) {
    zeroize(rawBytes);
    return {
      kind: "failed",
      error: words("sentNotStored", { reason: message(storeErr) }),
    };
  }
  return {
    kind: "enrolled",
    keyId: result.key_id,
    enrolledAt: result.enrolled_at,
    keyHex,
    nodeHoldsKey: result.agent_holds_key === true,
  };
}
