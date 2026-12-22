/**
 * @module hooks/use-site-forecast
 * @description The place the open plan is flown from, and the Site tab's
 * weather report while it still describes that place.
 * @license GPL-3.0-only
 */
"use client";

import { haversineDistance } from "@/lib/geo/distance";
import type { WeatherReport } from "@/lib/weather/open-meteo";
import { useClockTick } from "@/lib/agent/freshness";
import { useClockStore } from "@/stores/clock-store";
import { useMissionStore } from "@/stores/mission-store";
import { usePlannerStore } from "@/stores/planner-store";
import { useSiteWeatherStore, WEATHER_STALE_MS } from "@/stores/site-weather-store";

/** A forecast covers a grid cell of a few kilometres. */
const FORECAST_RADIUS_M = 5_000;

/**
 * The plan's site: its first waypoint, else the map centre once it has moved
 * off null island (0,0), else null.
 */
export function planSite(
  first: { lat: number; lon: number } | undefined,
  mapCenter: readonly [number, number] | null | undefined,
): { lat: number; lon: number } | null {
  if (first) return { lat: first.lat, lon: first.lon };
  if (!mapCenter || (mapCenter[0] === 0 && mapCenter[1] === 0)) return null;
  return { lat: mapCenter[0], lon: mapCenter[1] };
}

/** The Site tab's report, or null when it is old or for another place. */
export function useSiteForecast(): WeatherReport | null {
  const weather = useSiteWeatherStore((s) => s.weather);
  const first = useMissionStore((s) => s.waypoints[0]);
  const near = usePlannerStore((s) => {
    const site = planSite(first, s.mapCenter);
    return weather !== null && site !== null
      && haversineDistance(weather.lat, weather.lon, site.lat, site.lon) <= FORECAST_RADIUS_M;
  });
  useClockTick();
  const current = useClockStore((s) => weather !== null && s.now - weather.at < WEATHER_STALE_MS);
  return weather !== null && near && current ? weather.report : null;
}
