"use client";

/**
 * Compliance alert bell — shows a badge count of active alerts with a
 * dropdown list when clicked. Backs continuous compliance monitoring.
 *
 * @license GPL-3.0-only
 */

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Bell, AlertTriangle, XCircle, Info, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { useOperatorProfileStore } from "@/stores/operator-profile-store";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import { useBatteryRegistryStore } from "@/stores/battery-registry-store";
import { useEquipmentRegistryStore } from "@/stores/equipment-registry-store";
import { runComplianceChecks, type ComplianceAlert } from "@/lib/compliance/monitor";
import { cn } from "@/lib/utils";

const SEVERITY: Record<ComplianceAlert["severity"], { icon: LucideIcon; className: string }> = {
  error: { icon: XCircle, className: "text-status-error" },
  warning: { icon: AlertTriangle, className: "text-status-warning" },
  info: { icon: Info, className: "text-text-tertiary" },
};

export function ComplianceAlertBell() {
  const t = useTranslations("history");
  const tAlert = useTranslations("history.complianceAlert");
  const operator = useOperatorProfileStore((s) => s.profile);
  const aircraft = useAircraftRegistryStore((s) => s.aircraft);
  const batteries = useBatteryRegistryStore((s) => s.packs);
  const equipment = useEquipmentRegistryStore((s) => s.items);
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);

  const alerts = useMemo(
    () => runComplianceChecks(operator, aircraft, batteries, equipment),
    [operator, aircraft, batteries, equipment],
  );
  const worst = alerts.some((a) => a.severity === "error")
    ? "error"
    : alerts.some((a) => a.severity === "warning")
      ? "warning"
      : "info";
  const name = `${t("complianceAlerts")} (${alerts.length})`;

  return (
    <>
      <Button
        ref={anchorRef}
        variant="ghost"
        size="icon"
        aria-label={name}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={name}
        className="relative"
        icon={<Bell size={14} />}
        onClick={() => setOpen((v) => !v)}
      >
        {alerts.length > 0 && (
          <span
            aria-hidden
            className={cn(
              "absolute top-0 right-0 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-2xs font-semibold",
              worst === "error" && "bg-status-error text-on-status",
              worst === "warning" && "bg-status-warning text-on-status",
              worst === "info" && "bg-bg-tertiary text-text-secondary",
            )}
          >
            {alerts.length > 9 ? "9+" : alerts.length}
          </span>
        )}
      </Button>
      <Popover anchorRef={anchorRef} open={open} onOpenChange={setOpen} align="end" ariaLabel={name} className="w-80 p-1">
        {alerts.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-text-tertiary">{t("complianceAllPassed")}</p>
        ) : (
          <ul className="flex flex-col">
            {alerts.map((alert) => {
              const { icon: Icon, className } = SEVERITY[alert.severity];
              return (
                <li key={alert.id} className="flex items-start gap-2 px-2 py-1.5 text-xs">
                  <Icon size={14} aria-hidden className={cn("mt-0.5 shrink-0", className)} />
                  <div className="min-w-0">
                    <p className="font-medium text-text-primary">{tAlert(alert.title.key, alert.title.values)}</p>
                    <p className="text-text-tertiary">{tAlert(alert.message.key, alert.message.values)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Popover>
    </>
  );
}
