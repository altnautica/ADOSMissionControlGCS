"use client";

/**
 * @module fc/visuals/FcSourceVisual
 * @description The companion and the flight controller with the link the
 * agent reports between them: which port, and whether a heartbeat comes over
 * it. A report that has gone stale is not drawn as a link.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useFreshness } from "@/lib/agent/freshness";
import { deriveMavlinkLink } from "@/lib/agent/mavlink-link";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { Label, VisualFrame } from "./VisualFrame";

const LINE = {
  alive: "stroke-status-success",
  msp: "stroke-status-success",
  silent: "stroke-status-warning",
  down: "stroke-status-error",
  unknown: "stroke-border-strong",
} as const;

export function FcSourceVisual() {
  const t = useTranslations("fcVisuals.source");
  const tPicker = useTranslations("command.fcSourcePicker");
  const status = useAgentSystemStore((s) => s.status);
  const live = useFreshness().state === "live";
  const state = status && live ? deriveMavlinkLink(status).state : "unknown";
  const works = state === "alive" || state === "msp";
  const says = t(state);
  return (
    <VisualFrame label={t("label", { state: says })}>
      {([[14, t("node")], [270, t("vehicle")]] as const).map(([x, name]) => (
        <g key={x}>
          <rect x={x} y={100} width={116} height={100} rx={12} className="fill-bg-tertiary stroke-border-strong" strokeWidth={1.5} />
          <Label x={x + 58} y={150} size={13} tone="ink">{name}</Label>
        </g>
      ))}
      <path d="M130 150H270" className={LINE[state]} strokeWidth={4} strokeDasharray={works ? undefined : "6 6"} />
      <Label x={200} y={132}>{status?.fc_port ?? (status?.fc_source ? tPicker(`sources.${status.fc_source}`) : "")}</Label>
      <Label x={200} y={170}>{status?.fc_baud ? t("speed", { baud: status.fc_baud }) : ""}</Label>
      <Label x={200} y={234} size={13} tone="ink">{says}</Label>
    </VisualFrame>
  );
}
