"use client";

/**
 * Conditions card — daylight, sun, moon and the nearest METAR at takeoff.
 *
 * @module components/history/detail/tabs/overview/ConditionsCard
 */

import { useTranslations } from "next-intl";
import { Cloud, Moon, Sun } from "lucide-react";
import { StatRow, type StatTone } from "@/components/ui/stat";
import { useUnitFormat } from "@/hooks/use-unit-format";
import type { SunMoonSnapshot, WeatherSnapshot } from "@/lib/types";

function fmtHhMm(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

const PHASE_KEYS = {
  day: "phaseDay",
  civil_twilight: "phaseCivilTwilight",
  nautical_twilight: "phaseNauticalTwilight",
  astronomical_twilight: "phaseAstronomicalTwilight",
  night: "phaseNight",
} as const satisfies Record<SunMoonSnapshot["daylightPhase"], string>;

const CATEGORY_TONE: Record<string, StatTone> = {
  VFR: "success",
  MVFR: "accent",
  IFR: "warning",
  LIFR: "error",
};

export function ConditionsCard({
  sunMoon,
  weather,
}: {
  sunMoon?: SunMoonSnapshot;
  weather?: WeatherSnapshot;
}) {
  return (
    <>
      {sunMoon && <SunMoonSection sunMoon={sunMoon} />}
      {weather && <WeatherSection weather={weather} />}
    </>
  );
}

function SunMoonSection({ sunMoon }: { sunMoon: SunMoonSnapshot }) {
  const t = useTranslations("history.conditionsCard");
  const tHistory = useTranslations("history");
  const night = sunMoon.daylightPhase === "night";
  return (
    <>
      <StatRow
        text
        icon={night ? Moon : Sun}
        label={tHistory("daylightPhase")}
        value={[tHistory(PHASE_KEYS[sunMoon.daylightPhase]), sunMoon.inGoldenHour && t("goldenHour")]
          .filter(Boolean)
          .join(" · ")}
      />
      <StatRow
        label={t("sunriseSunset")}
        value={`${fmtHhMm(sunMoon.sunriseIso) ?? "—"} / ${fmtHhMm(sunMoon.sunsetIso) ?? "—"}`}
      />
      <StatRow
        label={t("sun")}
        value={t("altAz", { alt: sunMoon.sunAltitudeDeg.toFixed(1), az: sunMoon.sunAzimuthDeg.toFixed(0) })}
      />
      <StatRow
        label={t("moon")}
        value={t("altAz", { alt: sunMoon.moonAltitudeDeg.toFixed(1), az: sunMoon.moonAzimuthDeg.toFixed(0) })}
        hint={`${sunMoon.moonPhaseLabel} · ${Math.round(sunMoon.moonIllumination * 100)}%`}
      />
    </>
  );
}

/**
 * METAR wind as shown on the card: "—" when the report has no wind, `calm`
 * for 0 kt, "VRB" when the speed comes without a direction (a variable wind),
 * else "270° @ 12 kt G20".
 */
export function formatWind(
  weather: Pick<WeatherSnapshot, "windDirDeg" | "windKts" | "gustKts">,
  calm: string,
): string {
  if (weather.windKts === undefined) return "—";
  if (weather.windKts === 0) return calm;
  const dir = weather.windDirDeg === undefined ? "VRB" : `${weather.windDirDeg}°`;
  const gust = weather.gustKts && weather.gustKts > 0 ? ` G${weather.gustKts}` : "";
  return `${dir} @ ${weather.windKts} kt${gust}`;
}

function WeatherSection({ weather }: { weather: WeatherSnapshot }) {
  const t = useTranslations("history.conditionsCard");
  const tHistory = useTranslations("history");
  const fmt = useUnitFormat();
  const station = [
    weather.stationName,
    weather.stationDistanceKm !== undefined && fmt.distance(weather.stationDistanceKm * 1000),
  ].filter(Boolean).join(" · ");

  return (
    <>
      <StatRow
        icon={Cloud}
        label={weather.stationIcao}
        value={weather.flightCategory}
        tone={weather.flightCategory ? CATEGORY_TONE[weather.flightCategory] : undefined}
        hint={station}
      />
      {weather.tempC !== undefined && (
        <StatRow label={t("tempDew")} value={`${weather.tempC.toFixed(0)} / ${weather.dewPointC?.toFixed(0) ?? "—"} °C`} />
      )}
      <StatRow label={t("wind")} value={formatWind(weather, tHistory("weatherCalm"))} />
      {weather.visibilityMi !== undefined && <StatRow label={t("visibility")} value={`${weather.visibilityMi} mi`} />}
      {weather.ceilingFtAgl !== undefined && <StatRow label={t("ceiling")} value={`${weather.ceilingFtAgl} ft`} />}
      {weather.altimeterHpa !== undefined && (
        <StatRow label={t("altimeter")} value={`${weather.altimeterHpa.toFixed(0)} hPa`} />
      )}
      {weather.rawMetar && (
        <p className="mt-1 font-mono text-2xs leading-relaxed break-all text-text-tertiary">{weather.rawMetar}</p>
      )}
    </>
  );
}
