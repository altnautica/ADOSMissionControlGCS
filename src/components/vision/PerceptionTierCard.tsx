"use client";

/**
 * @module vision/PerceptionTierCard
 * @description The Perception hub's execution-tier surface. Shows the tier the
 * agent resolved for this node — local (on the node's NPU), offload (to a
 * workstation), hybrid, or none — with the accelerator rationale behind it:
 * running, fitted but not running (with the engine's reason), or none fitted.
 * The tier + the current offload target are read from the heartbeat (honest
 * status, never fabricated). Choosing the offload workstation belongs to the
 * Reconstruct extension, which owns the offload lane.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Layers } from "lucide-react";

import {
  useAgentCapabilitiesStore,
  selectDeviceCapabilities,
} from "@/stores/agent-capabilities";
import { Card } from "@/components/ui/card";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import type { RadioDiagTone } from "@/components/hardware/radio/labels";
import { cn } from "@/lib/utils";
import {
  useVisionEngineStatus,
  type VisionEngineConnection,
} from "@/hooks/use-vision-engine-models";
import { useVisionDetectionsStore } from "@/stores/vision-detections-store";
import { perceptionFeedState } from "@/lib/vision/perception-health";

type Tier = "local" | "cpu" | "offload" | "hybrid" | "none" | "unknown";

const TIER_TONE: Record<Tier, RadioDiagTone> = {
  local: "success",
  cpu: "warning",
  offload: "muted",
  hybrid: "muted",
  none: "muted",
  unknown: "muted",
};

/** The engine backends that drive an accelerator through a vendor runtime. */
const ACCELERATOR_BACKENDS: ReadonlySet<string> = new Set(["rknn", "hailo"]);

interface PerceptionTierCardProps {
  droneId: string;
  /** The node's agent device id. Every reading comes from this node's
   * capability slice, never from whichever node is attached. */
  nodeDeviceId: string | null;
  /** The node's own connection, for the engine's reason; null when it has none. */
  agent?: VisionEngineConnection | null;
}

export function PerceptionTierCard({ droneId, nodeDeviceId, agent = null }: PerceptionTierCardProps) {
  const t = useTranslations("vision");

  // This node's slice, or null when it has never described itself: then the
  // tier and accelerator read as unknown, not as another node's.
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const perceptionTier = caps?.perceptionTier;
  const offloadTarget = caps?.perceptionOffloadTarget;
  // Live return-stream health for the offload path — the same freshness the
  // cockpit chip and session card read, surfaced here on the tier card too.
  const batch = useVisionDetectionsStore((s) => s.batches[droneId]);
  const [now, setNow] = useState(() => Date.now());
  // Key on whether a feed EXISTS, not the batch object (replaced every frame,
  // ~10-15 Hz), so the 500 ms staleness interval is created once per feed
  // lifecycle instead of torn down + recreated on every batch.
  const hasFeed = !!batch;
  useEffect(() => {
    if (!hasFeed) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [hasFeed]);
  const feed = perceptionFeedState(batch, now);
  const npuTops = caps?.npuTops;
  const hasAccelerator = caps?.hasAccelerator;
  const compute = caps?.compute;
  const engine = useVisionEngineStatus(agent);

  const tier: Tier = perceptionTier ?? "unknown";
  // Fall back to the compute block when the top-level mirrors are absent. Until
  // the first capabilities payload lands the compute block is the empty
  // default, which is not a report of "no accelerator".
  const acceleratorPresent: boolean | null =
    hasAccelerator ??
    (compute ? compute.npu_available || compute.gpu_available : null);
  const tops = npuTops ?? compute?.npu_tops ?? 0;
  // An add-on accelerator (an AI HAT) is in no board profile, so it has no TOPS:
  // the engine being set to drive it is the only sign of it.
  const acceleratorIdle =
    acceleratorPresent === false &&
    (tops > 0 || (engine.known && engine.backend !== null && ACCELERATOR_BACKENDS.has(engine.backend)));
  const idleReason =
    acceleratorIdle && engine.known && engine.backendState === "unavailable" ? engine.backendReason : null;
  let acceleratorLine: string;
  if (acceleratorPresent === null) acceleratorLine = t("acceleratorNotReported");
  else if (acceleratorIdle) acceleratorLine = t("acceleratorIdle");
  else if (!acceleratorPresent) acceleratorLine = t("acceleratorNone");
  // A GPU-only node reports no NPU TOPS; never render that as "0.0 TOPS".
  else if (tops > 0) acceleratorLine = t("acceleratorPresent", { tops: tops.toFixed(1) });
  else acceleratorLine = t("acceleratorPresentNoTops");

  return (
    <Card
      title={t("perceptionTier")}
      icon={Layers}
      help={t(`tierHint_${tier}` as const)}
      trailing={<LinkChip tone={TIER_TONE[tier]}>{t(`tier_${tier}` as const)}</LinkChip>}
      bodyClassName="gap-1.5"
    >
      {/* Why the tier resolved as it did: the accelerator the node has. */}
      <p className="text-xs text-text-secondary">{acceleratorLine}</p>
      {idleReason && (
        <p className="text-2xs text-status-warning">{t("acceleratorIdleReason", { reason: idleReason })}</p>
      )}
      {offloadTarget && (
        <p className="text-2xs text-text-tertiary">{t("offloadTargetActive", { target: offloadTarget })}</p>
      )}
      {/* Whether offloaded detections are actually coming back. */}
      {tier === "offload" && (
        <p className={cn("text-2xs", feed === "stale" ? "text-status-warning" : "text-text-secondary")}>
          {feed === "fresh"
            ? t("offloadHealthLive")
            : feed === "stale"
              ? t("offloadHealthStale")
              : t("offloadHealthIdle")}
        </p>
      )}
    </Card>
  );
}
