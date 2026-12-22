"use client";

/**
 * @module VisionSummaryCard
 * @description Live vision-engine summary for a single drone. Reads the
 * compact summary the agent forwards each heartbeat (active model id,
 * inference backend, detections/sec, frame rate) plus the last-frame age
 * derived from the latest detection batch in the detections store.
 *
 * Renders an idle state when no model is loaded so the card is always
 * informative even on a vision-capable drone that is not actively
 * running inference.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Eye } from "lucide-react";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { reading } from "@/lib/reading";
import {
  useAgentCapabilitiesStore,
  selectDeviceCapabilities,
} from "@/stores/agent-capabilities";
import { useVisionDetectionsStore } from "@/stores/vision-detections-store";

interface VisionSummaryCardProps {
  droneId: string;
  /** The node's agent device id. Every reading comes from this node's
   * capability slice, never from whichever node is attached. */
  nodeDeviceId: string | null;
}

/** Backend label. Free-form value from the agent; map the known ones to
 * a friendlier name and pass anything else through verbatim. */
function backendLabel(backend: string | null | undefined): string | null {
  if (!backend) return null;
  if (backend === "onnx") return "ONNX Runtime (CPU)";
  if (backend === "onnx-cuda") return "ONNX Runtime (CUDA)";
  if (backend === "rknn") return "RKNN NPU";
  if (backend === "hailo") return "Hailo NPU";
  if (backend === "mock") return "Mock";
  return backend;
}

export function VisionSummaryCard({ droneId, nodeDeviceId }: VisionSummaryCardProps) {
  const t = useTranslations("vision");
  // Null when this node has never described itself: the engine state is then
  // unknown, which is not "idle".
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const summary = caps?.visionSummary;
  const known = caps !== null;
  const batch = useVisionDetectionsStore((s) => s.batches[droneId]);

  const activeModel = summary?.activeModel ?? null;
  const backend = backendLabel(summary?.backend);
  const detsPerSec = summary?.detectionsPerSec;
  const fps = summary?.fps;
  const isActive = !!activeModel;

  // Ticking clock so "last frame Xs ago" advances on its own. Reading
  // the wall clock from state (not Date.now() in render) keeps render
  // pure.
  // Keyed on whether a feed exists, not on the batch object that is replaced
  // every frame, so the interval lives for the feed's lifetime.
  const [now, setNow] = useState(() => Date.now());
  const hasFeed = !!batch;
  useEffect(() => {
    if (!hasFeed) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasFeed]);

  // The clock ticks once a second, so a batch can be newer than `now`.
  const lastFrameAgeMs = batch ? Math.max(0, now - batch.receivedAt) : null;
  const lastFrameLabel =
    lastFrameAgeMs == null
      ? null
      : lastFrameAgeMs < 1000
        ? t("lastFrameNow")
        : t("lastFrameAgo", { seconds: Math.round(lastFrameAgeMs / 1000) });

  return (
    <Card
      title={!known ? t("stateUnknownTitle") : isActive ? t("engineActive") : t("engineIdle")}
      icon={Eye}
      trailing={backend && <span className="text-2xs text-text-tertiary">{t("backend", { backend })}</span>}
    >
      <StatRow label={t("activeModel")} value={activeModel} />
      <StatRow label={t("detectionsPerSec")} value={reading(detsPerSec, "", 1)} />
      <StatRow label={t("fps")} value={reading(fps, "", 1)} />
      <StatRow text label={t("lastFrame")} value={lastFrameLabel} />
    </Card>
  );
}
