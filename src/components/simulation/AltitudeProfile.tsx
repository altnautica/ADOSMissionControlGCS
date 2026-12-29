/**
 * @module AltitudeProfile
 * @description SVG-based mini altitude chart for the simulation panel.
 * Shows the flown profile (height above home against horizontal distance,
 * from the flight plan's segments, takeoff climb and return legs included)
 * and a moving position indicator driven by playback elapsed time.
 * @license GPL-3.0-only
 */

"use client";

import { useMemo } from "react";
import type { Waypoint } from "@/lib/types";
import type { FlightPlan } from "@/lib/simulation-utils";
import { altitudeRange, linearScale } from "@/lib/altitude-profile";
import { useThrottledElapsed } from "@/hooks/use-throttled-elapsed";
import { usePlannerStore } from "@/stores/planner-store";
import { formatAltitudeWithDatum } from "@/lib/mission/altitude-frame";
import { CHART_LABEL, SERIES_COLORS } from "@/lib/theme/chart-palette";
import { formatAltitude, formatDistance } from "@/lib/units/format";
import { useSettingsStore } from "@/stores/settings-store";

interface AltitudeProfileProps {
  waypoints: Waypoint[];
  flightPlan: FlightPlan;
}

/** Drawn at the panel's own width, so a label's size is its size on screen. */
const CHART_WIDTH = 296;
const CHART_HEIGHT = 96;
/** Holds a label of seven characters ("-1234 m", "-450 ft"). */
const PAD_LEFT = 54;
const PAD_RIGHT = 4;
const PAD_TOP = 6;
const PAD_BOTTOM = 18;
const LABEL_CLASS = "fill-text-tertiary font-mono text-2xs";

export function AltitudeProfile({ waypoints, flightPlan }: AltitudeProfileProps) {
  const elapsed = useThrottledElapsed();
  // The frame the upload gives a frameless waypoint, so the tooltip names the
  // datum each altitude is measured from.
  const defaultFrame = usePlannerStore((s) => s.defaultFrame);
  const units = useSettingsStore((s) => s.units);

  // Horizontal distance flown before each segment (one more entry than segments).
  const cumulativeDistances = useMemo(() => {
    const dists = [0];
    for (const seg of flightPlan.segments) {
      dists.push(dists[dists.length - 1] + seg.distance);
    }
    return dists;
  }, [flightPlan]);

  // Altitude range with padding, over the heights actually flown.
  const { minAlt, maxAlt } = useMemo(
    () => altitudeRange(flightPlan.segments.flatMap((s) => [s.from.alt, s.to.alt])),
    [flightPlan],
  );

  // Where each waypoint is first reached along the profile.
  const waypointMarks = useMemo(() => {
    const marks: Array<{ index: number; dist: number; alt: number }> = [];
    const seen = new Set<number>();
    flightPlan.segments.forEach((seg, k) => {
      if (seen.has(seg.toIndex) || seg.kind === "hold") return;
      seen.add(seg.toIndex);
      marks.push({ index: seg.toIndex, dist: cumulativeDistances[k + 1], alt: seg.to.alt });
    });
    return marks;
  }, [flightPlan, cumulativeDistances]);

  const totalDist = flightPlan.totalDistance;

  // Along-track distance of the drone at `elapsed`, derived from the active
  // flight-plan segment (matching the 3D interpolation). Driving the marker from
  // distance-in-the-active-segment keeps it aligned with the distance x-axis when
  // per-segment speed or hold time varies (a time fraction would desync).
  const currentDist = useMemo(() => {
    const segments = flightPlan.segments;
    if (segments.length === 0 || elapsed <= 0) return 0;

    const segmentsDuration = segments[segments.length - 1].cumulativeDuration;
    // Past the last segment: holding at (or done at) the final waypoint.
    if (elapsed >= segmentsDuration) return totalDist;

    let segIdx = 0;
    for (let i = 0; i < segments.length; i++) {
      if (elapsed <= segments[i].cumulativeDuration) {
        segIdx = i;
        break;
      }
    }

    const seg = segments[segIdx];
    const segStart = segIdx > 0 ? segments[segIdx - 1].cumulativeDuration : 0;
    const timeInSeg = elapsed - segStart;
    const holdTime = seg.holdTime;
    const base = cumulativeDistances[segIdx];

    // Still holding at the from-waypoint — the drone has not moved along the segment.
    if (timeInSeg <= holdTime) return base;

    const travelTime = timeInSeg - holdTime;
    const travelDuration = seg.duration - holdTime;
    const frac = travelDuration > 0 ? Math.min(travelTime / travelDuration, 1) : 1;
    return base + frac * seg.distance;
  }, [flightPlan.segments, elapsed, cumulativeDistances, totalDist]);

  if (waypoints.length < 2 || totalDist <= 0) return null;

  const innerW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const innerH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

  const toX = linearScale(0, totalDist, PAD_LEFT, innerW);
  const toY = linearScale(minAlt, maxAlt, PAD_TOP, innerH, true);

  // Flight path polyline points
  const segments = flightPlan.segments;
  const pathPoints = [
    `${toX(0)},${toY(segments[0]?.from.alt ?? 0)}`,
    ...segments.map((seg, k) => `${toX(cumulativeDistances[k + 1])},${toY(seg.to.alt)}`),
  ].join(" ");

  // Current position along the X axis, from the along-track distance.
  const posX = toX(currentDist);

  return (
    <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} className="w-full">
      {/* Flight path line */}
      <polyline
        points={pathPoints}
        fill="none"
        stroke={SERIES_COLORS[0]}
        strokeWidth={2}
        strokeLinejoin="round"
      />

      {/* Waypoint dots */}
      {waypointMarks.map((mark) => {
        const wp = waypoints[mark.index];
        return (
          <circle
            key={`${wp?.id ?? mark.index}-${mark.dist}`}
            cx={toX(mark.dist)}
            cy={toY(mark.alt)}
            r={2.5}
            fill={SERIES_COLORS[0]}
          >
            {wp && (
              <title>
                {`${mark.index + 1}: ${formatAltitudeWithDatum(wp.alt, wp.frame ?? defaultFrame, units)}`}
              </title>
            )}
          </circle>
        );
      })}

      {/* Current position indicator */}
      <line
        x1={posX}
        y1={PAD_TOP}
        x2={posX}
        y2={PAD_TOP + innerH}
        stroke={CHART_LABEL}
        strokeWidth={1}
        strokeDasharray="3 2"
      />

      <text x={PAD_LEFT - 6} y={PAD_TOP + 6} textAnchor="end" className={LABEL_CLASS}>
        {formatAltitude(maxAlt, units)}
      </text>
      <text x={PAD_LEFT - 6} y={PAD_TOP + innerH} textAnchor="end" className={LABEL_CLASS}>
        {formatAltitude(minAlt, units)}
      </text>
      <text x={PAD_LEFT} y={CHART_HEIGHT - 4} textAnchor="start" className={LABEL_CLASS}>0</text>
      <text x={PAD_LEFT + innerW} y={CHART_HEIGHT - 4} textAnchor="end" className={LABEL_CLASS}>
        {formatDistance(totalDist, units)}
      </text>
    </svg>
  );
}
