"use client";

/**
 * @module LcdRecordingMonitor
 * @description Card that mirrors the agent's recording state: a
 * status badge driven by the heartbeat (Recording / Idle), a
 * scrollable list of recordings on disk newest-first, and a
 * Start/Stop toggle.
 *
 * The button is disabled when no video stream is publishing because
 * the agent rejects the start request in that state. The list is
 * fetched once on mount and on every successful start/stop so the
 * card converges without a heavy poll loop.
 *
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Disc, RefreshCw } from "lucide-react";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import type { RecordingFile, RecordingStopped } from "@/lib/agent/agent-api.generated";
import { RecordingResultList } from "./RecordingResultList";
import { cn } from "@/lib/utils";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let u = 0;
  let v = bytes;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u += 1;
  }
  return `${v.toFixed(v >= 100 || u === 0 ? 0 : 1)} ${units[u]}`;
}

function formatStarted(item: RecordingFile): string | null {
  const ts = item.mtime;
  if (!ts) return null;
  // mtime is Unix seconds.
  const ms = ts < 1e12 ? ts * 1000 : ts;
  try {
    return new Date(ms).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return null;
  }
}

/** How long a start/stop may wait for the heartbeat to confirm it: a few
 * heartbeat intervals. */
const OPTIMISTIC_CONFIRM_MS = 15_000;

export function LcdRecordingMonitor({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  // This node's own connection only: a start or stop must not land on another box.
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const videoRecording = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId)?.videoRecording);
  const t = useTranslations("hardware.lcdRecordingMonitor");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();

  const [items, setItems] = useState<RecordingFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [optimisticRecording, setOptimisticRecording] = useState<boolean | null>(
    null,
  );
  const [streamPublishing, setStreamPublishing] = useState<boolean | null>(null);
  // The recording state a successful request asked for that the heartbeat
  // never confirmed within OPTIMISTIC_CONFIRM_MS.
  const [unconfirmed, setUnconfirmed] = useState<boolean | null>(null);
  // The last stop's summary: its segment files and interruption count.
  const [lastResult, setLastResult] = useState<RecordingStopped | null>(null);

  const isRecording = optimisticRecording ?? Boolean(videoRecording);

  const fetchList = useCallback(async () => {
    if (!client) return;
    setLoading(true);
    try {
      const res = await client.listRecordings();
      const sorted = [...(res.items ?? [])].sort(
        (a, b) => (b.mtime ?? 0) - (a.mtime ?? 0),
      );
      setItems(sorted);
    } catch (err) {
      toast(describeAgentError(err, t("listError")), "error");
    } finally {
      setLoading(false);
    }
  }, [client, t, toast, describeAgentError]);

  // Probe the video pipeline once so we can disable Start when no
  // stream is publishing. Safe-fall on agents that don't expose the
  // route (older builds or alternate profiles).
  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    void client.getVideoStatus().then((status) => {
      if (cancelled) return;
      if (!status) {
        setStreamPublishing(null);
        return;
      }
      setStreamPublishing(status.state === "running");
    });
    return () => {
      cancelled = true;
    };
  }, [client]);

  // Drop the optimistic shadow when the heartbeat catches up.
  useEffect(() => {
    if (optimisticRecording == null) return;
    if (videoRecording === optimisticRecording) {
      setOptimisticRecording(null);
    }
  }, [videoRecording, optimisticRecording]);

  // A shadow the heartbeat never confirms is not the device's state: expire
  // it and say so.
  useEffect(() => {
    if (optimisticRecording == null || pending) return;
    const timer = setTimeout(() => {
      setOptimisticRecording(null);
      setUnconfirmed(optimisticRecording);
    }, OPTIMISTIC_CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [optimisticRecording, pending]);

  useEffect(() => {
    if (unconfirmed != null && Boolean(videoRecording) === unconfirmed) setUnconfirmed(null);
  }, [videoRecording, unconfirmed]);

  // Fetch the list on mount and whenever the recording state flips.
  useEffect(() => {
    if (!client) return;
    void fetchList();
  }, [client, videoRecording, fetchList]);

  const onStart = async () => {
    if (!client || pending || isRecording) return;
    setOptimisticRecording(true);
    setUnconfirmed(null);
    setPending(true);
    try {
      await client.startRecording();
      void fetchList();
    } catch (err) {
      setOptimisticRecording(false);
      toast(describeAgentError(err, t("startError")), "error");
    } finally {
      setPending(false);
    }
  };

  const onStop = async () => {
    if (!client || pending || !isRecording) return;
    setOptimisticRecording(false);
    setUnconfirmed(null);
    setPending(true);
    try {
      setLastResult(await client.stopRecording());
      void fetchList();
    } catch (err) {
      setOptimisticRecording(true);
      toast(describeAgentError(err, t("stopError")), "error");
    } finally {
      setPending(false);
    }
  };

  // streamPublishing === null means we couldn't probe (not all agents
  // expose /api/video). Don't block the button in that case.
  const startDisabled = !client || pending || streamPublishing === false;

  return (
    <Card
      title={t("title")}
      icon={Disc}
      trailing={
        <span
          data-testid="recording-badge"
          data-recording={isRecording}
          className={cn(
            "rounded-sm px-1.5 py-0.5 text-2xs font-medium",
            isRecording ? "bg-status-error/15 text-status-error" : "bg-bg-tertiary text-text-tertiary",
          )}
        >
          {isRecording ? t("badgeRecording") : t("badgeIdle")}
        </span>
      }
      bodyClassName="gap-3"
    >
        <div className="flex items-center justify-between gap-2">
          {isRecording ? (
            <Button
              size="sm"
              variant="danger"
              onClick={() => void onStop()}
              disabled={!client || pending}
              data-testid="stop-recording"
            >
              {t("stopRecording")}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void onStart()}
              disabled={startDisabled}
              data-testid="start-recording"
            >
              {t("startRecording")}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            icon={<RefreshCw size={12} />}
            loading={loading}
            disabled={!client}
            onClick={() => void fetchList()}
          >
            {t("refresh")}
          </Button>
        </div>
        {unconfirmed != null ? (
          <p role="status" className="text-2xs text-status-warning">
            {unconfirmed ? t("startNotConfirmed") : t("stopNotConfirmed")}
          </p>
        ) : null}
        {streamPublishing === false && !isRecording ? (
          <p className="text-2xs text-text-tertiary">
            {t("streamIdleHint")}
          </p>
        ) : null}
        {lastResult ? <RecordingResultList result={lastResult} /> : null}

        <div
          className="max-h-64 overflow-y-auto rounded-md bg-bg-tertiary/50"
          data-testid="recording-list"
        >
          {loading && items.length === 0 ? (
            <p className="px-3 py-3 text-xs text-text-tertiary">
              {t("loading")}
            </p>
          ) : items.length === 0 ? (
            <p className="px-3 py-3 text-xs text-text-tertiary">
              {t("emptyDescription")}
            </p>
          ) : (
            <ul className="divide-y divide-border-default" role="list">
              {items.map((item) => {
                const started = formatStarted(item);
                return (
                  <li
                    key={item.filename}
                    className="flex flex-col gap-0.5 px-3 py-2"
                    data-recording-row={item.filename}
                  >
                    <span className="font-mono text-2xs text-text-primary truncate">
                      {item.filename}
                    </span>
                    <div className="flex flex-wrap items-center gap-3 text-2xs text-text-tertiary">
                      <span>{formatBytes(item.size_bytes)}</span>
                      {started ? <span>{started}</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
    </Card>
  );
}
