"use client";

/**
 * @module ComputeMetricsCard
 * @description The node's accelerator, what it is running, the vision engine's
 * state, the installed models and the cameras. A board with no accelerator
 * keeps its cameras and says so in one line.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { Eye, Camera, HardDrive, Activity } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { NO_VALUE, StatRow, type StatTone } from "@/components/ui/stat";
import { StatusDot } from "@/components/ui/status-dot";

/** How long the card waits for a capability document before saying none came. */
export const CAPABILITIES_WAIT_MS = 10_000;

const RUNTIME_LABELS: Record<string, string> = {
  rknn: "RKNN",
  tensorrt: "TensorRT",
  tflite: "TFLite",
  opencv_dnn: "OpenCV DNN",
};

/** Vision engine states with a `computeMetrics` label; any other is shown raw. */
const VISION_STATE: Record<string, { key: string; tone: StatTone }> = {
  off: { key: "visionOff", tone: "muted" },
  initializing: { key: "visionInitializing", tone: "default" },
  ready: { key: "visionReady", tone: "default" },
  active: { key: "visionActive", tone: "default" },
  degraded: { key: "visionDegraded", tone: "warning" },
  error: { key: "visionError", tone: "error" },
};

export function ComputeMetricsCard() {
  const t = useTranslations("computeMetrics");
  const tier = useAgentCapabilitiesStore((s) => s.tier);
  const cameras = useAgentCapabilitiesStore((s) => s.cameras);
  const compute = useAgentCapabilitiesStore((s) => s.compute);
  const vision = useAgentCapabilitiesStore((s) => s.vision);
  const models = useAgentCapabilitiesStore((s) => s.models);
  const loaded = useAgentCapabilitiesStore((s) => s.loaded);
  const [waitExpired, setWaitExpired] = useState(false);
  useEffect(() => {
    if (loaded) return;
    const timer = setTimeout(() => setWaitExpired(true), CAPABILITIES_WAIT_MS);
    return () => {
      clearTimeout(timer);
      setWaitExpired(false);
    };
  }, [loaded]);

  if (!loaded) {
    return (
      <Card
        title={t("compute")}
        state="empty"
        emptyText={waitExpired ? t("capabilitiesNotReported") : t("waitingForCapabilities")}
      />
    );
  }

  const cameraList = cameras.length > 0 && (
    <ul className="space-y-1">
      {cameras.map((cam, i) => (
        <li key={i} className="flex items-center gap-2 rounded-md bg-bg-tertiary/50 px-2 py-1 text-xs">
          <Camera size={12} className="shrink-0 text-text-tertiary" aria-hidden />
          <span className="truncate text-text-secondary">{cam.name}</span>
          <span className="ml-auto shrink-0 font-mono text-2xs text-text-tertiary">{cam.resolution}</span>
          <StatusDot
            size="xs"
            status={cam.streaming ? "good" : "offline"}
            shape={cam.streaming === null ? "ring" : "dot"}
            label={cam.streaming === null ? t("streamUnknown") : cam.streaming ? t("streaming") : t("idle")}
          />
        </li>
      ))}
    </ul>
  );

  if (!compute.npu_available) {
    return (
      <Card title={t("compute")} help={t("npuRequirement")} bodyClassName="gap-2">
        <p className="text-xs text-text-secondary">{t("npuNotAvailable", { tier: tier ?? NO_VALUE })}</p>
        {cameraList}
      </Card>
    );
  }

  const runtime = compute.npu_runtime
    ? (RUNTIME_LABELS[compute.npu_runtime] ?? compute.npu_runtime)
    : t("runtimeUnknown");
  const state = VISION_STATE[vision.engine_state];
  const visionLabel = state ? t(state.key) : vision.engine_state;

  return (
    <Card
      title={t("compute")}
      trailing={
        <span className="font-mono text-2xs text-text-tertiary">{t("tier", { tier: tier ?? NO_VALUE })}</span>
      }
      bodyClassName="gap-3"
    >
      <Meter
        label={t("npu")}
        value={compute.npu_utilization_pct}
        digits={1}
        detail={compute.npu_tops > 0 ? `${compute.npu_tops.toFixed(1)} TOPS · ${runtime}` : runtime}
      />

      <div>
        <StatRow
          icon={Activity}
          label={t("inference")}
          value={
            vision.fps > 0
              ? t("inferenceStats", { fps: vision.fps.toFixed(1), ms: vision.inference_ms.toFixed(1) })
              : t("noInference")
          }
          tone={vision.fps > 0 ? "default" : "muted"}
          hint={vision.fps > 0 && vision.model_loaded ? t("model", { name: vision.model_loaded }) : undefined}
        />
        <StatRow
          text
          icon={Eye}
          label={t("visionEngine")}
          value={vision.active_behavior ? `${visionLabel} · ${vision.active_behavior}` : visionLabel}
          tone={state?.tone ?? "muted"}
          hint={vision.track_count > 0 ? t("tracks", { count: vision.track_count }) : undefined}
        />
      </div>

      {models.installed.length > 0 && (
        <div>
          <Meter
            icon={HardDrive}
            label={t("models")}
            value={
              models.cache_max_mb != null && models.cache_max_mb > 0
                ? (models.cache_used_mb / models.cache_max_mb) * 100
                : null
            }
            detail={`${models.cache_used_mb.toFixed(0)} / ${models.cache_max_mb != null ? models.cache_max_mb.toFixed(0) : NO_VALUE} MB`}
          />
          <ul className="mt-1.5 space-y-0.5">
            {models.installed.map((m) => (
              <li key={`${m.id}-${m.variant}`} className="flex items-center gap-2 text-2xs">
                <StatusDot size="xs" status={m.loaded ? "good" : "offline"} label={m.loaded ? t("loaded") : t("installed")} />
                <span className="truncate font-mono text-text-secondary">
                  {m.id}/{m.variant}
                </span>
                <span className="ml-auto shrink-0 font-mono text-text-tertiary">{m.size_mb.toFixed(0)} MB</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {cameraList}
    </Card>
  );
}
