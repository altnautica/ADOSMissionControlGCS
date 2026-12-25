"use client";

/**
 * @module fc/security/signing/use-signing-actions
 * @description Enrolling, rotating and giving up a signing key, plus the two
 * settle steps for an unconfirmed state. ArduPilot never acknowledges
 * SETUP_SIGNING, so a key that may be on the FC is never discarded: an
 * interrupted enrollment keeps both keys until the operator says which one the
 * FC holds, and a disable the agent could not verify keeps the key until the
 * operator confirms unsigned commands are accepted. The page asks before it
 * rotates or disables. Also reads the capability and key presence on mount.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";

import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useDroneManager } from "@/stores/drone-manager";
import { useSigningStore } from "@/stores/signing-store";
import {
  clear as clearKeystoreRecord,
  getRecord,
  settleUnconfirmedKey,
  updateEnrollmentState,
} from "@/lib/protocol/signing-keystore";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import { allocateLocalLinkId } from "@/lib/protocol/link-id-allocator";
import { enrollNewKey } from "./enroll-key";

export interface SigningActions {
  // Local UI state
  busy: boolean;
  error: string | null;
  enrollStartedAt: number | null;
  enrollFailed: boolean;
  /** Enroll with the key also stored on the node, so the agent signs its own traffic. */
  agentHoldsKey: boolean;
  setAgentHoldsKey: (holds: boolean) => void;
  /** What the last enrollment's answer said about the node keeping the key;
   * null before an enrollment in this session. */
  nodeHoldsKey: boolean | null;
  /** Send a first key to the flight controller, and to the node when chosen. */
  handleEnable: () => Promise<void>;
  /** Replace the key. A node that signs its own traffic gets the new one too. */
  handleRotate: () => Promise<void>;
  /** Stop waiting for an enrollment that did not finish. */
  cancelEnroll: () => void;
  handleDisable: () => Promise<void>;
  /** Settle an unconfirmed enrollment: the FC took the new key, or kept the old one. */
  handleSettleNewKey: (fcHolds: "new" | "previous") => Promise<void>;
  /** Settle an unconfirmed disable: signing is off on the FC, or it is still on. */
  handleSettleDisable: (signingOff: boolean) => Promise<void>;
}

export function useSigningActions(droneId: string): SigningActions {
  const client = useAgentConnectionStore((s) => s.client);
  const t = useTranslations("fcSigning");
  const tProblem = useTranslations("fcSigning.enrollProblem");

  const setCapability = useSigningStore((s) => s.setCapability);
  const setBrowserKey = useSigningStore((s) => s.setBrowserKey);
  const setEnrollmentState = useSigningStore((s) => s.setEnrollmentState);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enrollStartedAt, setEnrollStartedAt] = useState<number | null>(null);
  const [enrollFailed, setEnrollFailed] = useState(false);
  const [agentHoldsKey, setAgentHoldsKey] = useState(false);
  const [nodeHoldsKey, setNodeHoldsKey] = useState<boolean | null>(null);

  // On drone change, refresh capability + local key presence.
  useEffect(() => {
    if (!droneId || !client) return;
    let cancelled = false;
    (async () => {
      try {
        const cap = await client.getSigningCapability();
        if (!cancelled) setCapability(droneId, cap);
      } catch {
        // keep whatever we had
      }
      const rec = await getRecord(droneId);
      if (cancelled) return;
      setBrowserKey(
        droneId,
        rec
          ? {
              keyId: rec.keyId,
              enrolledAt: rec.enrolledAt,
              enrollmentState: rec.enrollmentState,
              previousKeyId: rec.previous?.keyId ?? null,
            }
          : null,
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [client, droneId, setCapability, setBrowserKey]);

  // `nodeHolds` undefined leaves the node as it is.
  const enroll = useCallback(async (nodeHolds?: boolean) => {
    if (!client || !droneId) return;
    setBusy(true);
    setError(null);
    setEnrollFailed(false);

    // Enrollment needs an online FC: SETUP_SIGNING is the only way the key
    // reaches it, and nothing is kept for a later attempt.
    let capability;
    try {
      capability = await client.getSigningCapability();
    } catch {
      capability = null;
    }
    if (capability && capability.reason === "fc_not_connected") {
      setError(t("vehicleOffline"));
      setBusy(false);
      return;
    }

    setEnrollStartedAt(Date.now());
    const linkId = allocateLocalLinkId();
    try {
      // The outcome is honoured whenever it arrives: a late answer still
      // decides what this browser keeps.
      const outcome = await enrollNewKey({ client, droneId, linkId, agentHoldsKey: nodeHolds, words: tProblem });
      if (outcome.kind !== "failed") setNodeHoldsKey(outcome.nodeHoldsKey);
      const nodeRefusedKey = nodeHolds === true && outcome.kind !== "failed" && !outcome.nodeHoldsKey;
      const nodeKeyWarning = t("nodeRefusedKey");

      if (outcome.kind === "failed") {
        setError(outcome.error);
        setEnrollFailed(true);
        return;
      }

      if (outcome.kind === "unconfirmed") {
        setBrowserKey(droneId, {
          keyId: outcome.keyId,
          enrolledAt: outcome.enrolledAt,
          enrollmentState: "unconfirmed",
          previousKeyId: outcome.previousKeyId,
        });
        setError(outcome.reason ?? (nodeRefusedKey ? `${t("enrollSentNotConfirmed")} ${nodeKeyWarning}` : t("enrollSentNotConfirmed")));
        return;
      }

      setBrowserKey(droneId, {
        keyId: outcome.keyId,
        enrolledAt: outcome.enrolledAt,
        enrollmentState: "enrolled",
      });
      setEnrollStartedAt(null);
      if (nodeRefusedKey) setError(nodeKeyWarning);
    } finally {
      setBusy(false);
    }
  }, [client, droneId, setBrowserKey, t, tProblem]);

  const handleEnable = useCallback(() => enroll(agentHoldsKey), [enroll, agentHoldsKey]);
  const handleRotate = useCallback(() => enroll(), [enroll]);

  const handleDisable = useCallback(async () => {
    if (!client || !droneId) return;
    setBusy(true);
    setError(null);
    try {
      const result = await client.disableSigningOnFc();
      if (result.verified) {
        // The FC was seen sending unsigned frames after the empty key: signing
        // is off, so this browser's key has nothing left to sign for.
        await clearKeystoreRecord(droneId);
        setBrowserKey(droneId, null);
        setBusy(false);
        return;
      }
      setError(t("disableSentNotConfirmed"));
    } catch (e) {
      if (e instanceof AgentHttpError) {
        // The agent answered and sent nothing: signing is unchanged.
        setError(e.message);
        setBusy(false);
        return;
      }
      // The request may have reached the FC before it failed.
      setError(t("disableIncomplete", { reason: e instanceof Error ? e.message : String(e) }));
    }
    await updateEnrollmentState(droneId, "disable_unconfirmed");
    setEnrollmentState(droneId, "disable_unconfirmed");
    setBusy(false);
  }, [client, droneId, setEnrollmentState, setBrowserKey, t]);

  const handleSettleDisable = useCallback(async (signingOff: boolean) => {
    if (!droneId) return;
    setError(null);
    if (!signingOff) {
      await updateEnrollmentState(droneId, "enrolled");
      setEnrollmentState(droneId, "enrolled");
      return;
    }
    await clearKeystoreRecord(droneId);
    setBrowserKey(droneId, null);
  }, [droneId, setEnrollmentState, setBrowserKey]);

  const handleSettleNewKey = useCallback(async (fcHolds: "new" | "previous") => {
    if (!droneId) return;
    setError(null);
    const settled = await settleUnconfirmedKey(droneId, fcHolds === "new" ? "current" : "previous");
    if (!settled) {
      setError(t("noKeptKey"));
      return;
    }
    setBrowserKey(droneId, { keyId: settled.keyId, enrolledAt: settled.enrolledAt, enrollmentState: "enrolled" });
  }, [droneId, setBrowserKey, t]);

  const cancelEnroll = useCallback(() => {
    setEnrollStartedAt(null);
    setEnrollFailed(false);
    setBusy(false);
  }, []);

  return {
    busy,
    error,
    enrollStartedAt,
    enrollFailed,
    agentHoldsKey,
    setAgentHoldsKey,
    nodeHoldsKey,
    handleEnable,
    handleRotate,
    cancelEnroll,
    handleDisable,
    handleSettleNewKey,
    handleSettleDisable,
  };
}
