"use client";

/**
 * @module UplinkPriorityPanel
 * @description Drag-to-reorder uplink priority list, whose new order waits in
 * the page's change bar, the recent failover timeline, and the
 * share-uplink-with-AP-clients toggle.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useDraftField } from "@/components/command/settings/SettingsForm";
import { UplinkPriorityList, useUplinkLabel } from "@/components/hardware/UplinkPriorityList";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { Toggle } from "@/components/ui/toggle";
import { getFreshness, useClockTick } from "@/lib/agent/freshness";

interface FailoverEntry {
  timestamp: number;
  from: string | null;
  to: string | null;
  reason: string;
}

interface UplinkState {
  active: string | null;
  priority: string[];
  failover_log: FailoverEntry[];
  /** False when the active uplink's default route is not installed. */
  routeApplied?: boolean | null;
  /** False when sharing was saved but its routing rule is not in place. */
  shareUplinkApplied?: boolean | null;
  shareUplinkAppliedReason?: string | null;
}

interface Props {
  uplink: UplinkState;
  shareEnabled: boolean;
  /** Sends a new order; rejects when it did not land. */
  onSavePriority: (next: string[]) => Promise<void>;
  onShareToggle: (next: boolean) => void;
}

export function UplinkPriorityPanel({
  uplink,
  shareEnabled,
  onSavePriority,
  onShareToggle,
}: Props) {
  const t = useTranslations("hardware.uplinkPriorityPanel");
  const uplinkLabel = useUplinkLabel();
  useClockTick();
  const recentFailovers = uplink.failover_log.slice(0, 5);
  const order = useDraftField({
    id: "uplink-priority",
    label: t("uplinkPriority"),
    current: uplink.priority.join(","),
    describe: (text) => text.split(",").map(uplinkLabel).join(" › "),
    write: (text) => onSavePriority(text.split(",")),
  });

  return (
    <>
      <Card
        title={t("uplinkPriority")}
        help={
          <>
            <p>{t("dragARowToReorder")}</p>
            <p className="mt-1.5">{t("dragToReorderTheFirst")}</p>
          </>
        }
        trailing={
          <span className="text-2xs text-text-tertiary">
            {t("active", { uplink: uplink.active ? uplinkLabel(uplink.active) : t("none") })}
          </span>
        }
        bodyClassName="gap-3"
      >
        {uplink.routeApplied === false && uplink.active !== null && (
          <p role="alert" className="rounded-md bg-status-warning/10 px-3 py-2 text-2xs text-status-warning">
            {t("routeNotApplied", { uplink: uplinkLabel(uplink.active) })}
          </p>
        )}
        <UplinkPriorityList
          priority={order.value === "" ? [] : order.value.split(",")}
          active={uplink.active}
          onChange={(next) => order.onChange(next.join(","))}
          disabled={order.saving}
        />
        <div>
          <div className="mb-1 text-2xs text-text-tertiary">{t("last5Failovers")}</div>
          {recentFailovers.length === 0 ? (
            <p className="text-xs text-text-tertiary">{t("noFailoversRecordedThisSession")}</p>
          ) : (
            <ul>
              {recentFailovers.map((entry, idx) => (
                <li key={`${entry.timestamp}-${idx}`}>
                  <StatRow
                    text
                    label={t("failover", {
                      from: entry.from ? uplinkLabel(entry.from) : t("none"),
                      to: entry.to ? uplinkLabel(entry.to) : t("none"),
                    })}
                    value={getFreshness(entry.timestamp).label}
                    hint={entry.reason}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card title={t("shareUplinkWithAPClients")} help={t("routesActiveUplinkTrafficOut")}>
        <Toggle
          label={shareEnabled ? t("enabled") : t("disabled")}
          checked={shareEnabled}
          onChange={onShareToggle}
        />
        {shareEnabled && uplink.shareUplinkApplied === false && (
          <p role="alert" className="mt-2 text-2xs text-status-warning">
            {t("shareNotApplied", { reason: uplink.shareUplinkAppliedReason ?? t("noActiveUplink") })}
          </p>
        )}
      </Card>
    </>
  );
}
