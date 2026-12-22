"use client";

/**
 * @module ReceiverCard
 * @description Relay-side view of the receiver it forwards to: address,
 * fragments seen against forwarded, and whether it answers.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { getFreshness, useClockTick } from "@/lib/agent/freshness";
import { cn } from "@/lib/utils";
import { useGroundStationStore } from "@/stores/ground-station-store";

export function ReceiverCard() {
  const t = useTranslations("hardware.distributedRx");
  const status = useGroundStationStore((s) => s.distributedRx.relayStatus);
  useClockTick();
  return (
    <Card
      title={t("forwardingTo")}
      state={!status ? "empty" : status.stale ? "stale" : "ready"}
      emptyText={t("noRelayStatus")}
      trailing={
        status &&
        !status.stale && (
          <span className={cn("text-2xs", status.up ? "text-text-secondary" : "text-status-warning")}>
            {status.up ? t("reachable") : t("unreachable")}
          </span>
        )
      }
    >
      <StatRow
        label={t("receiverIp")}
        value={status?.receiver_ip && `${status.receiver_ip}:${status.receiver_port ?? "—"}`}
      />
      <StatRow
        label={t("lastSeen")}
        value={status?.receiver_last_seen_ms ? getFreshness(status.receiver_last_seen_ms).label : null}
      />
      <StatRow label={t("fragmentsSeen")} value={status?.fragments_seen?.toLocaleString()} />
      <StatRow label={t("fragmentsForwarded")} value={status?.fragments_forwarded?.toLocaleString()} />
    </Card>
  );
}
