/**
 * @module fc/osd/use-osd-readings
 * @description What ArduPilot's display elements would show now. An element
 * whose reading is missing or old is left out, and its name stands instead.
 * @license GPL-3.0-only
 */

import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { knownRemainingPct } from "@/lib/battery";

export function useOsdReadings(): Readonly<Record<string, string | undefined>> {
  const speeds = useFreshTelemetry("vfr");
  const battery = useFreshTelemetry("battery");
  const gps = useFreshTelemetry("gps");
  const position = useFreshTelemetry("position");
  const attitude = useFreshTelemetry("attitude");
  const amps = battery?.current;
  const left = knownRemainingPct(battery?.remaining);
  const heading = position?.heading?.toFixed(0);
  return {
    ALTITUDE: position?.relativeAlt === undefined ? undefined : `${position.relativeAlt.toFixed(0)}m`,
    BAT_VOLT: battery && `${battery.voltage.toFixed(1)}V`,
    CURRENT: amps === undefined ? undefined : `${amps.toFixed(1)}A`,
    POWER: battery && amps !== undefined ? `${(battery.voltage * amps).toFixed(0)}W` : undefined,
    BATTBAR: left === null ? undefined : `${left}%`,
    BATUSED: battery?.consumed === undefined ? undefined : `${battery.consumed.toFixed(0)}mAh`,
    SATS: gps?.satellites === undefined ? undefined : `${gps.satellites}sat`,
    GSPEED: speeds?.groundspeed === undefined ? undefined : `${speeds.groundspeed.toFixed(1)}m/s`,
    ASPEED: speeds?.airspeed === undefined ? undefined : `${speeds.airspeed.toFixed(1)}m/s`,
    VSPEED: speeds && `${speeds.climb.toFixed(1)}m/s`,
    THROTTLE: speeds?.throttle === undefined ? undefined : `${speeds.throttle}%`,
    HEADING: heading && `${heading}°`,
    COMPASS: heading && `${heading}°`,
    ROLL: attitude && `${attitude.roll.toFixed(0)}°`,
    PITCH: attitude && `${attitude.pitch.toFixed(0)}°`,
  };
}
