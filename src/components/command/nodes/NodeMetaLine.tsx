"use client";

/**
 * @module nodes/NodeMetaLine
 * @description The sidebar row's second line, on one line and never wrapping:
 * a quiet text summary (stale or offline first, then the operator badge, the
 * firmware / role / type and the tier), the operator's own signal dots, a mark
 * for a node reached over a ground station's radio, and a drone's battery when
 * it is live. The node's hardware is in the hover card.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import {
  BatteryMedium,
  RadioTower,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useBatteryBand } from "@/lib/battery-bands";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import type { EffProfile } from "@/lib/nodes/node-profile";
import { StatusDot } from "@/components/ui/status-dot";
import { resolveFeatureDot } from "@/lib/nodes/node-feature-dots";
import { useNodePersonalizationStore } from "@/stores/node-personalization-store";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useClockTick } from "@/lib/agent/freshness";
import { livenessFromTimestamp } from "@/lib/nodes/presence";
import { droneLiveness } from "../fleet/types";
import { nodeBadgeLabels, nodeBadgesWithProvenance } from "./NodeBadgeSet";

/** Badge keys that read as text on the line, in this order. */
const TEXT_KEYS = ["flavor", "role", "type", "tier"] as const;

export function NodeMetaLine({
  node,
  effProfile,
}: {
  node: FleetNodeEntry;
  effProfile: EffProfile;
}) {
  const t = useTranslations("nodeConsole");
  const personalization = useNodePersonalizationStore((s) => s.byNode[node.deviceId]);
  const liveness = droneLiveness(node);
  const status = useCommandFleetStore((s) =>
    effProfile === "drone" ? s.nodeStatuses[node.deviceId] : undefined,
  );
  // Re-judge the status row's age every second.
  useClockTick();
  // Presence alone is not enough: an agent that refuses the GCS (401/403)
  // still counts as heard from, but writes no new status row. The battery
  // shows only while that row is itself live.
  const battery =
    liveness === "live" && status && livenessFromTimestamp(status.updatedAt) === "live"
      ? status.telemetry?.battery?.remaining
      : undefined;

  const band = useBatteryBand(typeof battery === "number" ? battery : null);

  const badges = nodeBadgesWithProvenance(node, effProfile, nodeBadgeLabels(t));
  const byKey = (key: string) => badges.find((b) => b.key === key);
  // A lost link outranks the node's own liveness: the agent may still answer
  // while its aircraft is out of reach.
  const lost = useNodeRegistryStore((s) => s.nodes[node._id]?.lostLink !== undefined);
  const leading = lost
    ? { label: t("liveness.linkLost"), tone: "text-status-error" }
    : byKey("stale")
      ? { label: t("liveness.stale"), tone: "text-status-serious" }
      : byKey("offline")
        ? { label: t("liveness.offline"), tone: "text-text-tertiary" }
        : null;
  const text = [
    personalization?.badge,
    ...TEXT_KEYS.map((k) => byKey(k)?.label),
  ].filter((s): s is string => Boolean(s));
  const relayed = byKey("relayed");
  const featureDots = (personalization?.dots ?? []).slice(0, 4);

  return (
    <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden whitespace-nowrap">
      <span className="min-w-0 flex-1 truncate text-2xs text-text-tertiary">
        {leading && (
          <span className={leading.tone}>
            {leading.label}
            {text.length > 0 && " · "}
          </span>
        )}
        {text.join(" · ")}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {featureDots.length > 0 && (
          <span className="flex items-center gap-0.5" aria-label={t("signalDots")}>
            {featureDots.map((dot) => {
              const resolved = resolveFeatureDot(dot.signal, node);
              return (
                <StatusDot
                  key={dot.signal}
                  status={resolved.level}
                  shape={resolved.known ? "dot" : "ring"}
                  size="xs"
                  label={t("signalTooltip", {
                    signal: t(resolved.labelKey),
                    state: t(resolved.stateKey),
                  })}
                />
              );
            })}
          </span>
        )}
        {relayed && (
          <span role="img" aria-label={relayed.label} title={relayed.label} className="flex shrink-0 text-text-tertiary">
            <RadioTower size={12} aria-hidden />
          </span>
        )}
        {typeof battery === "number" && (
          <span
            data-testid="node-meta-battery"
            className={cn(
              "flex items-center gap-0.5 tabular-nums text-2xs",
              band === "critical"
                ? "text-status-error"
                : band === "warning"
                  ? "text-status-warning"
                  : "text-text-tertiary",
            )}
          >
            <BatteryMedium size={12} aria-hidden />
            {Math.round(battery)}%
          </span>
        )}
      </span>
    </div>
  );
}
