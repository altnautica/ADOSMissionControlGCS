"use client";

/**
 * @module PairedDroneCard
 * @description The drone this ground station is paired to (its WFB-ng radio
 * peer), by name when the fleet knows it, as a way to its page. Reads the link
 * slice's `status.paired_drone`, which the overview's status poll refreshes. A
 * status that was never read says so rather than claiming the node is unpaired.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { cn } from "@/lib/utils";
import { fleetFieldsEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { useDroneManager } from "@/stores/drone-manager";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { Card } from "@/components/ui/card";
import { GsFreshnessBadge, useGsSliceFreshness } from "./gs-slice-freshness";

const NAMES_EQUAL = fleetFieldsEqual(["name"]);

export function PairedDroneCard() {
  const t = useTranslations("groundStationOverview.pairedDrone");
  const pairedDrone = useGroundStationStore((s) => s.status.paired_drone);
  const statusFetchedAt = useGroundStationStore((s) => s.statusFetchedAt);
  const freshness = useGsSliceFreshness(statusFetchedAt);
  const selectDrone = useDroneManager((s) => s.selectDrone);
  const fleet = useFleetDrones(selectFleet, NAMES_EQUAL);
  const row = pairedDrone ? fleet.find((d) => d.id === nodeIdForDevice(pairedDrone)) : undefined;

  return (
    <Card title={t("title")} trailing={<GsFreshnessBadge freshness={freshness} />}>
      {freshness === "unread" || !pairedDrone ? (
        <p className="text-xs text-text-tertiary">{freshness === "unread" ? t("unknown") : t("unpaired")}</p>
      ) : (
        <div className={cn("flex items-center gap-2 text-xs", freshness === "stale" && "opacity-60")}>
          {row && <span className="truncate text-text-primary">{row.name}</span>}
          <span className="truncate font-mono text-text-tertiary">{pairedDrone}</span>
          {row && (
            <button
              type="button"
              onClick={() => selectDrone(row.id)}
              className="ml-auto flex shrink-0 items-center gap-1 rounded-sm text-accent-primary hover:underline focus-ring"
            >
              {t("open")}
              <ArrowRight size={12} aria-hidden />
            </button>
          )}
        </div>
      )}
    </Card>
  );
}
