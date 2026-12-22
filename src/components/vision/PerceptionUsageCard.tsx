"use client";

/**
 * @module vision/PerceptionUsageCard
 * @description Compute usage for the Perception hub: the node's core (CPU /
 * memory / disk / temp) gauges plus an NPU-utilization bar. The NPU bar renders
 * ONLY when the engine forwards a real utilization value (no
 * fabricated 0); otherwise a calm "not reported" line stands. It uses the
 * meters of the system gauges, so the NPU bar reads on the same scale.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Activity, AlertTriangle, Cpu } from "lucide-react";

import { ResourceMeters } from "@/components/command/shared/SystemResourceGauges";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { useFreshness } from "@/lib/agent/freshness";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useVisionEngineStatus, type VisionEngineConnection } from "@/hooks/use-vision-engine-models";

const REFRESH_MS = 5000;

/**
 * @param agent The rendered node's own connection; null when it has none, so
 *   neither another node's gauges nor its engine show here. Omitted: the
 *   attached connection.
 */
export function PerceptionUsageCard({ agent }: { agent?: VisionEngineConnection | null } = {}) {
  const tv = useTranslations("vision");
  const ta = useTranslations("computeMetrics");
  const ambientResources = useAgentSystemStore((s) => s.resources);
  const fetchResources = useAgentSystemStore((s) => s.fetchResources);
  const ambientConnected = useAgentConnectionStore((s) => s.connected);
  const status = useVisionEngineStatus(agent);
  const ownNode = agent !== null;
  const resources = ownNode ? ambientResources : null;
  const connected = ownNode && ambientConnected;

  // Keep the core gauges fresh while the hub is open (no-op in cloud mode /
  // without a client — the store guards both).
  useEffect(() => {
    if (!connected) return;
    void fetchResources();
    const id = setInterval(() => void fetchResources(), REFRESH_MS);
    return () => clearInterval(id);
  }, [connected, fetchResources]);

  const freshness = useFreshness();
  const stale = freshness.state === "stale" || freshness.state === "offline";
  const npuUtil = status.known ? status.npuUtilizationPct : null;
  // A detector backend that is not running a real model is said so, never
  // shown as a working detector.
  const backendNotice =
    status.known && status.backendState === "unavailable"
      ? tv("backendUnavailable", { reason: status.backendReason ?? tv("backendReasonUnknown") })
      : status.known && status.backendState === "mock"
        ? tv("backendMock")
        : null;

  return (
    <Card title={tv("usageTitle")} icon={Cpu} bodyClassName="gap-3">
      {backendNotice && (
        <div
          role="status"
          className="flex items-start gap-1.5 rounded-md bg-status-warning/10 px-2.5 py-1.5 text-2xs text-status-warning"
        >
          <AlertTriangle size={12} className="mt-px flex-shrink-0" aria-hidden="true" />
          <span>{backendNotice}</span>
        </div>
      )}
      {resources ? (
        <ResourceMeters resources={resources} stale={stale} />
      ) : (
        <p className="py-2 text-center text-2xs text-text-tertiary">
          {ownNode ? tv("coreUsageAwaiting") : tv("coreUsageUnreachable")}
        </p>
      )}
      {/* Drawn only when the node reports a real value. */}
      {npuUtil != null ? (
        <Meter icon={Activity} label={ta("npu")} value={npuUtil} stale={stale} />
      ) : (
        <p className="text-2xs text-text-tertiary">{tv("npuUtilizationUnavailable")}</p>
      )}
    </Card>
  );
}
