/**
 * What the network adds to a flight record: weather and place names. Every
 * lookup runs on its own, never blocks arm or disarm, never throws, and
 * patches the record only while it still exists.
 *
 * @module flight-lifecycle/enrichment
 * @license GPL-3.0-only
 */

import { useHistoryStore } from "@/stores/history-store";
import { getWeatherSnapshot } from "../environment/weather-provider";
import { reverseGeocode } from "../geocoding/reverse";
import type { FlightRecord } from "../types";

export interface GeoPoint {
  lat: number;
  lon: number;
}

/** Patch a record and store it; a record deleted meanwhile stays deleted. */
export function patchRecord(recordId: string, patch: Partial<FlightRecord>): void {
  const store = useHistoryStore.getState();
  if (!store.records.some((r) => r.id === recordId)) return;
  store.updateRecord(recordId, patch);
  void store.persistToIDB();
}

/** METAR from the nearest reporting station. */
export function addWeather(recordId: string, at: GeoPoint, flightStart: number): void {
  void getWeatherSnapshot(at.lat, at.lon, flightStart).then((weather) => {
    if (weather) patchRecord(recordId, { weatherSnapshot: weather });
  });
}

/** The takeoff place's name. */
export function addTakeoffPlace(recordId: string, at: GeoPoint): void {
  void reverseGeocode(at.lat, at.lon).then((place) => {
    if (!place) return;
    patchRecord(recordId, {
      takeoffPlaceName: place.placeName,
      country: place.country,
      region: place.region,
      locality: place.locality,
    });
  });
}

/** The landing place's name, for a flight that ended somewhere else. */
export function addLandingPlace(recordId: string, at: GeoPoint): void {
  void reverseGeocode(at.lat, at.lon).then((place) => {
    if (place) patchRecord(recordId, { landingPlaceName: place.placeName });
  });
}
