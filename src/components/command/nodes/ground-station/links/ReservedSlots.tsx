"use client";

/**
 * @module ground-station/links/ReservedSlots
 * @description The slots of drones that were removed but never confirmed it.
 * Such a drone still has the fleet's radio key, so its slot is given to nobody
 * until the operator releases it.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ReservedSlot } from "@/lib/api/ground-station/fleet-members";
import { releasing, type FleetOperations } from "./use-fleet-operations";

export function ReservedSlots({ reserved, stale, operations }: {
  reserved: ReservedSlot[];
  stale: boolean;
  operations: FleetOperations;
}) {
  const t = useTranslations("fleetLinks");
  return (
    <Card title={t("reservedTitle")} help={t("reservedHelp")}>
      <ul className="flex flex-col gap-2 text-xs">
        {reserved.map((entry) => (
          <li key={entry.slot} className="flex items-center gap-3">
            <span className="w-14 shrink-0 text-text-tertiary tabular-nums">{t("add.slot", { slot: entry.slot })}</span>
            <span className="shrink-0 font-medium text-text-primary">{entry.name || entry.device_id}</span>
            <span className="min-w-0 flex-1 truncate text-text-secondary" title={entry.reason}>
              {entry.reason}
            </span>
            <Button
              size="sm"
              variant="secondary"
              loading={operations.busy.has(releasing(entry.slot))}
              disabled={stale}
              title={stale ? t("stationSilent") : undefined}
              onClick={() => operations.ask({ kind: "release", reserved: entry })}
            >
              {t("ask.release.action")}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
