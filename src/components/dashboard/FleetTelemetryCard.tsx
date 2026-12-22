"use client";

/**
 * @module dashboard/FleetTelemetryCard
 * @description Per-aircraft FC readout (sats, voltage, mode, arm state).
 *
 * Lists only drones with a flight controller attached: a ground station,
 * workstation or FC-less companion has no FC readings to show. A field the FC
 * has not reported (no GPS, no battery, an unknown remaining) renders "—", and
 * mode and arm state show only once a heartbeat has been heard.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Fragment } from "react";
import { fleetSummaryEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { useDroneMetadataStore } from "@/stores/drone-metadata-store";
import { selectFleetSummary } from "@/stores/node-registry/fleet-summary";
import { useBatteryThresholds } from "@/lib/battery-bands";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { NO_VALUE } from "@/components/ui/stat";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { MODE_DESCRIPTIONS } from "@/components/fc/flight-modes/flight-mode-constants";
import type { UnifiedFlightMode } from "@/lib/protocol/types";

export function FleetTelemetryCard() {
  const tq = useTranslations("dashboard.fleetTelemetryCard");
  const drones = useFleetDrones(selectFleet, fleetSummaryEqual);
  const profiles = useDroneMetadataStore((s) => s.profiles);
  const { telemetryRows, armedCount, gps } = selectFleetSummary(
    drones,
    useBatteryThresholds(),
  );
  const linkLost = telemetryRows.filter((r) => r.linkLost).length;

  return (
    <Card
      title={tq("fleetTelemetry")}
      state={telemetryRows.length === 0 ? "empty" : "ready"}
      emptyText={tq("noConnectedDrones")}
      trailing={
        telemetryRows.length > 0 && (
          <span className="text-2xs text-text-tertiary tabular-nums">
            {[
              tq("connected", { count: telemetryRows.length }),
              tq("armed", { count: armedCount }),
              tq("fix3d", { fixed: gps.fix3d, total: gps.reporting }),
            ].join(" · ")}
          </span>
        )
      }
    >
      {(gps.lowSats > 0 || linkLost > 0) && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {gps.lowSats > 0 && <Badge variant="warning">{tq("lowSats", { count: gps.lowSats })}</Badge>}
          {linkLost > 0 && <Badge variant="error">{tq("linkLostCount", { count: linkLost })}</Badge>}
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_repeat(4,auto)] items-center gap-x-4 gap-y-1.5 text-xs">
        {telemetryRows.map((r) => (
          <Fragment key={r.drone.id}>
            <span className="truncate text-text-secondary">{profiles[r.drone.id]?.displayName ?? r.drone.name}</span>
            {r.linkLost ? (
              // The FC stopped talking: its last sats, voltage, mode and arm
              // state describe an aircraft the GCS can no longer hear.
              <span className="col-span-4 text-right text-2xs text-status-error">{tq("linkLost")}</span>
            ) : (
              <>
                <Reading
                  text={r.satellites !== null ? tq("sats", { count: r.satellites }) : null}
                  warn={r.satellites !== null && r.satellites < 6 && r.fixType !== null && r.fixType > 0}
                />
                <Reading
                  text={r.voltage !== null ? `${r.voltage.toFixed(1)}V` : null}
                  warn={r.band === "warning"}
                  bad={r.band === "critical"}
                />
                {r.heard ? <FleetModeLabel mode={r.drone.flightMode} /> : <Reading text={null} />}
                <span
                  className={cn(
                    "text-right text-2xs",
                    r.armState === "armed" ? "font-medium text-status-error" : "text-text-tertiary",
                  )}
                >
                  {r.armState === "armed" ? tq("armedState") : r.armState === "disarmed" ? tq("disarmedState") : NO_VALUE}
                </span>
              </>
            )}
          </Fragment>
        ))}
      </div>
    </Card>
  );
}

function Reading({ text, warn, bad }: { text: string | null; warn?: boolean; bad?: boolean }) {
  return (
    <span
      className={cn(
        "text-right font-mono tabular-nums",
        bad ? "text-status-error" : warn ? "text-status-warning" : "text-text-tertiary",
      )}
    >
      {text ?? NO_VALUE}
    </span>
  );
}

function FleetModeLabel({ mode }: { mode: string }) {
  const description = MODE_DESCRIPTIONS[mode as UnifiedFlightMode];
  const label = <span className="text-right font-mono text-2xs text-text-secondary">{mode}</span>;
  return description ? <Tooltip content={description}>{label}</Tooltip> : label;
}
