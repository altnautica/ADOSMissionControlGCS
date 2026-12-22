"use client";

/**
 * @module home/RigReadings
 * @description A capture node's main view: its sensor rig, battery, storage,
 * session clock and last session.
 * @license GPL-3.0-only
 */

import { LinkUpPlaceholder } from "@/components/shared/link-up/LinkUpPlaceholder";
import { useNodeSensors } from "../nodes/visor/use-node-sensors";
import {
  BatteryCard,
  ClockCard,
  LastSessionCard,
  RigCard,
  StorageCard,
} from "../nodes/visor/VisorReadingCards";

export function RigReadings({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const { reachable, readings, staleAt } = useNodeSensors(nodeDeviceId);
  // The sensor routes answer on the LAN only; say so instead of an empty rig.
  if (!reachable && readings === null) return <LinkUpPlaceholder variant="loading" />;
  return (
    <div className="@container p-3">
      <div className="grid gap-3 @min-[420px]:grid-cols-2">
        <div className="@min-[420px]:col-span-2">
          <RigCard sensors={readings?.sensors} staleAt={staleAt.sensors} />
        </div>
        <BatteryCard battery={readings?.battery} staleAt={staleAt.battery} />
        <StorageCard storage={readings?.storage} staleAt={staleAt.storage} />
        <ClockCard clock={readings?.clock} staleAt={staleAt.clock} />
        <LastSessionCard sessions={readings?.sessions} staleAt={staleAt.sessions} />
      </div>
    </div>
  );
}
