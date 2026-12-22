/**
 * @module site-weather-store
 * @description The last weather report the planner's Site tab showed, with the
 * place and time it was read for, so the pattern editor and the energy
 * estimate can default to the forecast without a second fetch. In memory only.
 * Read it through `useSiteForecast`, which drops a report for another site or
 * an old one.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import type { WeatherReport } from "@/lib/weather/open-meteo";

/** A report older than this no longer describes the site's weather. */
export const WEATHER_STALE_MS = 60 * 60_000;

export interface SiteWeather {
  report: WeatherReport;
  lat: number;
  lon: number;
  /** When it was observed, else fetched (epoch ms). */
  at: number;
}

interface SiteWeatherState {
  weather: SiteWeather | null;
  setWeather: (weather: SiteWeather) => void;
}

export const useSiteWeatherStore = create<SiteWeatherState>()((set) => ({
  weather: null,
  setWeather: (weather) => set({ weather }),
}));
