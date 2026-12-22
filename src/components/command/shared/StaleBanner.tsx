"use client";

/**
 * @module StaleBanner
 * @description Full-width banner rendered at the top of the Agent Overview tab
 * when the agent heartbeat is stale or offline. Tells the user the data below
 * is last-known and shows how long ago the last update arrived.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AlertTriangle, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFreshness } from "@/lib/agent/freshness";

export function StaleBanner() {
  const t = useTranslations("command.staleBanner");
  const freshness = useFreshness();
  if (freshness.state === "live" || freshness.state === "unknown") return null;
  const offline = freshness.state === "offline";
  const Icon = offline ? WifiOff : AlertTriangle;
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2.5 rounded-lg px-3 py-2",
        offline ? "bg-status-error/10 text-status-error" : "bg-status-warning/10 text-status-warning",
      )}
    >
      <Icon size={14} className="mt-0.5 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="text-xs font-medium">{offline ? t("offline") : t("stale")}</p>
        <p className="text-2xs opacity-80">{t("body", { age: freshness.label })}</p>
      </div>
    </div>
  );
}
