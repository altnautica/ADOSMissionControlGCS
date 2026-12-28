"use client";

/**
 * @module system/HardwareStatusPanel
 * @description The companion board: what it is, how it was installed, how
 * loaded it is, and whether its flight-controller link carries MAVLink.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AlertTriangle, Cpu } from "lucide-react";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import type { RadioDiagTone } from "@/components/hardware/radio/labels";
import { Card } from "@/components/ui/card";
import { Stat, StatRow, toneAbove, type StatThresholds, type StatTone } from "@/components/ui/stat";
import { Tooltip } from "@/components/ui/tooltip";
import { useFreshness } from "@/lib/agent/freshness";
import { deriveMavlinkLink, fcLinkRemediation, heartbeatAgeLabel, mspFcLabel } from "@/lib/agent/mavlink-link";
import type { AgentStatus, InstallStatus } from "@/lib/agent/types";
import { formatDurationSeconds } from "@/lib/i18n/format";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useAgentSystemStore } from "@/stores/agent-system-store";

const INSTALL_TONE: Record<InstallStatus, RadioDiagTone> = {
  ok: "success",
  degraded: "warning",
  failed: "error",
  unknown: "muted",
};

/** Radio module sources with a `radioModule.*` name; a newer agent's own word
 * is shown as sent. */
const MODULE_SOURCES: Record<string, true> = { prebuilt: true, dkms: true, none: true };

const LOAD: { key: "cpu" | "mem" | "disk"; thresholds: StatThresholds }[] = [
  { key: "cpu", thresholds: { warn: 80, crit: 95 } },
  { key: "mem", thresholds: { warn: 85, crit: 95 } },
  { key: "disk", thresholds: { warn: 90, crit: 97 } },
];

export function HardwareStatusPanel() {
  const t = useTranslations("command.hardwareStatusPanel");
  const tStrip = useTranslations("telemetryStrip");
  const status = useAgentSystemStore((s) => s.status);
  const resources = useAgentSystemStore((s) => s.resources);
  // The snapshot stays readable while the node is stale, but every reading in
  // it is marked last-known.
  const freshness = useFreshness();
  const stale = freshness.state === "stale" || freshness.state === "offline";

  if (!status) return <Card title={t("hardware")} icon={Cpu} state="loading" />;

  const board = status.board;
  const load = { cpu: resources?.cpu_percent, mem: resources?.memory_percent, disk: resources?.disk_percent };
  const temp = resources?.temperature ?? null;
  return (
    <Card
      title={t("hardware")}
      icon={Cpu}
      trailing={<span className="font-mono text-2xs text-text-tertiary">v{status.version}</span>}
      bodyClassName="gap-3"
    >
      <div>
        <p className="text-ui font-medium text-text-primary">{board?.name || t("unknownBoard")}</p>
        <p className="text-2xs text-text-tertiary">
          {[
            board?.soc,
            board?.arch,
            board?.tier != null && t("tier", { tier: board.tier }),
            board?.cpu_cores && t("cores", { count: board.cpu_cores }),
            board?.ram_mb && t("ram", { mb: board.ram_mb }),
            status.kernel_release && t("kernel", { release: status.kernel_release }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      <InstallChips status={status} />

      <div className="grid grid-cols-4 gap-2">
        {LOAD.map(({ key, thresholds }) => (
          <Stat
            key={key}
            surface="inset"
            label={tStrip(key)}
            value={load[key]?.toFixed(0)}
            unit="%"
            tone={toneAbove(load[key], thresholds)}
            stale={stale}
          />
        ))}
        <Stat
          surface="inset"
          label={tStrip("temp")}
          value={temp?.toFixed(0)}
          unit="°C"
          tone={toneAbove(temp, { warn: 70, crit: 80 })}
          stale={stale}
        />
      </div>

      <div>
        <FcLinkRow status={status} staleLabel={stale ? freshness.label : null} />
        <StatRow label={t("uptime")} value={formatDurationSeconds(status.uptime_seconds)} stale={stale} />
      </div>
    </Card>
  );
}

function InstallChips({ status }: { status: AgentStatus }) {
  const t = useTranslations("command.hardwareStatusPanel");
  const loaded = useAgentCapabilitiesStore((s) => s.loaded);
  const compute = useAgentCapabilitiesStore((s) => s.compute);
  const source = status.wfb_module_source;
  const install = status.install_status;
  const failedSteps = status.failed_steps ?? [];
  const installChip = install && <LinkChip tone={INSTALL_TONE[install]}>{t(`install.${install}`)}</LinkChip>;
  return (
    <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
      {loaded && (
        <LinkChip>
          {!compute.npu_available
            ? t("npuNone")
            : compute.npu_tops <= 0
              ? t("npuUnrated")
              : t("npu", { tops: compute.npu_tops, runtime: (compute.npu_runtime ?? "").toUpperCase() }).trim()}
        </LinkChip>
      )}
      {source && (
        <LinkChip>
          {t("radioModule.label", {
            source: Object.hasOwn(MODULE_SOURCES, source) ? t(`radioModule.${source}`) : source,
          })}
        </LinkChip>
      )}
      {failedSteps.length > 0 && (install === "degraded" || install === "failed") ? (
        <Tooltip
          multiline
          content={
            <div className="space-y-1">
              <p className="text-xs font-medium text-text-primary">{t("failedSteps")}</p>
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-text-secondary">
                {failedSteps.map((step) => (
                  <li key={step} className="font-mono break-words">
                    {step}
                  </li>
                ))}
              </ul>
            </div>
          }
        >
          {installChip}
        </Tooltip>
      ) : (
        installChip
      )}
      {status.install_version && (
        <span className="font-mono text-2xs text-text-tertiary">{t("build", { version: status.install_version })}</span>
      )}
    </div>
  );
}

/** The gated flight-controller truth: an open port that carries no MAVLink is
 * silent, never connected, and says how to fix it. */
function FcLinkRow({ status, staleLabel }: { status: AgentStatus; staleLabel: string | null }) {
  const tp = useTranslations("command.hardwareStatusPanel");
  const t = useTranslations("agent");
  const profile = useAgentCapabilitiesStore((s) => s.profile);
  const link = deriveMavlinkLink(status);
  // A node that flies nothing has no flight controller to miss.
  if (link.state === "down" && profile !== "drone") return null;
  const remediation = link.state === "silent" ? fcLinkRemediation(status) : null;
  let value: string;
  let tone: StatTone = "default";
  if (link.state === "alive") value = t("fcConnected");
  else if (link.state === "msp") value = mspFcLabel(link.state, status.fc_firmware) ?? t("fcConnected");
  else if (link.state === "silent") {
    value = t("fcLink.portOpenNoMavlink");
    tone = "warning";
  } else {
    value = t("fcDisconnected");
    tone = "error";
  }
  return (
    <>
      <StatRow
        text
        label={tp("fcLink")}
        value={staleLabel === null ? value : `${value} · ${t("fcLink.lastKnown", { age: staleLabel })}`}
        tone={tone}
        stale={staleLabel !== null}
      />
      {link.hasGatedTruth && link.state !== "msp" && staleLabel === null && (
        <StatRow
          text
          label={tp("lastHeartbeat")}
          value={link.mavlinkAlive ? heartbeatAgeLabel(link.heartbeatAgeS) : t("fcLink.noHeartbeat")}
          tone={link.mavlinkAlive ? "default" : "warning"}
          help={tp("timeSinceTheLastDecoded")}
        />
      )}
      {remediation && (
        <p className="mt-1 flex items-start gap-1.5 rounded-md bg-status-warning/10 px-2.5 py-1.5 text-2xs text-status-warning">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
          <span>{t(remediation.key, remediation.values)}</span>
        </p>
      )}
    </>
  );
}
