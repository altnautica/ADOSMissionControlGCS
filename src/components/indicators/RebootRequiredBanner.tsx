"use client";

import { useTranslations } from "next-intl";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { useParamRecords } from "@/hooks/use-param-records";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { rebootVehicle } from "@/lib/fc/vehicle-restart";
import { cn } from "@/lib/utils";
import { RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RebootFcDialog } from "@/components/fc/shared/RebootFcButton";

/**
 * Amber banner naming the selected drone's written parameters that take effect
 * after a restart. It goes away when the drone's records do, once it restarted
 * or the values are back to the ones in effect. A long list stops after two
 * lines, so it never pushes the page away; the tooltip has all of it.
 * Dismissing hides only the current set: a later change that also needs a
 * reboot shows the banner again. The Reboot action is refused while armed,
 * confirmed first, and its result shown.
 */
export function RebootRequiredBanner({ className }: { className?: string }) {
  const tk = useTranslations("indicators.rebootRequiredBanner");
  const t = useTranslations("fcShared");
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const names = [...useParamRecords().rebootRequired].join(", ");
  // A dismissal and an answer belong to this drone's set of names only.
  const key = `${droneId} ${names}`;
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [answer, setAnswer] = useState<{ key: string; text: string } | null>(null);
  const protocol = useDroneManager(selectSelectedProtocol);
  const { isHardBlocked, hardBlockMessage } = useArmedLock();

  if (names === "" || dismissedKey === key) return null;

  async function handleReboot() {
    setConfirmOpen(false);
    if (!protocol) return;
    const result = await rebootVehicle(protocol);
    setAnswer({
      key,
      text: !result.success
        ? tk("refused", { reason: result.message })
        : tk(result.acknowledged === false ? "sent" : "accepted"),
    });
  }

  return (
    <div
      className={cn(
        "mx-3 mb-2 rounded border border-status-warning/50 bg-status-warning/10 px-3 py-2 text-xs transition",
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <RotateCcw size={14} className="text-status-warning shrink-0" />
        <span className="flex-1 text-text-primary">
          {t("rebootRequired")}
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setConfirmOpen(true)}
          disabled={!protocol || isHardBlocked}
          title={hardBlockMessage || undefined}
        >
          {t("rebootNow")}
        </Button>
        <button
          onClick={() => setDismissedKey(key)}
          aria-label={tk("dismiss")}
          className="text-text-tertiary hover:text-text-primary"
        >
          <X size={12} />
        </button>
      </div>
      <div className="mt-1 line-clamp-2 text-2xs font-mono text-text-tertiary" title={names}>
        {names}
      </div>
      {answer?.key === key && (
        <div className="mt-1 text-2xs text-text-secondary">{answer.text}</div>
      )}
      <RebootFcDialog
        open={confirmOpen}
        onReboot={() => { void handleReboot(); }}
        onCancel={() => setConfirmOpen(false)}
        title={tk("rebootFlightController")}
        message={tk("theFlightControllerRestartsAnd")}
        confirmLabel={tk("reboot")}
      />
    </div>
  );
}
