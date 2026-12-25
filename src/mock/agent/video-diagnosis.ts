/**
 * @module mock/agent/video-diagnosis
 * @description Demo answers for the video-path check and the radio link
 * history, in the agent's wire shape. Every stage passes video, as the demo
 * picture does; the history holds one fade, ending in a few seconds of silence,
 * so the chart has a break to show.
 * @license GPL-3.0-only
 */

import type { VideoDiagnostics } from "@/lib/agent/agent-api.generated";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { parseLinkHistory, parseVideoReport, type LinkSample, type VideoReport } from "@/lib/agent/video-diagnosis";
import { useDroneManager } from "@/stores/drone-manager";
import { DEMO_AGENTS } from "../demo-seed/fleet";

const WINDOW_S = 2;
const SAMPLE_PERIOD_S = 2;
/** How long before now the demo fade is deepest. */
const FADE_AT_S = 130;

const flowing = { verdict: "flowing", flowing: true };

const DRONE_BODY: VideoDiagnostics = {
  canonical_path: "main",
  profile: "drone",
  role: null,
  window_s: WINDOW_S,
  video_dies_at: null,
  hops: [
    {
      ...flowing,
      name: "camera_to_mediamtx",
      label: "Camera → encoder → mediamtx",
      metric: "1012480 bytes in 2.0s",
      method: "mediamtx /v3/paths/get/main bytesReceived delta",
    },
    {
      ...flowing,
      name: "mediamtx_to_radio_tx",
      label: "Tap → wfb_tx (radio injection)",
      metric: "748200 B/s injected, reception confirmed",
      method: "wfb-stats tx_bytes_per_s + reception proof (channel_locked / rf_unverified)",
      detail: "a receiver decoded this transmission (peer-reported reception)",
    },
  ],
};

const GROUND_BODY: VideoDiagnostics = {
  canonical_path: "main",
  profile: "ground-station",
  role: "direct",
  window_s: WINDOW_S,
  video_dies_at: null,
  hops: [
    {
      ...flowing,
      name: "rf_to_decode",
      label: "RF → wfb_rx decode",
      metric: "412 pkt/s decoded",
      method: "wfb_rx decoded packets/s + link_diag",
      detail: "link_diag=healthy",
    },
    {
      ...flowing,
      name: "decode_to_fanout",
      label: "wfb_rx → fan-out",
      metric: "824 datagrams in 2.0s",
      method: "fanout_forwarded delta",
    },
    {
      ...flowing,
      name: "fanout_to_served",
      label: "Fan-out → mediamtx → WHEP",
      metric: "1009664 bytes in 2.0s",
      method: "mediamtx main bytesReceived delta",
    },
  ],
};

/** The report of the node on screen, which the one demo agent stands in for. */
export function getMockVideoReport(): VideoReport {
  const selected = deviceIdFromNodeId(useDroneManager.getState().selectedDroneId);
  const profile = DEMO_AGENTS.find((a) => a.deviceId === selected)?.profile;
  return parseVideoReport(profile === "ground-station" ? GROUND_BODY : DRONE_BODY);
}

export function getMockLinkHistory(seconds: number, nowMs: number): LinkSample[] {
  const samples = [];
  for (let ago = seconds; ago > 0; ago -= SAMPLE_PERIOD_S) {
    const fade = Math.max(0, 1 - Math.abs(ago - FADE_AT_S) / 30);
    // The receiver decoded nothing at the bottom of the fade.
    if (fade > 0.75) continue;
    samples.push({
      timestamp: new Date(nowMs - ago * 1000).toISOString(),
      rssi_dbm: Math.round(-54 + 3 * Math.sin(ago / 9) - 34 * fade),
      snr_db: Math.round(26 - 18 * fade),
      loss_percent: Number((0.2 + 0.15 * Math.sin(ago / 7) + 14 * fade * fade).toFixed(2)),
      bitrate_kbps: 4000,
    });
  }
  return parseLinkHistory({ samples, count: samples.length });
}
