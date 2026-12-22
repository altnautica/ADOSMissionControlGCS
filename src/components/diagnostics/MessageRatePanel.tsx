"use client";

/**
 * @module diagnostics/MessageRatePanel
 * @description How often each message arrives, busiest first.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo } from "react";
import { useTranslations } from "next-intl";
import { EmptyNote, LIST_BOX, LIST_TABLE } from "@/components/fc/workbench/full-page";
import { Meter } from "@/components/ui/meter";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";

export function MessageRatePanel() {
  const t = useTranslations("fcLive");
  const messageRates = useDiagnosticsStore((s) => s.messageRates);
  const updateRates = useDiagnosticsStore((s) => s.updateRates);
  useEffect(() => {
    const timer = setInterval(updateRates, 1000);
    return () => clearInterval(timer);
  }, [updateRates]);

  const rates = useMemo(() => [...messageRates.values()].filter((r) => r.hz > 0).sort((a, b) => b.hz - a.hz), [messageRates]);
  if (rates.length === 0) return <EmptyNote>{t("noFrames")}</EmptyNote>;
  const total = rates.reduce((sum, { hz }) => sum + hz, 0);
  return (
    <div className={LIST_BOX}>
      <table className={LIST_TABLE}>
        <thead><tr><th>{t("message")}</th><th className="text-right!">{t("id")}</th><th className="text-right!">Hz</th><th className="w-1/2">{t("shareOf", { hz: total.toFixed(1) })}</th></tr></thead>
        <tbody>
          {rates.map(({ msgId, msgName, hz }) => (
            <tr key={msgId}>
              <td className="text-text-primary">{msgName}</td>
              <td className="text-right font-mono tabular-nums text-text-tertiary">{msgId}</td>
              <td className="text-right font-mono tabular-nums text-text-primary">{hz.toFixed(1)}</td>
              <td><Meter bare label={msgName} badWhen="none" value={(hz / total) * 100} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
