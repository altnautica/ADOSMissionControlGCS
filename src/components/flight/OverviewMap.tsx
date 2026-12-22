"use client";

import { MissionPlanIdentityBanner } from "@/components/cockpit/v2/MissionPlanIdentityBanner";
import { useMissionStatus } from "@/lib/mission/use-mission-status";
import { useState, useEffect, useRef, useMemo, useCallback, type ReactNode } from "react";
import { useTelemetryLatest } from "@/hooks/use-telemetry-latest";
import { useDroneManager } from "@/stores/drone-manager";
import { Pause, Play, Ruler } from "lucide-react";
import { useDefaultCenter } from "@/hooks/use-default-center";
import { DEFAULT_ZOOM_UNLOCATED, VEHICLE_ZOOM } from "@/lib/map-constants";
import {
  MapContainer,
  Marker,
  useMap,
} from "react-leaflet";
import dynamic from "next/dynamic";
import { buildSkillContext, activate } from "@/lib/skills";
import { MeasureToolManager } from "@/components/map/MeasureToolManager";
import { FleetPluginSlot } from "@/components/plugins/FleetPluginSlot";
import { MissionRouteOverlay } from "@/components/flight/MissionRouteOverlay";
import { RouteRoundOverlay } from "@/components/flight/RouteRoundOverlay";
import { MoversOverlay } from "@/components/flight/MoversOverlay";
import { homeIcon } from "@/components/map/home-icon";
import { cn } from "@/lib/utils";
import { CoordinatesChip, FixChips, FleetLayer, MAP_CHIP, VehicleLayer, freshVehiclePosition } from "./OverviewMapLayers";
import { useTranslations } from "next-intl";

const GcsMarker = dynamic(
  () => import("@/components/map/GcsMarker").then((m) => ({ default: m.GcsMarker })),
  { ssr: false }
);
const TileLayerSwitcher = dynamic(
  () => import("@/components/map/TileLayerSwitcher").then((m) => ({ default: m.TileLayerSwitcher })),
  { ssr: false }
);
const MapContextMenu = dynamic(
  () => import("@/components/map/MapContextMenu").then((m) => ({ default: m.MapContextMenu })),
  { ssr: false }
);
const AltitudeTrail = dynamic(
  () => import("@/components/map/AltitudeTrail").then((m) => ({ default: m.AltitudeTrail })),
  { ssr: false }
);
const EditableGeofenceOverlay = dynamic(
  () => import("@/components/map/EditableGeofenceOverlay").then((m) => ({ default: m.EditableGeofenceOverlay })),
  { ssr: false }
);
const PlannedVsActualOverlay = dynamic(
  () => import("@/components/logs/PlannedVsActualOverlay").then((m) => ({ default: m.PlannedVsActualOverlay })),
  { ssr: false }
);
const LocateControl = dynamic(
  () => import("@/components/map/LocateControl").then((m) => ({ default: m.LocateControl })),
  { ssr: false }
);
const PoiMarkerOverlay = dynamic(
  () => import("@/components/map/PoiMarkerOverlay").then((m) => ({ default: m.PoiMarkerOverlay })),
  { ssr: false }
);
const MissionExecutionOverlay = dynamic(
  () => import("@/components/flight/MissionExecutionOverlay").then((m) => ({ default: m.MissionExecutionOverlay })),
  { ssr: false }
);
const GuidedConfirmDialog = dynamic(
  () => import("@/components/flight/GuidedConfirmDialog").then((m) => ({ default: m.GuidedConfirmDialog })),
  { ssr: false }
);
const GuidedTargetOverlay = dynamic(
  () => import("@/components/flight/GuidedTargetOverlay").then((m) => ({ default: m.GuidedTargetOverlay })),
  { ssr: false }
);
const GuidanceSettingsMenu = dynamic(
  () => import("@/components/shared/GuidanceSettingsMenu").then((m) => ({ default: m.GuidanceSettingsMenu })),
  { ssr: false }
);

const TOGGLE = "flex min-h-7 items-center gap-1.5 rounded px-2 transition-colors hover:text-text-primary";
const TOGGLE_ON = "bg-accent-primary/15 text-accent-primary hover:text-accent-primary";

/** Tells Leaflet to recalculate its size when the container resizes. */
function MapResizer() {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);

  return null;
}

/**
 * The shared flight map. In `compact` mode (the cockpit minimap) it strips ALL
 * of its floating chrome — the GPS badge, the guidance settings menu, the
 * recenter control, the mission WP/ETA readout, the basemap switcher, the
 * Pause button, the measure/plan/follow cluster and the coordinates readout —
 * leaving only the map imagery + drone marker + path, auto-follows the drone,
 * and goes non-interactive, so it reads as a clean game-like minimap. The full
 * map (default `compact=false`) keeps every control, laid out in one top and
 * one bottom row over the map, so none covers another at any pane width; the
 * switcher and the locate button are Leaflet children drawn into those rows.
 *
 * `pluginOverlay` mounts the extension `map.overlay` slot over the map (the
 * same non-interactive layer the planner map carries), so an installed
 * extension's map layer shows in the cockpit minimap too. `children` are
 * extra Leaflet layers rendered inside the map (the minimap's follow target).
 */
export function OverviewMap({
  compact = false,
  pluginOverlay = false,
  children,
}: { compact?: boolean; pluginOverlay?: boolean; children?: ReactNode } = {}) {
  const [follow, setFollow] = useState(true);
  const [showPlannedPath, setShowPlannedPath] = useState(false);
  const [measureActive, setMeasureActive] = useState(false);
  const [basemapSlot, setBasemapSlot] = useState<HTMLElement | null>(null);
  const [locateSlot, setLocateSlot] = useState<HTMLElement | null>(null);
  const t = useTranslations("flightMap");
  const mapReadyRef = useRef(false);

  // Mission pause/resume state
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  // mission state, never inferred from flight-mode names.
  const missionState = useMissionStatus(selectedDroneId)?.state ?? null;
  const isAutoMode = missionState === "active";
  const showMissionControls = missionState === "active" || missionState === "paused";

  // HOME_POSITION is latched state (sent rarely, changes only on arm or
  // set-home), so it is read without an age gate; the ring is cleared on
  // selection change and disconnect. The FC's own home is the point RTL
  // returns to, and is hidden until one arrives: the oldest trail point is not
  // home, it walks along the track once the trail ring fills and restarts
  // wherever this GCS first saw the drone.
  const home = useTelemetryLatest("homePosition");
  const homeLat = home?.lat;
  const homeLon = home?.lon;
  const homePos = useMemo<[number, number] | null>(
    () => (homeLat !== undefined && homeLon !== undefined ? [homeLat, homeLon] : null),
    [homeLat, homeLon],
  );

  // Where the map opens. The follower moves it from there, so the map tree
  // does not render again for every position.
  const [openedAt] = useState(freshVehiclePosition);
  const defaultCenter = useDefaultCenter();
  const handleMeasureComplete = useCallback(() => {
    setMeasureActive(false);
  }, []);

  return (
    <div className="relative w-full h-full border border-border-default overflow-hidden bg-bg-secondary isolate">
      <MapContainer
        center={openedAt ?? defaultCenter.center}
        zoom={openedAt ? VEHICLE_ZOOM : defaultCenter.located ? 15 : DEFAULT_ZOOM_UNLOCATED}
        className="w-full h-full"
        zoomControl={false}
        dragging={!compact}
        scrollWheelZoom={!compact}
        doubleClickZoom={!compact}
        touchZoom={!compact}
        boxZoom={!compact}
        keyboard={!compact}
        style={{ background: "var(--alt-bg-secondary)" }}
        whenReady={() => { mapReadyRef.current = true; }}
      >
        <TileLayerSwitcher showControls={!compact} controlSlot={basemapSlot} />

        <MapResizer />
        <MapContextMenu />

        {/* Altitude-coded trail (falls back to blue when no alt data) */}
        <AltitudeTrail />

        {/* Interactive geofence editing */}
        <EditableGeofenceOverlay />

        {/* The mission the aircraft is flying + the waypoint it is heading to */}
        <MissionRouteOverlay />

        {/* The pilot's way round an obstacle: a mission detour or a routed return */}
        <RouteRoundOverlay />

        {/* The moving obstacles the pilot tracks: people, vehicles, things seen moving */}
        <MoversOverlay />

        {/* Planned vs actual path comparison */}
        {showPlannedPath && <PlannedVsActualOverlay />}

        {/* Home marker -- SVG icon */}
        {homePos && (
          <Marker position={homePos} icon={homeIcon} interactive={false} />
        )}

        <VehicleLayer follow={compact || follow} />
        <FleetLayer labels={!compact} />

        {/* Measurement tool */}
        <MeasureToolManager active={measureActive} onComplete={handleMeasureComplete} />

        <PoiMarkerOverlay />
        <GcsMarker />
        {children}
        {!compact && <LocateControl controlSlot={locateSlot} />}
      </MapContainer>

      {pluginOverlay && (
        <div
          data-map-layer="plugin-map-overlay"
          className="absolute inset-0 z-[900] pointer-events-none"
        >
          <FleetPluginSlot
            name="map.overlay"
            className="absolute inset-0"
            iframeClassName="absolute inset-0 w-full h-full border-0"
          />
        </div>
      )}

      {/* The Fly Here confirm (interactive map only) */}
      {!compact && <GuidedConfirmDialog />}

      {!compact && (
        <div className="pointer-events-none absolute inset-0 z-[1000] @container" data-testid="map-controls">
          {/* Top: what the map shows on the left, the mission in the middle,
              what acts on it on the right. A narrow pane gives the mission a
              row of its own above the other two. */}
          <div className="absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-2 @[820px]:grid @[820px]:grid-cols-[1fr_auto_1fr]">
            <div className="order-2 flex min-w-0 flex-col items-start gap-1.5 @[820px]:order-1">
              <FixChips />
              <GuidanceSettingsMenu placement="inline" />
            </div>

            <div className="order-1 flex w-full flex-col items-center gap-1.5 @[820px]:order-2 @[820px]:w-auto">
              <MissionExecutionOverlay />
              {selectedDroneId && <MissionPlanIdentityBanner droneId={selectedDroneId} className={MAP_CHIP} />}
            </div>

            <div className="order-3 flex flex-col items-end gap-1.5">
              {showMissionControls && (
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedDroneId) return;
                    // Through the dispatcher, like every other flight action:
                    // the mode label only moves when the vehicle's does.
                    void activate(isAutoMode ? "pause" : "resume", buildSkillContext(selectedDroneId));
                  }}
                  className={cn(
                    MAP_CHIP,
                    "flex min-h-8 items-center gap-1.5 px-2.5 text-xs font-medium transition-colors hover:bg-bg-tertiary",
                    isAutoMode ? "text-status-warning" : "text-status-success",
                  )}
                >
                  {isAutoMode ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                  {isAutoMode ? t("pause") : t("resume")}
                </button>
              )}
              <div ref={setBasemapSlot} />
              <GuidedTargetOverlay />
            </div>
          </div>

          {/* Bottom, above Leaflet's attribution line. */}
          <div className="absolute inset-x-2 bottom-6 flex flex-wrap items-end justify-between gap-2">
            <CoordinatesChip />
            <div className={cn(MAP_CHIP, "flex items-center gap-0.5 p-0.5")}>
              <div ref={setLocateSlot} className="flex" />
              <button
                type="button"
                aria-pressed={measureActive}
                onClick={() => setMeasureActive((v) => !v)}
                className={cn(TOGGLE, measureActive && TOGGLE_ON)}
                title={t("measureHint")}
              >
                <Ruler size={12} aria-hidden="true" />
                {t("measure")}
              </button>
              <button
                type="button"
                aria-pressed={showPlannedPath}
                onClick={() => setShowPlannedPath((v) => !v)}
                className={cn(TOGGLE, showPlannedPath && TOGGLE_ON)}
                title={t("planHint")}
              >
                {t("plan")}
              </button>
              <button
                type="button"
                aria-pressed={follow}
                onClick={() => setFollow((f) => !f)}
                className={cn(TOGGLE, follow && TOGGLE_ON)}
                title={t("followHint")}
              >
                {t("follow")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
