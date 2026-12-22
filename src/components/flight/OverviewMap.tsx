"use client";

import { MissionPlanIdentityBanner } from "@/components/cockpit/v2/MissionPlanIdentityBanner";
import { useMissionStatus } from "@/lib/mission/use-mission-status";
import { useState, useEffect, useRef, useMemo, useCallback, type ReactNode } from "react";
import { useFreshTelemetry, useTelemetryLatest } from "@/hooks/use-telemetry-latest";
import { knownRemainingPct } from "@/lib/battery";
import { useDroneManager } from "@/stores/drone-manager";
import { useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { useDroneMetadataStore } from "@/stores/drone-metadata-store";
import { projectByBearing, GPS_FIX_LABELS } from "@/lib/drawing/geo-utils";
import { useGuidanceLine, useGuidancePathOptions } from "./use-guidance-line";
import { Pause, Play, Ruler } from "lucide-react";
import { useDefaultCenter } from "@/hooks/use-default-center";
import { DEFAULT_ZOOM_UNLOCATED } from "@/lib/map-constants";
import {
  MapContainer,
  Marker,
  Popup,
  Polyline,
  Tooltip,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import dynamic from "next/dynamic";
import { buildSkillContext, activate } from "@/lib/skills";
import { MapFollower } from "@/components/map/MapFollower";
import { MeasureToolManager } from "@/components/map/MeasureToolManager";
import { FleetPluginSlot } from "@/components/plugins/FleetPluginSlot";
import { MissionRouteOverlay } from "@/components/flight/MissionRouteOverlay";
import { RouteRoundOverlay } from "@/components/flight/RouteRoundOverlay";
import { MoversOverlay } from "@/components/flight/MoversOverlay";
import { homeIcon } from "@/components/map/home-icon";
import { cn } from "@/lib/utils";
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

/** The surface every control floating over the map sits on. */
const MAP_CHIP =
  "pointer-events-auto rounded-md border border-border-default bg-bg-secondary/90 text-2xs text-text-secondary shadow-popover backdrop-blur-md";
const TOGGLE = "flex min-h-7 items-center gap-1.5 rounded px-2 transition-colors hover:text-text-primary";
const TOGGLE_ON = "bg-accent-primary/15 text-accent-primary hover:text-accent-primary";

// ── Drone marker colors per status ──────────────────────────

/** Marker fill per fleet status, as theme tokens (the icon is HTML, so the
 * colour is applied through a style attribute and resolves per theme). */
const STATUS_COLORS: Record<string, string> = {
  online: "var(--alt-status-success)",
  in_mission: "var(--alt-accent-primary)",
  idle: "var(--alt-text-secondary)",
  returning: "var(--alt-status-warning)",
  maintenance: "var(--alt-status-error)",
  offline: "var(--alt-text-tertiary)",
};
const STATUS_COLOR_UNKNOWN = STATUS_COLORS.idle;
const SELECTED_DRONE_COLOR = "var(--gcs-hud-green)";

/** Heading step the marker icons are cached at; finer turns are not visible. */
const ICON_HEADING_STEP_DEG = 5;
const droneIconCache = new Map<string, L.DivIcon>();

/**
 * SVG arrow icon for a drone marker, rotated by heading. Cached per heading
 * step, colour and size: a new icon object makes react-leaflet rebuild the
 * marker's DOM, which at telemetry rate across a fleet is the whole cost.
 * `color` is any CSS colour, including a `var(--token)`.
 */
function droneIcon(heading: number, color: string, size: number): L.DivIcon {
  const step = Math.round(heading / ICON_HEADING_STEP_DEG) * ICON_HEADING_STEP_DEG;
  const bucket = ((step % 360) + 360) % 360;
  const key = `${bucket}|${color}|${size}`;
  let icon = droneIconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: "",
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="transform:rotate(${bucket}deg)">
      <polygon points="12,2 20,20 12,16 4,20" style="fill:${color};stroke:${color}" fill-opacity="0.9" stroke-width="1"/>
    </svg>`,
    });
    droneIconCache.set(key, icon);
  }
  return icon;
}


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

  // Position, GPS and navigation output only while fresh: the rings keep the
  // last sample after the link dies, and a frozen fix must not read as live.
  const pos = useFreshTelemetry("position");
  const gps = useFreshTelemetry("gps");
  const nav = useFreshTelemetry("navController");
  // Something was received but none of it is current: the link went quiet.
  const lastPos = useTelemetryLatest("position");
  const positionStale = pos === undefined && lastPos !== undefined;
  // HOME_POSITION is latched state (sent rarely, changes only on arm or
  // set-home), so it is read without an age gate; the ring is cleared on
  // selection change and disconnect.
  const home = useTelemetryLatest("homePosition");

  // Guidance line settings
  const hdgGuide = useGuidanceLine("hdg");
  const trackWpGuide = useGuidanceLine("trackWp");
  const tgtHdgGuide = useGuidanceLine("tgtHdg");
  const hdgPathOptions = useGuidancePathOptions(hdgGuide);
  const trackWpPathOptions = useGuidancePathOptions(trackWpGuide);
  const tgtHdgPathOptions = useGuidancePathOptions(tgtHdgGuide);

  // Fleet drones for multi-drone markers
  const fleetDrones = useFleetDrones();
  const profiles = useDroneMetadataStore((s) => s.profiles);

  const lat = pos && pos.lat !== 0 && pos.lon !== 0 ? pos.lat : null;
  const lon = lat !== null && pos ? pos.lon : null;
  // One tuple per actual move, so the follower and the marker see a stable
  // reference while the drone holds still.
  const dronePos = useMemo<[number, number] | null>(
    () => (lat !== null && lon !== null ? [lat, lon] : null),
    [lat, lon],
  );

  const heading = pos?.heading ?? 0;
  const headingDeg = Math.round(heading);
  const selectedIcon = useMemo(() => droneIcon(headingDeg, SELECTED_DRONE_COLOR, 24), [headingDeg]);

  // The FC's own home, the point RTL returns to. Hidden until one arrives: the
  // oldest trail point is not home, it walks along the track once the trail
  // ring fills and restarts wherever this GCS first saw the drone.
  const homeLat = home?.lat;
  const homeLon = home?.lon;
  const homePos = useMemo<[number, number] | null>(
    () => (homeLat !== undefined && homeLon !== undefined ? [homeLat, homeLon] : null),
    [homeLat, homeLon],
  );

  const defaultCenter = useDefaultCenter();
  const hasGps = dronePos !== null;

  const handleMeasureComplete = useCallback(() => {
    setMeasureActive(false);
  }, []);

  // GPS status display: unknown until a fresh GPS report says otherwise.
  const fixType = gps?.fixType;
  const satellites = gps?.satellites;
  const fixLabel = fixType === undefined ? "--" : (GPS_FIX_LABELS[fixType] ?? t("fixType", { type: fixType }));
  const fixColor =
    fixType === undefined
      ? "text-text-tertiary"
      : fixType >= 3
        ? "text-status-success"
        : fixType >= 2
          ? "text-status-warning"
          : "text-status-error";

  // Guidance vector endpoints
  const hdgLength = hdgGuide.length;
  const hdgLine = useMemo(() => {
    if (!dronePos) return null;
    const end = projectByBearing(dronePos[0], dronePos[1], heading, hdgLength);
    return [dronePos, end] as [[number, number], [number, number]];
  }, [dronePos, heading, hdgLength]);

  const trackWpLength = trackWpGuide.length;
  const trackWpLine = useMemo(() => {
    if (!dronePos || !nav) return null;
    const end = projectByBearing(dronePos[0], dronePos[1], nav.targetBearing, trackWpLength);
    return [dronePos, end] as [[number, number], [number, number]];
  }, [dronePos, nav, trackWpLength]);

  const tgtHdgLength = tgtHdgGuide.length;
  const tgtHdgLine = useMemo(() => {
    if (!dronePos || !nav) return null;
    const end = projectByBearing(dronePos[0], dronePos[1], nav.navBearing, tgtHdgLength);
    return [dronePos, end] as [[number, number], [number, number]];
  }, [dronePos, nav, tgtHdgLength]);

  // Other fleet drones (exclude the selected one to avoid double-render)
  const otherDrones = useMemo(
    () => fleetDrones.filter((d) => d.id !== selectedDroneId && d.position && d.position.lat !== 0),
    [fleetDrones, selectedDroneId]
  );

  return (
    <div className="relative w-full h-full border border-border-default overflow-hidden bg-bg-secondary isolate">
      <MapContainer
        center={dronePos ?? defaultCenter.center}
        zoom={dronePos ? 17 : defaultCenter.located ? 15 : DEFAULT_ZOOM_UNLOCATED}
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
        <MapFollower position={dronePos} follow={compact ? true : follow} />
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

        {/* Guidance vector polylines */}
        {hdgGuide.enabled && hdgLine && (
          <Polyline positions={hdgLine} pathOptions={hdgPathOptions} />
        )}
        {trackWpGuide.enabled && trackWpLine && (
          <Polyline positions={trackWpLine} pathOptions={trackWpPathOptions} />
        )}
        {tgtHdgGuide.enabled && tgtHdgLine && (
          <Polyline positions={tgtHdgLine} pathOptions={tgtHdgPathOptions} />
        )}

        {/* Selected drone marker (primary, larger) */}
        {dronePos && (
          <Marker position={dronePos} icon={selectedIcon} />
        )}

        {/* Other fleet drone markers (smaller, status-colored) */}
        {otherDrones.map((drone) => {
          if (!drone.position) return null;
          const dColor = STATUS_COLORS[drone.status] ?? STATUS_COLOR_UNKNOWN;
          const icon = droneIcon(drone.position.heading ?? 0, dColor, 18);
          const remaining = knownRemainingPct(drone.battery?.remaining);
          const displayName = profiles[drone.id]?.displayName ?? drone.name;
          return (
            <Marker
              key={drone.id}
              position={[drone.position.lat, drone.position.lon]}
              icon={icon}
            >
              {/* Its name on the map: another aircraft close by must not read
                  as a second marker of the selected one. */}
              {!compact && (
                <Tooltip permanent direction="bottom" offset={[0, 8]} className="map-label">
                  {displayName}
                </Tooltip>
              )}
              <Popup>
                <div
                  className="text-xs"
                  style={{
                    color: "var(--alt-text-primary)",
                    background: "var(--alt-bg-secondary)",
                    padding: "4px 8px",
                    margin: "-8px -12px",
                  }}
                >
                  <strong>{displayName}</strong>
                  <br />
                  {drone.status}
                  {remaining !== null && ` | ${Math.round(remaining)}%`}
                </div>
              </Popup>
            </Marker>
          );
        })}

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
              <span className={cn(MAP_CHIP, "px-2 py-1 font-medium tabular-nums", fixColor)}>
                {t("gps", { fix: fixLabel, count: satellites ?? "--" })}
              </span>
              {/* No live position: a notice under the GPS badge, never over the
                  centre of the map, which stays clear for the drone and the route. */}
              {!hasGps && (
                <span className={cn(MAP_CHIP, "px-2 py-1 font-semibold")} data-testid="map-no-position">
                  {positionStale ? t("positionStale") : t("noFix")}
                </span>
              )}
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
            {dronePos ? (
              <span className={cn(MAP_CHIP, "px-2 py-1 tabular-nums")} data-testid="map-coordinates">
                {dronePos[0].toFixed(6)}, {dronePos[1].toFixed(6)}
              </span>
            ) : (
              <span />
            )}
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
