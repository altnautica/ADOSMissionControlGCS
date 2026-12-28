/**
 * A stand-in for `createWhepPlayer`: records every player and lets a test say
 * what its feed does. Use it as the factory of
 * `vi.mock("@/lib/video/whep-player", ...)`.
 */

import type { WhepPlayerOptions } from "@/lib/video/whep-player";
import type { VideoFeedState, VideoTransport, VideoTransportSnapshot } from "@/lib/video/webrtc/video-transport";

export interface FakePlayer {
  /** The stream name asked for (`?camera=`). */
  path: string | null;
  options: WhepPlayerOptions;
  open: boolean;
  /** Report a feed state; `live` stands for a presented frame. */
  feed: (state: VideoFeedState) => void;
}

export const fakePlayers: FakePlayer[] = [];

/** The names of the streams playing now, in the order they were opened. */
export const openPaths = () => fakePlayers.filter((p) => p.open).map((p) => p.path);

/** The newest player of a stream. */
export function playerOf(path: string): FakePlayer {
  const found = fakePlayers.findLast((p) => p.path === path);
  if (!found) throw new Error(`no player was opened for ${path}`);
  return found;
}

export function createWhepPlayer(options: WhepPlayerOptions): VideoTransport {
  const snapshot = (state: VideoFeedState): VideoTransportSnapshot => ({
    state,
    transport: "whep",
    highLatency: false,
    error: null,
    width: null,
    height: null,
  });
  let current = snapshot("connecting");
  const player: FakePlayer = {
    path: new URL(options.whepUrl).searchParams.get("camera"),
    options,
    open: false,
    feed: (state) => {
      current = snapshot(state);
      options.onChange?.(current);
    },
  };
  fakePlayers.push(player);
  return {
    start: () => void (player.open = true),
    stop: () => {
      player.open = false;
      options.onStats?.(null);
    },
    snapshot: () => current,
  };
}
