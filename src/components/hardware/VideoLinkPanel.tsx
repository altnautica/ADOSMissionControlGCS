"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import type { NodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { Toggle } from "@/components/ui/toggle";
import { reading } from "@/lib/reading";
import { cn, isDemoMode } from "@/lib/utils";
import { nextPollDelay } from "@/stores/agent-connection/poll-backoff";
import { AgentClient } from "@/lib/agent/client";
import { AgentArmedRefusal } from "@/lib/agent/agent-client/transport";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { ChannelHistoryChart } from "@/components/hardware/ChannelHistoryChart";
import type { VideoConfig, VideoLatencyReading } from "@/lib/agent/agent-client/types";
import { normalizeHopKeyStatus } from "@/stores/agent-capabilities/normalize-radio";
import {
  diagStatTone,
  hopKeyStatusLabel,
  hopKeyStatusTone,
  tuningWarning,
} from "@/components/hardware/radio/labels";

// Heartbeat older than this marks the link telemetry as stale. The panel
// polls at 1 Hz, so a few missed polls still reads fresh; this only trips
// when the agent has gone quiet for a meaningful stretch.
const TELEMETRY_STALE_MS = 6000;
const _POLL_INTERVAL_MS = 1000;
/** A node with no latency probe has nothing new to say each second; ask it this often. */
const NO_LATENCY_RETRY_MS = 5000;

/**
 * Live operator surface for the closed-loop video bitrate / FEC
 * controller. Polls /api/video/config, and /api/video/latency while it
 * has a reading, at 1 Hz
 * and surfaces the controller's tier ladder, the current radio
 * config, and the SEI-probe PUBLISH-SIDE latency — stamp-to-readback
 * on the drone, which excludes capture, encode, the radio and the
 * browser, and is therefore not glass-to-glass. Manual override
 * controls let an operator pin a specific tier or toggle the
 * controller into manual mode.
 *
 * Renders nothing until the first `/api/video/config` read lands, so a node
 * that cannot be read leaves the rest of the Hardware tab in place.
 */
export function VideoLinkPanel({ agent }: { agent: NodeDirectAgent }) {
  const tq = useTranslations("hardware.videoLinkPanel");
  const t = useTranslations("hardware.videoLink");
  const tRadio = useTranslations("hardware.radio");
  const describeAgentError = useDescribeAgentError();
  const { agentUrl, apiKey, client: agentClient } = agent;

  const [config, setConfig] = useState<VideoConfig | null>(null);
  const [latency, setLatency] = useState<VideoLatencyReading | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Wall-clock of the last successful config fetch. Drives the
  // telemetry-stale badge: a heartbeat older than the threshold means the
  // link readouts can no longer be trusted as current.
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const client = useMemo(() => {
    // `mock://demo` is not an HTTP endpoint: the demo reads the attached
    // mock client instead, which serves a simulated ground station's config.
    if (isDemoMode()) return agentClient;
    return new AgentClient(agentUrl, apiKey);
  }, [agentUrl, apiKey, agentClient]);

  const pollRef = useRef<number | null>(null);
  /** When to ask for the latency again; 0 while the node reports one. */
  const latencyDue = useRef(0);
  useEffect(() => { latencyDue.current = 0; }, [client]);

  const refresh = useCallback(async () => {
    if (!client) return;
    try {
      const askLatency = performance.now() >= latencyDue.current;
      const [cfg, lat] = await Promise.all([
        client.getVideoConfig(),
        askLatency ? client.getVideoLatency() : null,
      ]);
      if (askLatency) latencyDue.current = lat?.latency_ms == null ? performance.now() + NO_LATENCY_RETRY_MS : 0;
      if (cfg) {
        setConfig(cfg);
        setLastUpdatedAt(Date.now());
      }
      setLatency(lat);
      setError(null);
    } catch (err) {
      setError(describeAgentError(err, tq("readFailed")));
      throw err;
    }
  }, [client, describeAgentError, tq]);

  useEffect(() => {
    if (!client) return;
    // Self-scheduling: at most one request in flight, and an unreachable
    // agent is backed off rather than polled at 1 Hz indefinitely.
    let cancelled = false;
    let failures = 0;
    const tick = async () => {
      if (cancelled) return;
      if (!document.hidden) {
        try {
          await refresh();
          failures = 0;
        } catch {
          failures += 1;
        }
        // Tick a clock so the stale badge reflects the gap even when polls
        // stop returning data.
        setNow(Date.now());
      }
      if (cancelled) return;
      pollRef.current = window.setTimeout(
        tick,
        nextPollDelay(failures, _POLL_INTERVAL_MS),
      );
    };
    void tick();
    return () => {
      cancelled = true;
      if (pollRef.current !== null) {
        window.clearTimeout(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [client, refresh]);

  const telemetryStale =
    lastUpdatedAt != null && now - lastUpdatedAt > TELEMETRY_STALE_MS;

  const { toast } = useToast();
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();

  const applyConfig = useCallback(
    async (update: Parameters<AgentClient["setVideoConfig"]>[0]) => {
      if (!client) return;
      setBusy(true);
      try {
        const { warnings } = await withArmedOverride((force) => client.setVideoConfig(update, { force }));
        if (warnings?.length) toast(tuningWarning(tRadio, warnings), "warning");
      } catch (err) {
        // A declined armed prompt leaves the link as it was. Any other refusal
        // is a toast: the next poll clears the inline read error.
        if (!(err instanceof AgentArmedRefusal)) {
          toast(describeAgentError(err, tRadio("applyFailed")), "error");
        }
        return;
      } finally {
        setBusy(false);
      }
      // A failed read-back shows as the panel's own read error.
      await refresh().catch(() => undefined);
    },
    [client, refresh, toast, withArmedOverride, describeAgentError, tRadio],
  );
  const onSetAuto = (next: boolean) => void applyConfig({ auto: next });
  const onPinTier = (idx: number) => void applyConfig({ tier_idx: idx });

  if (!client || !config) {
    return null;
  }

  const { radio, encoder, adaptive } = config;
  const link = config.link ?? {};
  const tiers = adaptive.tiers ?? [];
  const activeTierIdx = adaptive.tier_idx ?? -1;
  const auto = adaptive.auto ?? true;
  const keyStatus = normalizeHopKeyStatus(config.hopping);

  // Acquisition signal. A single agent payload only knows its own radio
  // state, so we cannot compare peer channels here. The link is still
  // acquiring when it has not locked onto the peer (channel_locked is
  // explicitly false) or the agent reports it is searching. Once locked,
  // the banner clears.
  const acquiring =
    link.channel_locked === false || link.acquire_state === "searching";

  return (
    <>
    <Card
      className="@container"
      title={t("title")}
      state={telemetryStale ? "stale" : "ready"}
      trailing={
        <span className="text-2xs text-text-tertiary">
          {!adaptive.available ? tq("modeStatic") : auto ? tq("modeAdaptive") : tq("modeManual")}
        </span>
      }
      bodyClassName="gap-3"
    >
      {acquiring && (
        <div className="rounded-md bg-status-warning/10 px-3 py-2">
          <div className="text-xs text-status-warning">{t("acquiring")}</div>
          <div className="mt-0.5 text-2xs text-text-secondary">{t("acquiringDetail")}</div>
        </div>
      )}
      <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
        <StatRow
          label={tq("latency")}
          value={reading(latency?.latency_ms, "ms")}
          hint={latency?.ewma_ms != null ? tq("latencyAverage", { ms: Math.round(latency.ewma_ms) }) : undefined}
        />
        {radio && encoder ? (
          <>
            <StatRow
              label={tq("encoder")}
              value={reading(encoder.bitrate_kbps, "kbps")}
              hint={
                encoder.codec
                  ? `${encoder.codec.toUpperCase()} ${encoder.width ?? "?"}x${encoder.height ?? "?"}@${encoder.fps ?? "?"}`
                  : undefined
              }
            />
            <StatRow
              label={tq("radioFEC")}
              value={radio.fec_k != null && radio.fec_n != null ? `${radio.fec_k}/${radio.fec_n}` : null}
              hint={radio.mcs_index != null ? `MCS ${radio.mcs_index}` : undefined}
            />
            <StatRow
              label={tq("channel")}
              value={radio.channel}
              hint={radio.tx_power_dbm != null ? `${radio.tx_power_dbm} dBm` : undefined}
            />
          </>
        ) : (
          <div className="py-1 @min-[420px]:col-span-2" data-testid="video-config-error">
            <div className="text-xs text-status-error">{tq("configError")}</div>
            <div className="text-2xs break-words text-text-secondary">{config.configError ?? "—"}</div>
          </div>
        )}
        {keyStatus && (
          <StatRow
            text
            label={tRadio("hopKeyLabel")}
            value={hopKeyStatusLabel(tRadio, keyStatus)}
            tone={diagStatTone(hopKeyStatusTone(keyStatus))}
          />
        )}
        {/* Only an agent that measures the link reports these counters. */}
        {config.link && (
          <>
            <StatRow label={t("txRate")} value={reading(link.tx_bytes_per_s, "B/s")} />
            <StatRow label={t("rxPackets")} value={reading(link.valid_rx_packets_per_s, "pkt/s")} />
            <StatRow label={t("videoInbound")} value={reading(link.video_inbound_bytes_per_s, "B/s")} />
            <StatRow label={t("rxSilent")} value={reading(link.rx_silent_seconds, "s")} />
          </>
        )}
      </div>

      {adaptive.available && tiers.length > 0 && (
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <span className="text-2xs text-text-tertiary">{tq("tierLadder")}</span>
            <Toggle label={tq("autoTier")} checked={auto} disabled={busy} onChange={onSetAuto} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {tiers.map((tier) => {
              const active = tier.idx === activeTierIdx;
              return (
                <button
                  key={tier.idx}
                  type="button"
                  disabled={busy}
                  onClick={() => onPinTier(tier.idx)}
                  aria-pressed={active}
                  className={cn(
                    "h-7 rounded-md px-2.5 text-xs transition-colors duration-press ease-out focus-ring",
                    active
                      ? "bg-accent-primary/15 text-accent-primary"
                      : "bg-bg-tertiary text-text-secondary hover:text-text-primary",
                  )}
                  title={`${tier.bitrate_kbps} kbps · FEC ${tier.fec_k}/${tier.fec_n}`}
                >
                  {tier.name}
                </button>
              );
            })}
          </div>
          {adaptive.last_action_reason && (
            <p className="mt-1.5 text-2xs text-text-tertiary">
              {tq("lastAction", { reason: adaptive.last_action_reason })}
            </p>
          )}
        </div>
      )}

      {error && <p className="text-2xs text-status-error">{error}</p>}
    </Card>
    {armedOverrideDialog}
    <ChannelHistoryChart
      hopping={config.hopping ?? undefined}
      currentChannel={radio?.channel ?? null}
    />
    </>
  );
}
