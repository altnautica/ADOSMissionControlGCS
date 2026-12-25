"use client";

/**
 * @module AgentFeedTile
 * @description One node on the fleet grid. Every profile has the same three
 * zones, so tiles match in height: a 16:9 picture, the name, and four readings.
 * The picture is live video when the node has it, else the flight controller's
 * attitude or the host's load.
 * @license GPL-3.0-only
 */

import { useCallback, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { Stat, type StatTone } from "@/components/ui/stat";
import { formatCommandAge, type CommandAgentSummary } from "@/hooks/use-command-agent-fleet";
import { useAgentVideoSession } from "@/hooks/use-agent-video-session";
import { usePairedWhepKey } from "@/hooks/use-whep-key";
import { useBatteryBand, type BatteryBand } from "@/lib/battery-bands";
import type { EffProfile } from "@/lib/nodes/node-profile";
import { reading } from "@/lib/reading";
import { cn } from "@/lib/utils";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { tileEffProfile } from "./agent-feed-tile-format";
import { TileActions } from "./AgentFeedTileActions";
import { TileBadges } from "./AgentFeedTileBadges";
import { AttitudeTile, LoadTile } from "./FeedTileMedia";

interface AgentFeedTileProps {
  agent: CommandAgentSummary;
  pinned: boolean;
  paused: boolean;
  onOpen: (deviceId: string) => void;
  onTogglePin: (deviceId: string) => void;
  onTogglePause: (deviceId: string) => void;
}

/** Profiles that can carry a picture. */
const VIDEO_PROFILES: Partial<Record<EffProfile, true>> = { drone: true, "ground-station": true };
/** Profiles with a flight controller to draw. */
const FC_PROFILES: Partial<Record<EffProfile, true>> = { drone: true, "flight-controller": true };

const BATTERY_TONE: Partial<Record<BatteryBand, StatTone>> = { warning: "warning", critical: "error" };

export function AgentFeedTile({ agent, pinned, paused, onOpen, onTogglePin, onTogglePause }: AgentFeedTileProps) {
  const t = useTranslations("commandFleet");
  const tVideo = useTranslations("cockpit.video");
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);

  const profile = tileEffProfile(agent);
  const hasVideoArea = VIDEO_PROFILES[profile] === true;
  // Only a feed the fleet view resolved as live holds a session: a queued,
  // stale or offline tile must not keep dialing and pin a feed slot.
  const videoEnabled = hasVideoArea && agent.video.state === "live" && !!agent.video.whepUrl;
  const whepApiKey = usePairedWhepKey(agent.identity.deviceId, agent.video.whepUrl, agent.identity.lastIp);
  const session = useAgentVideoSession({
    whepUrl: agent.video.whepUrl,
    apiKey: whepApiKey,
    enabled: videoEnabled,
    videoEl,
  });
  const setVideoRef = useCallback((el: HTMLVideoElement | null) => setVideoEl(el), []);

  // Attitude needs a session with the flight controller. A node the browser
  // only hears about through its agent has host load to show instead.
  const hasAttitude = useTelemetryStore(
    (s) => (s.byDrone.get(agent.identity.id)?.rings.attitude.length ?? 0) > 0,
  );
  const drawsAttitude =
    FC_PROFILES[profile] === true && (hasAttitude || agent.system.cpuPercent === null);

  const frozen = session.state === "frozen";
  const playing = session.state === "connected" || frozen;
  const connecting = session.state === "connecting";

  // Why there is no picture, when the node is one that could have one.
  let videoNote: ReactNode = null;
  if (hasVideoArea && !playing) {
    if (connecting) {
      videoNote = (
        <>
          <Loader2 size={11} className="animate-spin" aria-hidden />
          {t("connecting")}
        </>
      );
    } else if (session.state === "failed") {
      videoNote = (
        <span className="text-status-error" title={session.error ?? undefined}>
          {t("videoFailed")}
        </span>
      );
    } else if (agent.video.queued) videoNote = t("queued");
    else if (paused) videoNote = t("paused");
    else if (agent.liveness === "live") videoNote = t("noVideo");
  }

  return (
    <article
      data-testid="agent-feed-tile"
      className={cn(
        "group @container flex min-w-0 flex-col overflow-hidden rounded-lg border border-border-default bg-bg-secondary transition-colors duration-press ease-out",
        agent.liveness === "live" ? "hover:border-border-strong" : "opacity-70",
      )}
    >
      <div className="relative aspect-video shrink-0 bg-bg-primary">
        {hasVideoArea && (
          <video
            ref={setVideoRef}
            autoPlay
            muted
            playsInline
            className={cn("absolute inset-0 h-full w-full bg-media object-cover", !playing && "hidden")}
          />
        )}
        {!playing && (drawsAttitude ? <AttitudeTile droneId={agent.identity.id} /> : <LoadTile agent={agent} />)}

        <div className="absolute inset-x-2 top-2 z-10 flex flex-wrap items-center gap-1">
          <TileBadges effProfile={profile} agent={agent} />
          {videoNote && <LinkChip>{videoNote}</LinkChip>}
        </div>
        <div className="absolute top-2 right-2 z-20">
          <TileActions
            agent={agent}
            pinned={pinned}
            paused={paused}
            showVideoControls={hasVideoArea}
            onOpen={onOpen}
            onTogglePin={onTogglePin}
            onTogglePause={onTogglePause}
            onRetry={session.retry}
          />
        </div>
        {frozen && (
          <p
            role="status"
            className="absolute inset-x-0 bottom-0 z-10 truncate bg-status-error/85 px-1.5 py-0.5 text-2xs font-semibold text-on-status"
          >
            {tVideo("frozenNoFrames")}
          </p>
        )}
        {playing && !frozen && (
          <p className="absolute right-2 bottom-2 z-10 max-w-[60%] truncate rounded-sm bg-scrim/55 px-1.5 py-0.5 text-2xs text-text-secondary tabular-nums">
            {[reading(session.stats.fps || null, "fps"), reading(session.stats.bitrateKbps || null, "kbps")]
              .filter(Boolean)
              .join(" · ") || t("live")}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => onOpen(agent.identity.deviceId)}
        className="flex flex-1 flex-col gap-2 rounded-b-lg p-3 text-left focus-ring"
      >
        <span className="flex w-full min-w-0 items-baseline justify-between gap-3">
          <span className="min-w-0 truncate">
            <span className="text-ui font-medium text-text-primary">{agent.identity.name}</span>
            <span className="ml-2 text-2xs text-text-tertiary">
              {agent.identity.board ?? t("unknownBoard")}
              {agent.identity.version ? ` · v${agent.identity.version}` : ""}
            </span>
          </span>
          <span className="shrink-0 text-2xs text-text-tertiary tabular-nums">{formatCommandAge(agent.lastSeen)}</span>
        </span>
        <TileStats agent={agent} profile={profile} />
      </button>
    </article>
  );
}

interface TileStat {
  key: string;
  value: string | null | undefined;
  unit?: string;
  tone?: StatTone;
}

/** The four readings that matter most for the node's kind. */
function TileStats({ agent, profile }: { agent: CommandAgentSummary; profile: EffProfile }) {
  const t = useTranslations("commandFleet");
  const { telemetry, system, radio } = agent;
  // Severity from the operator's configured thresholds, as on the fleet board.
  const battery = useBatteryBand(telemetry.batteryRemaining);
  let stats: TileStat[];
  if (FC_PROFILES[profile]) {
    stats = [
      {
        key: "battery",
        value: telemetry.batteryRemaining?.toFixed(0),
        unit: "%",
        tone: battery && BATTERY_TONE[battery],
      },
      { key: "gps", value: telemetry.gpsSatellites?.toFixed(0) },
      { key: "alt", value: telemetry.altitudeRel?.toFixed(0), unit: "m" },
      { key: "mode", value: telemetry.mode },
    ];
  } else if (profile === "ground-station") {
    stats = [
      { key: "rssi", value: radio?.rssiDbm?.toFixed(0), unit: "dBm" },
      { key: "snr", value: radio?.snrDb?.toFixed(0), unit: "dB" },
      { key: "loss", value: radio?.lossPercent?.toFixed(1), unit: "%" },
      {
        key: "link",
        value: radio?.bitrateKbps == null ? null : (radio.bitrateKbps / 1000).toFixed(1),
        unit: "Mbps",
      },
    ];
  } else {
    stats = [
      { key: "cpu", value: system.cpuPercent?.toFixed(0), unit: "%" },
      { key: "memory", value: system.memoryPercent?.toFixed(0), unit: "%" },
      { key: "disk", value: system.diskPercent?.toFixed(0), unit: "%" },
      { key: "temp", value: system.temperature?.toFixed(0), unit: "°C" },
    ];
  }
  return (
    <span className="grid w-full grid-cols-2 gap-2 @min-[340px]:grid-cols-4" data-testid="agent-feed-stats">
      {stats.map((stat) => (
        <Stat
          key={stat.key}
          surface="inset"
          label={t(stat.key)}
          value={stat.value}
          unit={stat.unit}
          tone={stat.tone}
          stale={agent.liveness !== "live"}
        />
      ))}
    </span>
  );
}
