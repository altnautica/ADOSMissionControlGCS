"use client";

/**
 * Geofence breach summary card for flight history.
 *
 * @module components/history/detail/tabs/overview/GeofenceCard
 */

import { useTranslations } from "next-intl";
import { StatRow } from "@/components/ui/stat";
import { useUnitFormat } from "@/hooks/use-unit-format";
import type { GeofenceBreach } from "@/lib/types";

export function GeofenceCard({ breaches }: { breaches: GeofenceBreach[] }) {
  const t = useTranslations("history.geofenceCard");
  const fmt = useUnitFormat();
  return (
    <>
      <p className="pb-1 text-xs font-medium text-status-error">{t("breaches", { count: breaches.length })}</p>
      {breaches.map((b, i) => (
        <StatRow
          key={`${b.zoneId}-${b.type}-${i}`}
          label={t(b.type)}
          value={b.maxBreachDistanceM ? `+${fmt.distance(b.maxBreachDistanceM)}` : undefined}
          tone="error"
          hint={t("where", { zone: b.zoneId, from: b.startIdx, to: b.endIdx })}
        />
      ))}
    </>
  );
}
