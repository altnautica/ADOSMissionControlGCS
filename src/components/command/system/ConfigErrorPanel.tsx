"use client";

/**
 * @module ConfigErrorPanel
 * @description Red banner on the Health surface listing services whose config
 * file failed to parse on the agent (the service kept running on built-in
 * defaults). Renders nothing when every config loaded cleanly, so a healthy
 * node shows no banner.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { useAgentSystemStore } from "@/stores/agent-system-store";

export function ConfigErrorPanel() {
  const t = useTranslations("command.configErrorPanel");
  const configErrors = useAgentSystemStore((s) => s.configErrors);
  if (configErrors.length === 0) return null;
  return (
    <div role="alert" className="rounded-lg bg-status-error/10 p-3">
      <h3 className="flex items-center gap-2 text-ui font-medium text-status-error">
        <AlertTriangle size={14} className="shrink-0" aria-hidden />
        {t("title", { count: configErrors.length })}
      </h3>
      <p className="mt-1 text-2xs text-text-secondary">{t("body")}</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {configErrors.map((entry) => (
          <li key={entry.service} className="rounded-md bg-bg-primary/60 px-2.5 py-1.5 font-mono">
            <span className="text-xs text-status-error">{entry.service}</span>
            <p className="text-2xs break-all text-text-secondary">{entry.error}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
