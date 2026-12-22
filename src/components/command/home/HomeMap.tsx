"use client";

/**
 * @module home/HomeMap
 * @description The aircraft on the world map, with its track, home, mission
 * and guided targets. Without a satellite fix but with a local position (an
 * indoor flight) the north/east map takes its place. Unlike the cockpit's map
 * it stays on the world map whichever source the estimator flies on, because
 * this page answers "where is it".
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import { LocalFrameMap } from "@/components/map/local/LocalFrameMap";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";

const OverviewMap = dynamic(
  () => import("@/components/flight/OverviewMap").then((m) => m.OverviewMap),
  { ssr: false, loading: () => <div className="h-full w-full bg-media" /> },
);
const FollowTargetGeoLayer = dynamic(
  () => import("@/components/map/local/FollowTargetGeoLayer").then((m) => m.FollowTargetGeoLayer),
  { ssr: false },
);

export function HomeMap({ droneId }: { droneId: string }) {
  const fix = useFreshTelemetry("gps")?.fixType;
  const local = useFreshTelemetry("localPosition") !== undefined;
  if (local && fix !== undefined && fix < 3) return <LocalFrameMap droneId={droneId} className="absolute inset-0" />;
  return (
    <div className="absolute inset-0">
      <OverviewMap pluginOverlay>
        <FollowTargetGeoLayer droneId={droneId} />
      </OverviewMap>
    </div>
  );
}
