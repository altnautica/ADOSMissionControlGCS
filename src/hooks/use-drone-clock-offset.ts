"use client";

/**
 * @module use-drone-clock-offset
 * @description Keeps the clock offset between the drone that stamps the video
 * and this page, which maps a frame's stamp onto the page's timeline for the
 * camera-to-screen latency. Mounted once, shell-wide.
 *
 * Cristian's algorithm over the agent's `/api/time`:
 *   t0 = page epoch before the request
 *   t1 = the drone's reported time_ns / 1e6
 *   t2 = page epoch after the response
 *   offset      = t1 - (t0 + t2) / 2
 *   uncertainty = (t2 - t0) / 2     (half the round trip)
 *
 * Polled every 30 s; the median of the last 5 samples filters spikes. In demo
 * mode the offset is synthesised so the latency popover has its row.
 *
 * @license GPL-3.0-only
 */

import { useEffect } from "react";

import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useVideoStore } from "@/stores/video-store";
import { useDemoMode } from "@/hooks/use-demo-mode";
import { AgentClient } from "@/lib/agent/client";
import { pageEpochMs } from "@/lib/video/page-clock";
import { resolveStampingAgent, type StampingAgent } from "@/lib/video/stamping-agent";
import type { TimerHandle } from "@/lib/video/webrtc-constants";

const POLL_INTERVAL_MS = 30_000;
/** Until the first answer there is no latency figure, so ask sooner. */
const RETRY_INTERVAL_MS = 5_000;
const ROLLING_WINDOW = 5;
const FIRST_PROBE_DELAY_MS = 500;
/** An offset not refreshed for this long is cleared: the clocks may have
 *  drifted, and a wrong offset reads as a plausible latency. */
const STALENESS_TIMEOUT_MS = 120_000;

interface Sample {
  offsetMs: number;
  uncertaintyMs: number;
}

const setOffset = (sample: Sample | null) =>
  useVideoStore.getState().setClockOffset({
    clockOffsetMs: sample?.offsetMs ?? null,
    clockOffsetUncertaintyMs: sample?.uncertaintyMs ?? null,
  });

/** One `/api/time` exchange, or null when it got no usable answer. */
async function probeOffset(client: AgentClient): Promise<Sample | null> {
  const t0 = pageEpochMs();
  const resp = await client.getTime();
  const t2 = pageEpochMs();
  if (typeof resp?.time_ns !== "number") return null;
  return {
    offsetMs: resp.time_ns / 1_000_000 - (t0 + t2) / 2,
    uncertaintyMs: (t2 - t0) / 2,
  };
}

function useStampingAgent(): StampingAgent | null {
  const nodeDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  const agentUrl = useAgentConnectionStore((s) => s.agentUrl);
  const apiKey = useAgentConnectionStore((s) => s.apiKey);
  const relay = useAgentConnectionStore((s) => s.relay);
  // The whole list: the served drone's own address is resolved from it below.
  const localNodes = useLocalNodesStore((s) => s.nodes);
  const reportedProfile = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, nodeDeviceId)?.profile,
  );
  const servedDroneId = useFleetSlotsStore((s) =>
    nodeDeviceId
      ? (s.byGround[nodeDeviceId]?.slots.find((r) => r.video_hero)?.device_id ?? null)
      : null,
  );
  const isGroundStation =
    reportedProfile === "ground-station" ||
    localNodes.some((n) => n.deviceId === nodeDeviceId && n.profile === "ground-station");
  return resolveStampingAgent({ nodeDeviceId, agentUrl, apiKey, relay }, isGroundStation, servedDroneId);
}

export function useDroneClockOffset(): void {
  const demoMode = useDemoMode();
  const agent = useStampingAgent();
  const baseUrl = agent?.baseUrl ?? null;
  const apiKey = agent?.apiKey ?? null;
  const relay = agent?.relay ?? false;
  // The offset belongs to one drone's clock, by whatever route it is asked.
  const clockOwner = agent ? (agent.deviceId ?? agent.baseUrl) : null;

  useEffect(() => {
    if (demoMode || clockOwner === null) return;
    return () => setOffset(null);
  }, [demoMode, clockOwner]);

  useEffect(() => {
    if (!demoMode) return;
    // Mimics a well synchronised pair on a LAN: about -7 ms, give or take 2.
    const tick = () =>
      setOffset({ offsetMs: -7 + Math.sin(Date.now() / 60_000) * 1.5, uncertaintyMs: 2 });
    tick();
    const id = setInterval(tick, POLL_INTERVAL_MS);
    return () => {
      clearInterval(id);
      setOffset(null);
    };
  }, [demoMode]);

  useEffect(() => {
    if (demoMode || baseUrl === null) return;
    const client = new AgentClient(baseUrl, apiKey, { relay });
    const samples: Sample[] = [];
    let lastSuccessAt = pageEpochMs();
    let cancelled = false;
    let timer: TimerHandle;

    const probe = async () => {
      const sample = await probeOffset(client);
      if (cancelled) return;
      if (sample) {
        lastSuccessAt = pageEpochMs();
        samples.push(sample);
        if (samples.length > ROLLING_WINDOW) samples.shift();
        const sorted = samples.toSorted((a, b) => a.offsetMs - b.offsetMs);
        setOffset(sorted[Math.floor(sorted.length / 2)]);
      } else if (pageEpochMs() - lastSuccessAt > STALENESS_TIMEOUT_MS) {
        // One lost answer keeps the last good offset; a long silence does not.
        samples.length = 0;
        setOffset(null);
      }
      timer = setTimeout(() => void probe(), samples.length > 0 ? POLL_INTERVAL_MS : RETRY_INTERVAL_MS);
    };
    timer = setTimeout(() => void probe(), FIRST_PROBE_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [demoMode, baseUrl, apiKey, relay]);
}
