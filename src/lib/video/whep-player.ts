/**
 * @module video/whep-player
 * @description One private WHEP playback: a preview, a fleet tile or the
 * picture-in-picture inset, each beside the shared cockpit session and never
 * touching it. It exchanges the offer, puts the stream on the `<video>`, and
 * watches the connection and its decoded frames.
 *
 * A failed or dropped attempt is taken down at once: the connection closes,
 * the server's session is deleted, and the element is emptied, so a dead feed
 * never leaves its last frame on screen as if it were live. Then it dials
 * again after a fixed delay, for as long as the player runs.
 * @license GPL-3.0-only
 */

import { watchDecodedFrames } from "./frame-watchdog";
import { LAN_ICE_GATHER_TIMEOUT_MS, LAN_ONTRACK_TIMEOUT_MS, WHEP_ANSWER_TIMEOUT_MS } from "./webrtc-constants";
import { applyJitterTarget, NEGOTIATED_JITTER_TARGET_MS } from "./webrtc/jitter-controller";
import { closePeerConnection } from "./webrtc/teardown";
import { deleteWhepResource, postWhepOffer, waitForIceGathering } from "./webrtc/whep";
import { whepAuthHeaders } from "./webrtc/whep-auth";

/** Wait before every redial. */
export const WHEP_RETRY_DELAY_MS = 3000;

/** `frozen`: connected, but no new frame was decoded for a while and the last
 *  one is still on screen. `retrying`: this attempt ended and another is due. */
export type WhepPlayerStatus = "connecting" | "live" | "frozen" | "retrying";

export interface WhepPlayerState {
  status: WhepPlayerStatus;
  /** Why the last attempt ended; null unless retrying. */
  error: string | null;
}

export interface WhepPlayerOptions {
  whepUrl: string;
  /** The node's pairing key, sent as `X-ADOS-Key` on the offer and the DELETE. */
  apiKey: string | null;
  videoEl: HTMLVideoElement | null;
  audio?: boolean;
  onState: (state: WhepPlayerState) => void;
}

export interface WhepPlayer {
  stop: () => void;
  /** Dial again now. */
  retry: () => void;
  /** The live connection, for its statistics; null when there is none. */
  connection: () => RTCPeerConnection | null;
}

interface Attempt {
  pc: RTCPeerConnection;
  end: () => void;
}

/** One dial. `onEnd` fires once, with the reason, unless `end()` came first. */
function dial(
  { whepUrl, apiKey, videoEl, audio }: WhepPlayerOptions,
  onPicture: (status: "live" | "frozen") => void,
  onEnd: (reason: string) => void,
): Attempt {
  const pc = new RTCPeerConnection({ iceServers: [] });
  const abort = new AbortController();
  const headers = whepAuthHeaders(apiKey);
  let trackTimer: ReturnType<typeof setTimeout> | undefined;
  let stopWatching: (() => void) | undefined;
  let session: string | null = null;
  let ended = false;

  const end = () => {
    if (ended) return;
    ended = true;
    abort.abort();
    clearTimeout(trackTimer);
    stopWatching?.();
    closePeerConnection(pc);
    if (videoEl) videoEl.srcObject = null;
    if (session) void deleteWhepResource(session, headers);
  };
  const fail = (reason: string) => {
    if (ended) return;
    end();
    onEnd(reason);
  };

  pc.addTransceiver("video", { direction: "recvonly" });
  if (audio) pc.addTransceiver("audio", { direction: "recvonly" });
  pc.onconnectionstatechange = () => {
    const state = pc.connectionState;
    if (state === "failed" || state === "disconnected" || state === "closed") fail(`Connection ${state}`);
  };
  pc.ontrack = (event) => {
    const [stream] = event.streams;
    if (ended || !stream) return;
    clearTimeout(trackTimer);
    if (videoEl) videoEl.srcObject = stream;
    stopWatching ??= watchDecodedFrames(pc, (verdict) => {
      if (verdict === "lost") fail("No frames");
      else onPicture(verdict);
    });
    onPicture("live");
  };

  const negotiate = async () => {
    const offer = await pc.createOffer();
    if (ended) return;
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc, LAN_ICE_GATHER_TIMEOUT_MS);
    if (ended) return;
    const answer = await postWhepOffer(whepUrl, pc.localDescription?.sdp ?? offer.sdp ?? "", {
      headers,
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(WHEP_ANSWER_TIMEOUT_MS)]),
    });
    // The server keeps a reader session until it is deleted.
    if (ended) {
      if (answer.resourceUrl) void deleteWhepResource(answer.resourceUrl, headers);
      return;
    }
    session = answer.resourceUrl;
    trackTimer = setTimeout(() => fail("No video track"), LAN_ONTRACK_TIMEOUT_MS);
    await pc.setRemoteDescription({ type: "answer", sdp: answer.answerSdp });
    // The receiver depth every surface uses, at the one point it sticks: a
    // target set before the answer does not survive the association.
    if (!ended) applyJitterTarget(pc, NEGOTIATED_JITTER_TARGET_MS);
  };
  negotiate().catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)));

  return { pc, end };
}

export function startWhepPlayer(options: WhepPlayerOptions): WhepPlayer {
  const { onState } = options;
  let attempt: Attempt | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let live = false;

  const connect = () => {
    onState({ status: "connecting", error: null });
    attempt = dial(
      options,
      (status) => {
        live = true;
        onState({ status, error: null });
      },
      (error) => {
        live = false;
        attempt = null;
        timer = setTimeout(connect, WHEP_RETRY_DELAY_MS);
        onState({ status: "retrying", error });
      },
    );
  };
  const stop = () => {
    clearTimeout(timer);
    live = false;
    attempt?.end();
    attempt = null;
  };
  connect();

  return {
    stop,
    retry: () => {
      stop();
      connect();
    },
    connection: () => (live ? (attempt?.pc ?? null) : null),
  };
}
