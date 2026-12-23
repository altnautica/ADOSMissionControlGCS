"use client";

/**
 * @module use-describe-agent-error
 * @description The operator sentence for a failed agent call: known agent
 * error codes read as localized text, other refusals as the agent's own
 * reason, everything else as the caller's localized fallback.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";

import { describeAgentError } from "@/lib/agent/agent-client/transport";

export function useDescribeAgentError(): (err: unknown, fallback: string) => string {
  const t = useTranslations("agentErrors");
  return useCallback((err: unknown, fallback: string) => describeAgentError(err, fallback, t), [t]);
}

/** A bare reason word the agent answers with (`station_locked`) as a sentence;
 * any other reason is already text and is shown as it is. */
export function useAgentReason(): (reason: string) => string {
  const t = useTranslations("agentErrors");
  return useCallback((reason: string) => (/^[a-z_]+$/.test(reason) && t.has(reason) ? t(reason) : reason), [t]);
}
