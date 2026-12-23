"use client";

/**
 * @module command/settings/SelfHealSection
 * @description The node's own connectivity and camera repairs, each with the
 * switch its config carries, and what the repairs report now. The activity list
 * reads the node's on-device log store, and says so when that store cannot be
 * reached.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { cn } from "@/lib/utils";
import {
  selectDeviceCapabilities,
  useAgentCapabilitiesStore,
} from "@/stores/agent-capabilities";
import type { EventsRow } from "@/lib/agent/agent-client/logging";
import {
  SELF_HEAL_EVENT_KINDS,
  mapSelfHealEvents,
  repairRungPhrase,
  type SelfHealActivity,
} from "@/lib/agent/self-heal-events";
import type { RadioEventSeverity } from "@/lib/agent/radio-network-events";
import { formatLogTime } from "../shared/LogViewer";
import { ConfigToggleField, ReadoutRow } from "./ConfigFields";
import { useNodeDirectAgent } from "./use-node-direct-agent";

/** How many activity rows to keep + render. */
const MAX_ACTIVITY = 15;
/** Over-fetch so the newest rows survive the multi-kind merge + cap. */
const QUERY_LIMIT = 60;
/** Look back over the last day so a freshly-opened page shows recent
 * boot-window heals without an unbounded scan. */
const LOOKBACK = "-24h";

const SEVERITY_TEXT: Record<RadioEventSeverity, string> = {
  success: "text-status-success",
  warning: "text-status-warning",
  error: "text-status-error",
};

/** Per-severity glyph — a distinct SHAPE so severity survives greyscale, not
 * colour alone. Paired with an sr-only severity label for screen readers. */
const SEVERITY_ICON: Record<RadioEventSeverity, LucideIcon> = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertOctagon,
};

interface Reading {
  text: string | null;
  tone?: "warning" | "error";
}

export function SelfHealSection({ nodeDeviceId }: {
  /** Live readings come from this node's own capability slice and the
   * activity feed from its own connection, never from the focused node's. */
  nodeDeviceId: string | null;
}) {
  const t = useTranslations("nodeSettings.selfHeal");
  const managementLink = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, nodeDeviceId)?.managementLink,
  );
  const cameraRecovery = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, nodeDeviceId)?.cameraUsbRecovery,
  );
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;

  const [events, setEvents] = useState<SelfHealActivity[]>([]);
  /** True once the durable store answered at least once this session. */
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadEvents = useCallback(async () => {
    if (!client) {
      setAvailable(false);
      setEvents([]);
      return;
    }
    setLoading(true);
    try {
      const envelope = await client.logging.query<EventsRow>({
        kind: "events",
        event_kind: [...SELF_HEAL_EVENT_KINDS],
        from: LOOKBACK,
        limit: QUERY_LIMIT,
      });
      setEvents(mapSelfHealEvents(t, envelope.data, MAX_ACTIVITY));
      setAvailable(true);
    } catch {
      // The durable store is unreachable (the Black Box store is off by
      // default, cloud mode, or a network error). The feed states that
      // instead of an empty list.
      setAvailable(false);
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, [client, t]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  // ── Guardian live state (the node's own report; absent = "not reported") ──
  const guardianValue = ((): Reading => {
    switch (managementLink?.state) {
      case "healthy":
        return { text: t("guardianStateHealthy") };
      case "degraded":
        return { text: t("guardianStateDegraded"), tone: "warning" };
      case "down":
        return { text: t("guardianStateDown"), tone: "error" };
      case "unknown":
        return { text: t("guardianStateUnknown") };
      default:
        return { text: null };
    }
  })();
  const guardianRepairNote =
    managementLink?.repairing && managementLink.lastRung
      ? t("guardianRepairing", {
          phrase:
            repairRungPhrase(t, managementLink.lastRung) ??
            managementLink.lastRung,
        })
      : null;

  // ── Camera-recovery live state ────────────────────────────────────────────
  // The supervisor never gives up: it retries on a fixed cooldown with no
  // attempt budget, so the row shows the attempt count and the cooldown, not
  // an "N of M". "monitoring" means an expected camera is missing.
  const cameraValue = ((): Reading => {
    if (!cameraRecovery) return { text: null };
    const attemptNote =
      cameraRecovery.attempts > 0
        ? ` · ${t("cameraAttemptNote", { attempts: cameraRecovery.attempts })}`
        : "";
    const cooldownNote =
      cameraRecovery.cooldownSeconds > 0
        ? ` · ${t("cameraCooldownNote", { seconds: cameraRecovery.cooldownSeconds })}`
        : "";
    switch (cameraRecovery.state) {
      case "idle":
        return { text: t("cameraStateIdle") };
      case "monitoring":
        return { text: t("cameraStateMonitoring"), tone: "warning" };
      case "rebinding":
      case "port_cycling":
      case "hub_resetting":
        return {
          text: `${t("cameraStateRecovering")}${attemptNote}`,
          tone: "warning",
        };
      case "retrying":
        return {
          text: `${t("cameraStateRetrying")}${attemptNote}${cooldownNote}`,
          tone: "warning",
        };
      case "needs_hub_reset":
        return { text: t("cameraStateNeedsReseat"), tone: "warning" };
      case "guard_blocked":
        return { text: t("cameraStateHeldBack"), tone: "warning" };
      default:
        // Forward-versioned state: render the agent's own token raw.
        return { text: cameraRecovery.state, tone: "warning" };
    }
  })();

  return (
    <CardPairs>
      <Card title={t("repairsTitle")}>
        <ConfigToggleField configKey="network.wifi_selfheal.enabled" label={t("wifiSelfHealLabel")} help={t("wifiSelfHealHint")} />
        <ConfigToggleField configKey="video.usb_recovery.enabled" label={t("cameraRecoveryLabel")} help={t("cameraRecoveryHint")} />
        <ConfigToggleField configKey="network.management_link_guardian.enabled" label={t("guardianTitle")} help={t("guardianHint")} />
        <ConfigToggleField configKey="network.reg_reconciler.enabled" label={t("reconcilerTitle")} help={t("reconcilerHint")} />
      </Card>
      <Card title={t("stateTitle")}>
        <ReadoutRow text label={t("guardianStateLabel")} value={guardianValue.text} tone={guardianValue.tone} />
        {guardianRepairNote && <p className="text-xs text-status-warning">{guardianRepairNote}</p>}
        <ReadoutRow text label={t("cameraStateLabel")} value={cameraValue.text} tone={cameraValue.tone} />
      </Card>
      <Card
        title={t("eventsTitle")}
        state={events.length > 0 ? "ready" : loading ? "loading" : "empty"}
        emptyText={available ? t("eventsEmpty") : t("eventsUnavailable")}
        trailing={
          <>
            <span className="text-2xs text-text-tertiary">{t("eventsCount", { count: events.length })}</span>
            <Button variant="ghost" size="sm" icon={<RefreshCw size={12} />} disabled={loading} onClick={() => void loadEvents()}>
              {t("refresh")}
            </Button>
          </>
        }
      >
        <div className="max-h-64 overflow-y-auto">
          {events.map((e) => {
            const Icon = SEVERITY_ICON[e.severity];
            return (
              <div key={e.id} className="flex min-h-7 items-center gap-2 text-xs">
                <span className="shrink-0 font-mono text-2xs text-text-tertiary">{formatLogTime(e.ts)}</span>
                <span role="img" aria-label={t(`severityLabel.${e.severity}`)} className="flex shrink-0 items-center">
                  <Icon size={12} aria-hidden className={SEVERITY_TEXT[e.severity]} />
                </span>
                <span className={cn("flex-1", e.severity === "success" ? "text-text-secondary" : SEVERITY_TEXT[e.severity])}>{e.summary}</span>
              </div>
            );
          })}
        </div>
      </Card>
    </CardPairs>
  );
}
