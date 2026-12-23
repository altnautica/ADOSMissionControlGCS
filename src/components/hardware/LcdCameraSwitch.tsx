"use client";

/**
 * @module LcdCameraSwitch
 * @description Card that mirrors the agent's video/camera surface.
 * Shows every detected camera (CSI / USB / IP), highlights the
 * currently bound primary camera, and lets the operator switch the
 * primary binding to another device when 2+ cameras are present.
 *
 * Switching is optimistic: the new primary lights up immediately and
 * rolls back if the agent rejects the request. The card shows a
 * "Restarting..." indicator for ~3 s after a successful switch
 * because the agent restarts the encoder before the new feed
 * appears.
 *
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera, RefreshCw, Loader2 } from "lucide-react";
import {
  Select,
  type SelectOption,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import type { VideoCameraRow } from "@/lib/agent/agent-api.generated";
import { cn } from "@/lib/utils";

const RESTART_INDICATOR_MS = 3000;

function inferType(entry: VideoCameraRow): "CSI" | "USB" | "IP" | "Unknown" {
  const t = entry.type.toLowerCase();
  if (t.includes("csi") || t.includes("mipi")) return "CSI";
  if (t.includes("usb") || t.includes("uvc")) return "USB";
  if (t.includes("ip") || t.includes("rtsp") || t.includes("onvif")) return "IP";
  if (entry.device_path.startsWith("/dev/video")) return "USB";
  if (entry.device_path.startsWith("rtsp://")) return "IP";
  return "Unknown";
}

/** `WIDTHxHEIGHT`, or null when the agent reported no capture size. */
function resolutionOf(entry: VideoCameraRow): string | null {
  return entry.width > 0 && entry.height > 0 ? `${entry.width}x${entry.height}` : null;
}

export function LcdCameraSwitch({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  // This node's own connection only: a switch must not land on another box.
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const t = useTranslations("hardware.lcdCameraSwitch");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();

  const [cameras, setCameras] = useState<VideoCameraRow[]>([]);
  const [primaryPath, setPrimaryPath] = useState<string | null>(null);
  const [optimisticPrimary, setOptimisticPrimary] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pending, setPending] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const restartTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(restartTimerRef.current), []);

  const fetchCameras = useCallback(
    async (mode: "load" | "refresh") => {
      if (!client) return;
      if (mode === "load") setLoading(true);
      else setRefreshing(true);
      try {
        const res = await client.listCameras();
        setCameras(res.cameras);
        setPrimaryPath(res.assignments["primary"] || null);
        // What the node reports now is the answer, also when it kept the old camera.
        setOptimisticPrimary(null);
      } catch (err) {
        toast(describeAgentError(err, t("loadError")), "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, t, toast],
  );

  // One-shot fetch on mount + whenever the agent client changes.
  useEffect(() => {
    if (!client) return;
    void fetchCameras("load");
  }, [client, fetchCameras]);

  const effectivePrimary = optimisticPrimary ?? primaryPath;
  const switchOptions = useMemo<SelectOption[]>(
    () =>
      cameras.map((c) => {
        const resolution = resolutionOf(c);
        return {
          value: c.device_path,
          label: c.label || c.device_path,
          description: `${inferType(c)}${resolution ? ` - ${resolution}` : ""}`,
        };
      }),
    [cameras],
  );

  const onSwitch = async (devicePath: string) => {
    if (!client || pending) return;
    if (devicePath === effectivePrimary) return;
    setOptimisticPrimary(devicePath);
    setPending(true);
    try {
      await client.switchCamera(devicePath);
      setRestarting(true);
      restartTimerRef.current = window.setTimeout(() => {
        setRestarting(false);
        // Re-fetch so the heartbeat-based assignment refreshes
        // even on agents that don't broadcast a new state push.
        void fetchCameras("refresh");
      }, RESTART_INDICATOR_MS);
    } catch (err) {
      setOptimisticPrimary(null);
      toast(describeAgentError(err, t("switchError")), "error");
    } finally {
      setPending(false);
    }
  };

  const empty = !loading && cameras.length === 0;
  const single = cameras.length === 1;

  return (
    <Card
      title={t("title")}
      icon={Camera}
      state={loading ? "loading" : empty ? "empty" : "ready"}
      emptyText={t("emptyDescription")}
      trailing={
        <Button
          size="sm"
          variant="ghost"
          icon={<RefreshCw size={12} />}
          loading={refreshing}
          disabled={!client}
          onClick={() => void fetchCameras("refresh")}
        >
          {t("refresh")}
        </Button>
      }
      bodyClassName="gap-3"
    >
          <ul className="flex flex-col gap-2" role="list">
            {cameras.map((c) => {
              const isPrimary = c.device_path === effectivePrimary;
              return (
                <li
                  key={c.device_path}
                  data-camera-path={c.device_path}
                  data-primary={isPrimary}
                  className={cn(
                    "flex flex-col gap-1 rounded-md px-2.5 py-2 text-xs",
                    isPrimary
                      ? "bg-accent-primary/10"
                      : "bg-bg-tertiary/50",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-text-primary">
                      {c.label || c.device_path}
                    </span>
                    {isPrimary ? (
                      <span
                        className="rounded-sm bg-accent-primary/20 px-1.5 py-0.5 text-2xs font-medium text-accent-primary"
                        data-testid="primary-badge"
                      >
                        {t("primaryBadge")}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3 text-2xs text-text-secondary">
                    <span className="font-mono">{c.device_path}</span>
                    <span className="text-2xs text-text-tertiary">
                      {inferType(c)}
                    </span>
                    {resolutionOf(c) ? (
                      <span className="text-2xs text-text-tertiary">
                        {resolutionOf(c)}
                      </span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>

        {!single && (
          <div className="flex flex-col gap-2">
            <label className="text-2xs text-text-secondary">
              {t("switchLabel")}
            </label>
            <div data-testid="camera-switch-select">
              <Select
                options={switchOptions}
                value={effectivePrimary ?? ""}
                onChange={(v) => void onSwitch(v)}
                disabled={!client || pending}
              />
            </div>
            {restarting ? (
              <p
                className="flex items-center gap-1.5 text-2xs text-status-warning"
                data-testid="restarting-indicator"
              >
                <Loader2 size={12} className="animate-spin" />
                {t("restarting")}
              </p>
            ) : null}
          </div>
        )}
    </Card>
  );
}
