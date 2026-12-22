"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { RotateCw, AlertTriangle, Loader2 } from "lucide-react";
import { formatDurationSeconds } from "@/lib/i18n/format";
import type { ServiceInfo } from "@/lib/agent/types";
import { countRunning } from "@/lib/agent/service-state";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { useVideoStore } from "@/stores/video-store";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useFreshness } from "@/lib/agent/freshness";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { Card } from "@/components/ui/card";
import { NO_VALUE } from "@/components/ui/stat";
import { StatusDot } from "@/components/ui/status-dot";
import type { StatusLevel } from "@/lib/status-level";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import type { ArmedOverrideOptions } from "@/lib/agent/agent-client/transport";

interface ServiceTableProps {
  services: ServiceInfo[];
  /** Resolves with the agent's confirmation (null when queued over the
   * cloud relay); rejects with the agent's reason on a failed restart, or
   * with `AgentArmedRefusal` when the vehicle is armed and `opts.force` is
   * unset. */
  onRestart: (name: string, opts?: ArmedOverrideOptions) => Promise<string>;
  onRestartAll?: (opts?: ArmedOverrideOptions) => Promise<string>;
}

/** Service states with an `agent.*` or `command.serviceTable.*` label; any
 * other is shown as the agent sent it. A running service is the normal case
 * and stays neutral. */
const STATUS: Record<string, { key: string; level: StatusLevel }> = {
  running: { key: "statusRunning", level: "good" },
  stopped: { key: "statusStopped", level: "offline" },
  error: { key: "statusError", level: "critical" },
  degraded: { key: "statusDegraded", level: "warning" },
  starting: { key: "statusStarting", level: "idle" },
  circuit_open: { key: "statusBreaker", level: "critical" },
};

const LEVEL_TEXT: Partial<Record<StatusLevel, string>> = {
  critical: "text-status-error",
  warning: "text-status-warning",
  offline: "text-text-tertiary",
};

/** One service's state. While the feed is stale it is the last one known, so
 * the dot is hollow and the word takes no colour. */
function ServiceStatus({ status, stale }: { status: string; stale: boolean }) {
  const t = useTranslations("command.serviceTable");
  const known = STATUS[status];
  const label = known ? t(known.key) : status;
  const level = known?.level ?? "offline";
  return (
    <span className="inline-flex items-center gap-1.5">
      <StatusDot size="xs" status={stale ? "offline" : level} shape={stale ? "ring" : "dot"} label={label} />
      <span className={stale ? "text-text-tertiary" : (LEVEL_TEXT[level] ?? "text-text-secondary")}>{label}</span>
    </span>
  );
}

const CATEGORY_KEY: Record<string, string> = {
  core: "categoryCore",
  hardware: "categoryHardware",
  suite: "categorySuite",
  ondemand: "categoryOnDemand",
};

/**
 * Units whose restart interrupts the vehicle's flight link, radio, video,
 * RC path or the GCS's reach to the node. Keyed without the `ados-` prefix.
 */
const LINK_CRITICAL_UNITS: Record<string, true> = {
  mavlink: true,
  control: true,
  wfb: true,
  "wfb-rx": true,
  "wfb-relay": true,
  crsf: true,
  video: true,
  cloud: true,
  "uplink-router": true,
  supervisor: true,
};

type RestartTarget = { kind: "one"; name: string } | { kind: "all" };

/** In-flight key for the restart-all action; never a unit name. */
const ALL_KEY = "*";

export function ServiceTable({ services, onRestart, onRestartAll }: ServiceTableProps) {
  const tk = useTranslations("command.serviceTable");
  const t = useTranslations("agent");
  const agentDependencies = useVideoStore((s) => s.agentDependencies);
  const freshness = useFreshness();
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();
  const nodeDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  const vehicleArmed = useNodeRegistryStore((s) =>
    nodeDeviceId ? s.nodes[nodeIdForDevice(nodeDeviceId)]?.fc.armState === "armed" : false,
  );
  const [confirmTarget, setConfirmTarget] = useState<RestartTarget | null>(null);
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();
  const [inFlight, setInFlight] = useState<Record<string, true>>({});
  const isStale = freshness.state !== "live" && freshness.state !== "unknown";

  const runRestart = (target: RestartTarget) => {
    const key = target.kind === "all" ? ALL_KEY : target.name;
    if (target.kind === "all" && !onRestartAll) return;
    const pending = withArmedOverride((force) =>
      target.kind === "all" && onRestartAll
        ? onRestartAll({ force })
        : onRestart(key, { force }),
    );
    setInFlight((s) => ({ ...s, [key]: true }));
    pending
      .then(
        (message) => toast(message, "success"),
        (err: unknown) => toast(describeAgentError(err, tk("restartFailed", { name: key })), "error"),
      )
      .finally(() =>
        setInFlight((s) => {
          const next = { ...s };
          delete next[key];
          return next;
        }),
      );
  };

  const confirmCritical =
    confirmTarget?.kind === "all" ||
    (confirmTarget?.kind === "one" && LINK_CRITICAL_UNITS[confirmTarget.name.replace(/^ados-/, "")] === true);
  const armedWarning = vehicleArmed && confirmCritical;
  const confirmDialog = (
    <ConfirmDialog
      open={confirmTarget !== null}
      title={
        confirmTarget?.kind === "one"
          ? t("restartConfirmTitle", { name: confirmTarget.name })
          : t("restartAllConfirmTitle")
      }
      message={[
        confirmTarget?.kind === "one"
          ? t("restartConfirmMessage", { name: confirmTarget.name })
          : t("restartAllConfirmMessage"),
        armedWarning ? t("restartArmedWarning") : "",
      ]
        .filter(Boolean)
        .join(" ")}
      confirmLabel={t("restartConfirmLabel")}
      variant={armedWarning ? "danger" : "primary"}
      onCancel={() => setConfirmTarget(null)}
      onConfirm={() => {
        if (confirmTarget) runRestart(confirmTarget);
        setConfirmTarget(null);
      }}
    />
  );

  if (!Array.isArray(services) || services.length === 0) {
    return <Card title={t("services")} state="empty" emptyText={t("noServicesReported")} />;
  }

  const hasRealPids = services.some((s) => s.pid != null && s.pid > 0);

  return (
    <Card
      title={t("services")}
      state={isStale ? "stale" : "ready"}
      trailing={
        <>
          <span className="text-2xs text-text-tertiary tabular-nums">
            {tk("runningCount", { running: countRunning(services), total: services.length })}
          </span>
          {onRestartAll && (
            <button
              type="button"
              onClick={() => setConfirmTarget({ kind: "all" })}
              disabled={inFlight[ALL_KEY] === true}
              className="rounded-md p-1 text-text-tertiary transition-colors duration-press hover:bg-bg-tertiary hover:text-text-primary disabled:opacity-50 focus-ring"
              title={t("restartAllServices")}
              aria-label={t("restartAllServices")}
            >
              {inFlight[ALL_KEY] ? <Loader2 size={14} className="animate-spin" /> : <RotateCw size={14} />}
            </button>
          )}
        </>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border-default text-text-tertiary">
              <th className="text-left py-1.5 pr-3 font-medium">{t("serviceName")}</th>
              <th className="text-left py-1.5 pr-3 font-medium">{t("serviceStatus")}</th>
              {hasRealPids && (
                <>
                  <th className="text-right py-1.5 pr-3 font-medium">{t("servicePid")}</th>
                  <th className="text-right py-1.5 pr-3 font-medium">{t("serviceCpu")}</th>
                  <th className="text-right py-1.5 pr-3 font-medium">{t("serviceRam")}</th>
                </>
              )}
              <th className="text-right py-1.5 pr-3 font-medium">{t("serviceUptime")}</th>
              <th className="text-right py-1.5 font-medium">{t("serviceAction")}</th>
            </tr>
          </thead>
          <tbody>
            {services.map((svc) => (
              <tr
                key={svc.name}
                className="border-b border-border-default last:border-b-0"
              >
                <td className="py-1.5 pr-3 text-text-primary font-mono">
                  <div className="flex items-center gap-1.5">
                    <span title={svc.category && CATEGORY_KEY[svc.category] ? tk(CATEGORY_KEY[svc.category]) : undefined}>
                      {svc.name}
                    </span>
                    {svc.name === "ados-video" &&
                      (svc.status === "error" || svc.status === "stopped") &&
                      agentDependencies && (() => {
                        const missing = Object.entries(agentDependencies)
                          .filter(([, v]) => !v.found)
                          .map(([k]) => k);
                        if (missing.length === 0) return null;
                        return (
                          <span
                            className="inline-flex items-center gap-0.5 text-status-warning"
                            title={tk("missing", { names: missing.join(", ") })}
                          >
                            <AlertTriangle size={10} />
                          </span>
                        );
                      })()}
                  </div>
                </td>
                <td className="py-1.5 pr-3"><ServiceStatus status={svc.status} stale={isStale} /></td>
                {hasRealPids && (
                  <>
                    <td className="py-1.5 pr-3 text-right text-text-secondary font-mono">
                      {svc.pid ?? NO_VALUE}
                    </td>
                    <td className="py-1.5 pr-3 text-right text-text-secondary font-mono">
                      {svc.status === "running" && svc.cpu_percent != null ? svc.cpu_percent.toFixed(1) : NO_VALUE}
                    </td>
                    <td className="py-1.5 pr-3 text-right text-text-secondary font-mono">
                      {svc.status === "running" && svc.memory_mb != null ? svc.memory_mb.toFixed(1) : NO_VALUE}
                    </td>
                  </>
                )}
                <td className="py-1.5 pr-3 text-right text-text-secondary font-mono">
                  {svc.status === "running" ? formatDurationSeconds(svc.uptime_seconds) : NO_VALUE}
                </td>
                <td className="py-1.5 text-right">
                  <button
                    type="button"
                    onClick={() => setConfirmTarget({ kind: "one", name: svc.name })}
                    disabled={inFlight[svc.name] === true || inFlight[ALL_KEY] === true}
                    className="rounded-md p-1 text-text-tertiary transition-colors duration-press hover:text-text-primary disabled:opacity-50 focus-ring"
                    title={t("restartService", { name: svc.name })}
                    aria-label={t("restartService", { name: svc.name })}
                  >
                    {inFlight[svc.name] ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <RotateCw size={12} />
                    )}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {confirmDialog}
      {armedOverrideDialog}
    </Card>
  );
}
