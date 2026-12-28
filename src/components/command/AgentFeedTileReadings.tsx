"use client";

/**
 * @module AgentFeedTileReadings
 * @description The figures over a wall tile's picture that move every second,
 * apart from the tile so they render alone: what the picture costs and how old
 * it is, and the flight, radio or host readings a wide tile has room for.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { NO_VALUE } from "@/components/ui/stat";
import type { CommandAgentSummary } from "@/hooks/use-command-agent-fleet";
import { isTimestampFresh } from "@/hooks/use-telemetry-freshness";
import { asFlightMode } from "@/lib/flight-mode";
import { HEARTBEAT_FRESH_MS } from "@/lib/hud-readings";
import type { EffProfile } from "@/lib/nodes/node-profile";
import { reading } from "@/lib/reading";
import { freshOnly } from "@/lib/telemetry/freshness";
import { memberOf } from "@/stores/ground-station/fleet-members-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { FC_PROFILES, formatFrameAge, formatKbps, TIER_LABEL } from "./agent-feed-tile-format";
import { useTickDerived } from "./video-wall/use-tick-derived";
import { useWallPlaybackStore } from "./video-wall/wall-playback-store";

const sameTexts = (a: readonly (string | null)[], b: readonly (string | null)[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** Tier, rate and frame age of the picture that plays; a wide tile also names
 * the decoder. */
export function StreamReadout({ deviceId, station }: { deviceId: string; station: boolean }) {
  const t = useTranslations("commandFleet");
  const [tier, rate, age, decoder] = useTickDerived(() => {
    const stats = useWallPlaybackStore.getState().statsByDevice[deviceId];
    const member = station ? (memberOf(deviceId)?.member ?? null) : null;
    const kbps = stats?.kbps ?? (member?.tier === "main" ? member.video.main_kbps : member?.video.grid_kbps) ?? null;
    const frameAge = member?.video.last_frame_age_ms ?? null;
    return [
      member ? TIER_LABEL[member.tier] : null,
      kbps === null ? null : formatKbps(kbps),
      frameAge === null ? null : formatFrameAge(frameAge),
      stats && stats.decoder !== "unknown" ? stats.decoder : null,
    ];
  }, sameTexts);
  return (
    <p className="flex items-center gap-2 rounded-sm bg-scrim/55 px-1.5 py-0.5 text-2xs text-on-media/80 tabular-nums">
      {station && <span title={t("pictureSize")}>{tier ?? NO_VALUE}</span>}
      <span title={t("bitrate")}>
        {rate ?? NO_VALUE}
      </span>
      {station && <span title={t("frameAge")}>{age ?? NO_VALUE}</span>}
      {decoder && (
        <span className="hidden @min-[420px]:inline">
          {t(decoder === "hardware" ? "decodingHardware" : "decodingSoftware")}
        </span>
      )}
    </p>
  );
}

type Reading = readonly [key: string, value: string | null];

interface SessionReadings {
  mode: string | null;
  altitudeRel: number | null;
  gpsSatellites: number | null;
}

/** What the drone itself says over its flight-controller session, as its own
 * page shows it: each reading only while it is fresh. */
function sessionReadings(nodeId: string): SessionReadings {
  const fc = useNodeRegistryStore.getState().getEntry(nodeId)?.fc;
  const rings = fc?.managedId ? useTelemetryStore.getState().byDrone.get(fc.managedId)?.rings : undefined;
  const now = Date.now();
  const mode = isTimestampFresh(fc?.lastHeartbeat, HEARTBEAT_FRESH_MS) ? asFlightMode(fc?.flightMode) : null;
  return {
    mode: mode === "UNKNOWN" ? null : mode,
    altitudeRel: freshOnly(rings?.position.latest(), now)?.relativeAlt ?? null,
    gpsSatellites: freshOnly(rings?.gps.latest(), now)?.satellites ?? null,
  };
}

function readingsFor(agent: CommandAgentSummary, profile: EffProfile): Reading[] {
  const { telemetry, system, radio } = agent;
  if (FC_PROFILES[profile]) {
    const session = sessionReadings(agent.identity.id);
    // A drone behind a ground station reports only its armed state and battery
    // there; the rest is known from its session alone.
    return [
      ["mode", session.mode ?? telemetry.mode],
      ["alt", reading(session.altitudeRel ?? telemetry.altitudeRel, "m")],
      ["gps", reading(session.gpsSatellites ?? telemetry.gpsSatellites)],
    ];
  }
  if (profile === "ground-station") {
    return [
      ["rssi", reading(radio?.rssiDbm, "dBm")],
      ["snr", reading(radio?.snrDb, "dB")],
      ["loss", reading(radio?.lossPercent, "%", 1)],
      ["link", radio?.bitrateKbps == null ? null : reading(radio.bitrateKbps / 1000, "Mbps", 1)],
    ];
  }
  return [
    ["disk", reading(system.diskPercent, "%")],
    ["temp", reading(system.temperature, "°C")],
  ];
}

/** The readings that matter most for the node's kind. Battery is on the name
 * strip; a host's CPU and memory are its picture. */
export function TileReadings({
  readAgent,
  profile,
}: {
  /** Reads the node as it is now; must be stable. */
  readAgent: () => CommandAgentSummary | null;
  profile: EffProfile;
}) {
  const t = useTranslations("commandFleet");
  const readings = useTickDerived<Reading[]>(
    () => {
      const agent = readAgent();
      return agent ? readingsFor(agent, profile) : [];
    },
    (a, b) => a.length === b.length && a.every(([key, value], i) => key === b[i][0] && value === b[i][1]),
  );
  return (
    <dl
      data-testid="agent-feed-stats"
      className="absolute bottom-9 left-2 z-20 hidden max-w-[40%] flex-col gap-0.5 rounded-sm bg-scrim/55 px-1.5 py-1 text-2xs @min-[420px]:flex"
    >
      {readings.map(([key, value]) => (
        <div key={key} className="flex justify-between gap-3">
          <dt className="truncate text-on-media/70">{t(key)}</dt>
          <dd className="shrink-0 text-on-media tabular-nums">{value ?? NO_VALUE}</dd>
        </div>
      ))}
    </dl>
  );
}
