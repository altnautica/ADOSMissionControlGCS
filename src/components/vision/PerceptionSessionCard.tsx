"use client";

/**
 * @module vision/PerceptionSessionCard
 * @description The Perception hub's live perception-OFFLOAD session surface —
 * the long-lived open→flow→close stream state, distinct from the tier card's
 * one-shot "Run now" job control. It answers "is this drone's perception feed
 * actually flowing, from where, and how fast" by reading the live detection
 * feed (freshness + receipt-timestamp throughput) and the resolved tier:
 *
 *   - Session state (opening / live / stalled / closed) from feed freshness +
 *     the tier, so a feed that WAS flowing and stopped reads "stalled" rather
 *     than silently as "no targets" (no fabricated reading).
 *   - Bound node — the offload workstation when the tier is offload.
 *   - Return-stream freshness — ms since the last batch, with a green/amber dot.
 *   - Throughput — batches/sec over a rolling window, shown ONLY while the
 *     session is live (never a fabricated or stale rate).
 *
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Radio } from "lucide-react";

import {
  batchesPerSecond,
  perceptionFeedState,
  perceptionSessionState,
  THROUGHPUT_WINDOW_MS,
  type PerceptionSessionState,
} from "@/lib/vision/perception-health";
import {
  useAgentCapabilitiesStore,
  selectDeviceCapabilities,
} from "@/stores/agent-capabilities";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import type { RadioDiagTone } from "@/components/hardware/radio/labels";
import { useVisionDetectionsStore } from "@/stores/vision-detections-store";

const SESSION_TONE: Record<PerceptionSessionState, RadioDiagTone> = {
  live: "success",
  opening: "muted",
  stalled: "warning",
  closed: "muted",
};

export function PerceptionSessionCard({
  droneId,
  nodeDeviceId,
}: {
  droneId: string;
  /** The node's agent device id. Every reading comes from this node's
   * capability slice, never from whichever node is attached. */
  nodeDeviceId: string | null;
}) {
  const t = useTranslations("vision");
  const batch = useVisionDetectionsStore((s) => s.batches[droneId]);
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const tier = caps?.perceptionTier;
  const target = caps?.perceptionOffloadTarget;

  const [clock, setClock] = useState<{ now: number; rate: number | null }>(() => ({
    now: Date.now(),
    rate: null,
  }));
  const now = clock.now;

  // Tick only while a feed has started, so the readout ages fresh → stale and
  // the throughput updates on its own even with no new batch. Idle costs
  // nothing (opening/closed are static states). Key the effect on whether a
  // feed EXISTS, not the batch object: the batch ref is replaced every frame
  // (~10-15 Hz), so keying on it would tear down + recreate the 500 ms interval
  // each frame instead of once per feed lifecycle. The throughput is computed
  // here on the tick, not in render, so the receipt-time copy happens twice a
  // second rather than on every batch.
  const hasFeed = !!batch;
  useEffect(() => {
    if (!hasFeed) return;
    const id = setInterval(() => {
      const at = Date.now();
      setClock({
        now: at,
        rate: batchesPerSecond(
          useVisionDetectionsStore.getState().receiptTimes(droneId),
          at,
          THROUGHPUT_WINDOW_MS,
        ),
      });
    }, 500);
    return () => clearInterval(id);
  }, [hasFeed, droneId]);

  const feed = perceptionFeedState(batch, now);
  const session = perceptionSessionState(feed, tier);

  // Throughput only matters (and is only truthful) while the feed is live.
  const rate = feed === "fresh" ? clock.rate : null;

  const boundNode =
    tier === "offload"
      ? (target ?? t("sessionBoundNone"))
      : tier === "local" || tier === "cpu" || tier === "hybrid"
        ? t("sessionBoundLocal")
        : t("sessionBoundNone");
  const boundMono = tier === "offload" && !!target;

  const ageMs = batch ? Math.max(0, now - batch.receivedAt) : null;

  return (
    <div data-testid="perception-session-card" data-session-state={session}>
      <Card
        title={t("perceptionSession")}
        icon={Radio}
        help={t(`sessionStateHint_${session}` as const)}
        trailing={<LinkChip tone={SESSION_TONE[session]}>{t(`sessionState_${session}` as const)}</LinkChip>}
      >
        <StatRow text={!boundMono} label={t("sessionBoundNode")} value={boundNode} />
        <StatRow
          text
          label={t("sessionReturnStream")}
          value={
            ageMs == null ? t("sessionFeedNone") : t("sessionFeedAge", { age: (ageMs / 1000).toFixed(1) })
          }
          tone={feed === "stale" ? "warning" : "default"}
        />
        <StatRow
          label={t("sessionThroughput")}
          value={
            session === "live" && rate != null
              ? t("sessionBatchesPerSec", { rate: rate.toFixed(1) })
              : t("sessionThroughputIdle")
          }
        />
      </Card>
    </div>
  );
}
