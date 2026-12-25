/**
 * @module video/whep-player
 * @description One private WHEP playback: a preview, a fleet tile or the
 * picture-in-picture inset, each beside the shared cockpit session and never
 * touching it. It plays by the shared video policy (`./webrtc/video-transport`):
 * live once a frame is on screen, frozen when frames stop, redialled for as
 * long as it runs, and closed while the page is hidden.
 * @license GPL-3.0-only
 */

import { createVideoTransport, type VideoTransport, type VideoTransportOptions } from "./webrtc/video-transport";
import { transportDialer, watchPresentedFrames } from "./webrtc/video-transport-browser";
import { whepAuthHeaders } from "./webrtc/whep-auth";
import { startWhep } from "./webrtc/whep-session";

export interface WhepPlayerOptions extends Pick<VideoTransportOptions, "whepUrl" | "video" | "onChange" | "onStats"> {
  /** The node's pairing key, sent as `X-ADOS-Key` on the offer and the DELETE. */
  apiKey: string | null;
}

export function createWhepPlayer({ apiKey, ...options }: WhepPlayerOptions): VideoTransport {
  return createVideoTransport({
    ...options,
    order: ["whep"],
    hlsUrl: "",
    dial: transportDialer({
      whep: (url, video) => startWhep(url, video, { credentials: () => whepAuthHeaders(apiKey) }),
    }),
    watchFrames: watchPresentedFrames,
  });
}
