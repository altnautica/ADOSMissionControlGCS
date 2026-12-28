"use client";

/**
 * @module AgentFeedTile
 * @description One node on the video wall: its picture edge to edge, with its
 * name, link and battery on a strip above it. Without a picture it shows the
 * flight controller's attitude or the host's load.
 *
 * The tile takes only plain values and stable callbacks and reads its node
 * itself, once a second, so nothing one drone reports renders another one's
 * tile. It plays while it is on screen and closes shortly after it leaves.
 * @license GPL-3.0-only
 */

import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { shallow } from "zustand/shallow";
import { summarizeAgent } from "@/hooks/use-command-agent-fleet";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { cn } from "@/lib/utils";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { memberOf, useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { FC_PROFILES, memberPlayable, tileModel, VIDEO_PROFILES } from "./agent-feed-tile-format";
import { TileActions } from "./AgentFeedTileActions";
import { BearerIcon, TileBadges, TileBattery } from "./AgentFeedTileBadges";
import { StreamReadout, TileReadings } from "./AgentFeedTileReadings";
import { NodeTileVideo, StationTileVideo } from "./AgentFeedTileVideo";
import { AttitudeTile, LoadTile } from "./FeedTileMedia";
import { TileAlertOutline } from "./video-wall/TileAlertOutline";
import { useLingeringVisibility } from "./video-wall/use-lingering-visibility";
import { useTickDerived } from "./video-wall/use-tick-derived";
import { TILE_BUTTON_ATTR } from "./video-wall/use-tile-double-click";
import { useWallPlaybackStore } from "./video-wall/wall-playback-store";

interface AgentFeedTileProps {
  deviceId: string;
  /** Its place on the wall in percent; null in the scrolling list. */
  left: number | null;
  top: number | null;
  width: number | null;
  height: number | null;
  /** A ground station whose picture already shows under its drone. */
  feedFunneled: boolean;
  pinned: boolean;
  /** Paused by the operator. */
  paused: boolean;
  enlarged: boolean;
  /** The number key that enlarges it, 1-9. */
  shortcut: number | null;
  /** The node as it is now. */
  getNode: (deviceId: string) => FleetNodeEntry | undefined;
  onEnlarge: (deviceId: string) => void;
  onShrink: () => void;
  onOpen: (deviceId: string) => void;
  onTogglePin: (deviceId: string) => void;
  onTogglePause: (deviceId: string) => void;
}

export const AgentFeedTile = memo(function AgentFeedTile({
  deviceId,
  left,
  top,
  width,
  height,
  feedFunneled,
  pinned,
  paused,
  enlarged,
  shortcut,
  getNode,
  onEnlarge,
  onShrink,
  onOpen,
  onTogglePin,
  onTogglePause,
}: AgentFeedTileProps) {
  const t = useTranslations("commandFleet");
  const rootRef = useRef<HTMLElement>(null);
  const visible = useLingeringVisibility(rootRef);
  // A new key starts the player over.
  const [attempt, setAttempt] = useState(0);

  const readAgent = useCallback(() => {
    const node = getNode(deviceId);
    const { nodeStatuses, telemetryByDeviceId } = useCommandFleetStore.getState();
    return node ? summarizeAgent(node, nodeStatuses[deviceId], telemetryByDeviceId[deviceId], feedFunneled) : null;
  }, [getNode, deviceId, feedFunneled]);

  // Arming shows at once, not at the next second: this read changes only when
  // the state does, and the render it causes reads everything below again.
  useCommandFleetStore(
    (s) => s.telemetryByDeviceId[deviceId]?.armed ?? s.nodeStatuses[deviceId]?.telemetry?.armed ?? null,
  );
  const model = useTickDerived(() => {
    const agent = readAgent();
    if (!agent) return null;
    const ref = memberOf(deviceId);
    const fleet = ref ? useFleetMembersStore.getState().byGround[ref.groundDeviceId] : undefined;
    return tileModel(agent, getNode(deviceId)?.isRelayed === true, ref, memberPlayable(ref, fleet, Date.now()));
  }, shallow);

  const source = model?.source ?? null;
  const wanted = visible && source !== null && !paused;
  useEffect(() => {
    useWallPlaybackStore.getState().setWanted(deviceId, wanted);
    return () => useWallPlaybackStore.getState().setWanted(deviceId, false);
  }, [deviceId, wanted]);
  const held = useWallPlaybackStore((s) => s.held.has(deviceId));

  // Attitude needs a session with the flight controller. A node the browser
  // only hears about through its agent has host load to show instead.
  const nodeId = model?.nodeId ?? null;
  const hasAttitude = useTelemetryStore(
    (s) => nodeId !== null && (s.byDrone.get(nodeId)?.rings.attitude.length ?? 0) > 0,
  );

  if (!model) return null;
  const live = model.liveness === "live";
  const hasVideoArea = VIDEO_PROFILES[model.profile] === true;
  const drawsAttitude = FC_PROFILES[model.profile] === true && (hasAttitude || !model.hasLoad);
  // Off screen, paused or held back, the tile keeps no player at all.
  const playing = wanted && !held;
  const note = held
    ? t("heldBack")
    : paused && source !== null
      ? t("paused")
      : hasVideoArea && live && source === null
        ? t("noVideo")
        : null;

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    // Enter would press the button and enlarge; here it opens the drone.
    if (e.key !== "Enter") return;
    e.preventDefault();
    onOpen(deviceId);
  }

  const standIn = drawsAttitude ? <AttitudeTile droneId={model.nodeId} /> : <LoadTile deviceId={deviceId} live={live} />;
  return (
    <article
      ref={rootRef}
      data-testid="agent-feed-tile"
      data-enlarged={enlarged || undefined}
      style={left === null ? undefined : { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}
      // Its own stacking context, so nothing on a covered tile shows through
      // the enlarged one.
      className={cn("p-0.5", left === null ? "relative aspect-video" : "absolute", enlarged ? "z-10" : "z-0")}
    >
      <div
        className={cn(
          "group @container relative h-full overflow-hidden rounded-md bg-bg-secondary",
          enlarged && "ring-2 ring-accent-primary",
        )}
      >
        <div className={cn("absolute inset-0", !live && "opacity-60")}>
          {!playing && standIn}
          {playing && source === "station" && (
            <StationTileVideo key={attempt} deviceId={deviceId} enlarged={enlarged} />
          )}
          {playing && source === "node" && (
            <NodeTileVideo
              key={attempt}
              deviceId={deviceId}
              nodeId={model.nodeId}
              whepUrl={model.whepUrl}
              lastIp={model.lastIp}
              standIn={standIn}
            />
          )}
        </div>

        <button
          type="button"
          {...{ [TILE_BUTTON_ATTR]: deviceId }}
          aria-label={model.name}
          aria-pressed={enlarged}
          aria-keyshortcuts={shortcut === null ? undefined : String(shortcut)}
          onClick={() => onEnlarge(deviceId)}
          onKeyDown={onKeyDown}
          className="absolute inset-0 z-20 cursor-pointer rounded-md focus-ring-inset"
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-1">
          <div className="flex h-6 items-center gap-1.5 bg-scrim/60 px-2 text-xs text-on-media">
            {model.bearer && <BearerIcon bearer={model.bearer} />}
            <span className="min-w-0 truncate font-medium">{model.name}</span>
            {FC_PROFILES[model.profile] && <TileBattery remaining={model.battery} />}
          </div>
          <div className="flex flex-wrap items-start gap-1 px-1.5">
            <TileBadges model={model} />
            {playing && (
              <div className="ml-auto">
                <StreamReadout deviceId={deviceId} station={source === "station"} />
              </div>
            )}
          </div>
        </div>

        {note && (
          <p
            role="status"
            className="pointer-events-none absolute inset-x-2 top-1/2 z-20 mx-auto w-fit max-w-[min(100%-1rem,16rem)] -translate-y-1/2 rounded-sm bg-scrim/70 px-2 py-1 text-center text-2xs text-on-media"
          >
            {note}
          </p>
        )}
        <div className="pointer-events-none">
          <TileReadings readAgent={readAgent} profile={model.profile} />
        </div>
        <div className="absolute right-1.5 bottom-1.5 z-30">
          <TileActions
            pinned={pinned}
            paused={paused}
            enlarged={enlarged}
            showVideoControls={hasVideoArea}
            onOpen={() => onOpen(deviceId)}
            onShrink={onShrink}
            onTogglePin={() => onTogglePin(deviceId)}
            onTogglePause={() => onTogglePause(deviceId)}
            onRetry={() => setAttempt((n) => n + 1)}
          />
        </div>
        <TileAlertOutline nodeId={model.nodeId} fault={!live || model.bearer === "none"} />
      </div>
    </article>
  );
});
