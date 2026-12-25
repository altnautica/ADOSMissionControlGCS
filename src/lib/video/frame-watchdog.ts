/**
 * @module video/frame-watchdog
 * @description The one definition of a frozen picture, shared by the cockpit
 * session and every private player: decoded frames stopped on a visible page.
 * Bytes still arriving do not count, because a wedged decoder keeps receiving
 * them while the last frame stays on screen.
 * @license GPL-3.0-only
 */

/** No decoded frame for this long: the picture is labelled frozen. Longer
 *  than the 1 s frame interval of the thumbnail profile. */
export const FROZEN_AFTER_MS = 3000;

/** No decoded frame for this long: the connection is dialled again. */
export const REDIAL_AFTER_MS = 7000;

const POLL_MS = 1000;

export type FrameVerdict = "live" | "frozen" | "lost";

/** What `ms` without a decoded frame says about the picture. */
export function frameVerdict(ms: number): FrameVerdict {
  if (ms >= REDIAL_AFTER_MS) return "lost";
  return ms >= FROZEN_AFTER_MS ? "frozen" : "live";
}

/** Whether the browser may be holding back frames because nobody can see them. */
export function pageHidden(): boolean {
  return typeof document !== "undefined" && document.hidden;
}

export interface VideoCounters {
  frames: number;
  bytes: number;
}

/** The connection's cumulative decoded frames and received bytes. */
export async function videoCounters(pc: RTCPeerConnection): Promise<VideoCounters> {
  let frames = 0;
  let bytes = 0;
  (await pc.getStats()).forEach((entry) => {
    const stat = entry as RTCInboundRtpStreamStats;
    if (stat.type !== "inbound-rtp" || stat.kind !== "video") return;
    frames = stat.framesDecoded ?? frames;
    bytes = stat.bytesReceived ?? bytes;
  });
  return { frames, bytes };
}

/**
 * Watch `pc`'s decoded frames and report each change of verdict. Returns the
 * stop; nothing is reported after it. Time spent hidden does not count.
 */
export function watchDecodedFrames(
  pc: RTCPeerConnection,
  onVerdict: (verdict: FrameVerdict) => void,
): () => void {
  let stopped = false;
  let frames = 0;
  let progressAt = Date.now();
  let wasHidden = false;
  let current: FrameVerdict = "live";

  const poll = async () => {
    const now = await videoCounters(pc).catch(() => null);
    if (stopped || !now) return;
    const hidden = pageHidden();
    if (hidden || wasHidden || now.frames > frames) progressAt = Date.now();
    wasHidden = hidden;
    frames = now.frames;
    const next = frameVerdict(Date.now() - progressAt);
    if (next === current) return;
    current = next;
    onVerdict(next);
  };
  const timer = setInterval(() => void poll(), POLL_MS);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
