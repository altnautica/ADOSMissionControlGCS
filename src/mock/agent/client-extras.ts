/**
 * @module mock/agent/client-extras
 * @description The part of the `AgentClient` surface demo mode answers with
 * "not reported" rather than invented readings: version and capability
 * probes, the consolidated status, display and touch calibration, most of the
 * video pipeline, the clock and recording. `MockAgentClient` extends this so the
 * demo client carries every public `AgentClient` method; the parity is
 * pinned by `tests/unit/mock-agent-client-parity.test.ts`.
 *
 * Nullable reads resolve `null`, the agent's own answer while the surface has
 * nothing to report, so every caller takes its existing "not reported" path.
 * @license GPL-3.0-only
 */

import type {
  AgentVersion,
  RecordingList,
  RecordingStarted,
  RecordingStopped,
  VideoTier,
  VideoTierState,
  TailscaleConnectResult,
  TailscaleStatus,
  VideoStatus,
} from "@/lib/agent/agent-api.generated";
import type { LanStatusFull } from "@/lib/agent/types";
import type { SetupApplyResponse } from "@/lib/agent/agent-client/setup";
import type {
  TouchCalibrationStart,
  TouchCalibrationStatus,
} from "@/lib/agent/agent-client/setup";
import type { VideoTierLeaseRequest } from "@/lib/agent/agent-client/extras";
import { delay } from "./utils";
import { throwIfDemoAgentPollFails } from "../demo-link";
import { parseAgentDiagnostics, type AgentDiagnostics } from "@/lib/agent/agent-diagnostics";
import { DEMO_STATUS_EXTRAS } from "./status-extras";
import type { LinkSample, VideoReport } from "@/lib/agent/video-diagnosis";
import { MOCK_GS_RADIO } from "./radio";
import { getMockLinkHistory, getMockVideoReport } from "./video-diagnosis";
import {
  getMockTailscaleStatus,
  mockConnectTailscale,
  mockInstallTailscale,
  mockLogoutTailscale,
  mockSetTailscaleHttps,
} from "./remote-access";

/** Simulated round trip, the same order as the rest of the demo client. */
const DEMO_LATENCY_MS = 60;
/** The agent samples its video counters this far apart before answering. */
const DEMO_VIDEO_CHECK_MS = 2000;

/** `GET /api/video/config` as a paired ground station answers it: static
 * radio and encoder blocks, no adaptive controller, and the listener-side hop
 * snapshot whose `key_status` the radio tab shows. */
export const DEMO_VIDEO_CONFIG = {
  radio: {
    channel: MOCK_GS_RADIO.channel,
    band: "u-nii-3",
    mcs_index: MOCK_GS_RADIO.mcsIndex,
    fec_k: 8,
    fec_n: 12,
    tx_power_dbm: MOCK_GS_RADIO.txPowerDbm,
    preset: "balanced",
  },
  encoder: { bitrate_kbps: MOCK_GS_RADIO.bitrateKbps, width: 1280, height: 720, fps: 30, codec: "h264" },
  adaptive: { available: false },
  hopping: {
    enabled: true,
    band: "u-nii-3",
    hop_period_seconds: null,
    loss_threshold_percent: null,
    rssi_threshold_dbm: null,
    last_hop_at: 0,
    history: [],
    source: "listener",
    last_refusal: null,
    key_status: "bound",
  },
} as const;

/** The agent's tiers at their default settings, from least to most. */
const DEMO_TIERS: { tier: VideoTier; width: number; height: number; fps: number; bitrate_kbps: number }[] = [
  { tier: "thumb", width: 320, height: 180, fps: 1, bitrate_kbps: 50 },
  { tier: "low", width: 640, height: 360, fps: 10, bitrate_kbps: 600 },
  { tier: "grid", width: 848, height: 480, fps: 15, bitrate_kbps: 800 },
  { tier: "main", width: 1280, height: 720, fps: 30, bitrate_kbps: 4000 },
];

export class MockAgentClientExtras {
  private demoRecording: { filename: string; startedAt: number } | null = null;
  private demoBaseTier: VideoTier = "main";
  private demoLeases = new Map<string, { tier: VideoTier; ttlS: number }>();

  async getVersion(_opts?: { force?: boolean }): Promise<AgentVersion | null> {
    await delay(DEMO_LATENCY_MS);
    return null;
  }

  async supports(_capability: string): Promise<boolean> {
    return false;
  }

  /** The demo node's command-path verdicts: a healthy drone at system id 1. */
  async getAgentDiagnostics(): Promise<AgentDiagnostics | null> {
    await delay(DEMO_LATENCY_MS);
    return parseAgentDiagnostics(DEMO_STATUS_EXTRAS);
  }

  async getTailscaleStatus(): Promise<TailscaleStatus> {
    await delay(DEMO_LATENCY_MS);
    return getMockTailscaleStatus();
  }

  async installTailscale(): Promise<TailscaleStatus> {
    await delay(DEMO_LATENCY_MS);
    return mockInstallTailscale();
  }

  async connectTailscale(_authKey?: string): Promise<TailscaleConnectResult> {
    await delay(DEMO_LATENCY_MS);
    return mockConnectTailscale();
  }

  async setTailscaleHttps(enabled: boolean): Promise<TailscaleStatus> {
    await delay(DEMO_LATENCY_MS);
    return mockSetTailscaleHttps(enabled);
  }

  async logoutTailscale(): Promise<TailscaleStatus> {
    await delay(DEMO_LATENCY_MS);
    return mockLogoutTailscale();
  }

  async setDisplayPage(page: string): Promise<{ ok?: boolean; activePage?: string }> {
    await delay(DEMO_LATENCY_MS);
    return { ok: true, activePage: page };
  }

  async startDisplayCalibration(): Promise<{ ok?: boolean; message?: string }> {
    await delay(DEMO_LATENCY_MS);
    return { ok: true, message: "Demo mode: no display is attached." };
  }

  async startTouchCalibration(): Promise<TouchCalibrationStart> {
    await delay(DEMO_LATENCY_MS);
    return { requested: true, target_count: 5, request_id: "demo" };
  }

  async getTouchCalibrationStatus(): Promise<TouchCalibrationStatus> {
    await delay(DEMO_LATENCY_MS);
    return { calibrated: false, requested: false, request_id: null, calib_mtime_ms: null };
  }

  async applySetup(_update: Record<string, unknown>): Promise<SetupApplyResponse> {
    await delay(DEMO_LATENCY_MS);
    return { overall: true, sections: {}, rolled_back: [], rollback_failed: {} };
  }

  async getVideoStatus(): Promise<VideoStatus | null> {
    await delay(DEMO_LATENCY_MS);
    return null;
  }

  async getVideoConfig(): Promise<unknown | null> {
    await delay(DEMO_LATENCY_MS);
    return DEMO_VIDEO_CONFIG;
  }

  async getVideoLatency(): Promise<unknown | null> {
    await delay(DEMO_LATENCY_MS);
    return null;
  }

  async getVideoDiagnostics(): Promise<VideoReport> {
    await delay(DEMO_VIDEO_CHECK_MS);
    return getMockVideoReport();
  }

  async getLinkHistory(seconds: number): Promise<LinkSample[]> {
    await delay(DEMO_LATENCY_MS);
    return getMockLinkHistory(seconds, Date.now());
  }

  /** The demo feed is a synthetic canvas with no encoder to retarget; the
   * answer is the agent's lease bookkeeping at its default settings. */
  async setVideoTier(
    tier: VideoTier,
    lease?: VideoTierLeaseRequest,
  ): Promise<VideoTierState> {
    await delay(DEMO_LATENCY_MS);
    if (lease) {
      this.demoLeases.set(lease.holder, { tier, ttlS: lease.ttlS });
    } else {
      this.demoBaseTier = tier;
    }
    return this.demoTierState();
  }

  async releaseVideoTier(holder: string): Promise<VideoTierState> {
    await delay(DEMO_LATENCY_MS);
    this.demoLeases.delete(holder);
    return this.demoTierState();
  }

  private demoTierState(): VideoTierState {
    const leases = [...this.demoLeases].map(([holder, { tier, ttlS }]) => ({
      holder,
      tier,
      radio: false,
      expires_in_s: ttlS,
    }));
    const held = DEMO_TIERS.filter((t) => leases.some((l) => l.tier === t.tier));
    const effective = held.at(-1) ?? DEMO_TIERS.find((t) => t.tier === this.demoBaseTier) ?? DEMO_TIERS[0];
    return {
      ...effective,
      base_tier: this.demoBaseTier,
      dual: false,
      radio_tier: null,
      ceiling_kbps: null,
      ceiling_deferred: false,
      encoder_respawns: 0,
      leases,
    };
  }

  async getTime(): Promise<
    { time_ns: number; monotonic_ns: number; ntp_synced: boolean } | null
  > {
    await delay(DEMO_LATENCY_MS);
    return null;
  }

  async startRecording(): Promise<RecordingStarted> {
    await delay(DEMO_LATENCY_MS);
    const startedAt = Date.now();
    const filename = `demo-${startedAt}.mp4`;
    this.demoRecording = { filename, startedAt };
    return {
      filename,
      path: `/var/lib/ados/recordings/${filename}`,
      started_at: new Date(startedAt).toISOString(),
    };
  }

  /** Like the agent, stopping with no capture running is refused. */
  async stopRecording(): Promise<RecordingStopped> {
    await delay(DEMO_LATENCY_MS);
    const rec = this.demoRecording;
    if (!rec) throw new Error("No recording in progress");
    this.demoRecording = null;
    const stoppedAt = Date.now();
    return {
      filename: rec.filename,
      stopped_at: new Date(stoppedAt).toISOString(),
      duration_seconds: Math.round((stoppedAt - rec.startedAt) / 1000),
      size_bytes: 0,
      segments: [rec.filename],
      interrupted_count: 0,
    };
  }

  async listRecordings(): Promise<RecordingList> {
    await delay(DEMO_LATENCY_MS);
    return {
      recording: this.demoRecording !== null,
      capturing: this.demoRecording !== null,
      current_filename: this.demoRecording?.filename ?? null,
      items: [],
    };
  }
}
