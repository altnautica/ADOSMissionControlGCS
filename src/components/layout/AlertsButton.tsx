"use client";

/**
 * @module layout/AlertsButton
 * @description The top bar's count of unacknowledged alerts. Pressing it lists
 * them, each with its own acknowledge button.
 * @license GPL-3.0-only
 */

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Popover } from "@/components/ui/popover";
import { AlertRow } from "@/components/shared/alert-row";
import { useFleetStore } from "@/stores/fleet-store";

export function AlertsButton() {
  const t = useTranslations("shell");
  const alerts = useFleetStore((s) => s.alerts);
  const acknowledge = useFleetStore((s) => s.acknowledgeAlert);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const pending = alerts.filter((a) => !a.acknowledged);
  // Stays while open, so acknowledging the last one does not pull the list away.
  if (pending.length === 0 && !open) return null;
  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${t("unacknowledgedAlerts")}: ${pending.length}`}
        title={t("unacknowledgedAlerts")}
        className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-status-warning transition-colors duration-press hover:bg-bg-tertiary focus-ring"
      >
        <AlertTriangle size={14} aria-hidden />
        <span className="font-mono text-xs tabular-nums">{pending.length}</span>
      </button>
      <Popover
        anchorRef={anchorRef}
        open={open}
        onOpenChange={setOpen}
        align="end"
        ariaLabel={t("unacknowledgedAlerts")}
        className="w-[min(28rem,calc(100vw-1rem))]"
      >
        {pending.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-text-tertiary">{t("noAlerts")}</p>
        ) : (
          pending.map((alert) => <AlertRow key={alert.id} alert={alert} onAcknowledge={acknowledge} />)
        )}
      </Popover>
    </>
  );
}
