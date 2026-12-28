"use client";

/**
 * @module node-detail/CommandPathChip
 * @description How commands reach the flight controller through this node's
 * agent, behind one header chip: the FC system id with the identity
 * reconciler's outcome, the proxy edges the router holds, injector
 * arbitration, the agent's signing state and how its services run. The chip
 * turns amber when one of them needs attention (unsigned traffic the
 * controller rejects, video encoded on the CPU, a system id on its way).
 *
 * Read from `/api/status/full` on the attached LAN agent only: the system
 * store holds one focused agent, and another node's verdicts must never be
 * painted on this one. Polled while mounted and visible.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import { useCallback, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Cpu, Waypoints } from "lucide-react";
import {
  AGENT_SIGNING_COPY,
  FC_IDENTITY_OUTCOME_COPY,
  INJECTOR_ARBITRATION_COPY,
  type AgentDiagnostics,
  type ProxyListening,
} from "@/lib/agent/agent-diagnostics";
import { withLocale } from "@/components/layout/LocaleGroup";
import { Popover } from "@/components/ui/popover";
import { StatRow } from "@/components/ui/stat";
import { usePoll } from "@/hooks/use-poll";
import { cn } from "@/lib/utils";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useAgentConnectionStore } from "@/stores/agent-connection";

const UnsignedRiskBanner = dynamic(
  withLocale(["fc"], () =>
    import("@/components/fc/security/signing/UnsignedRiskBanner").then((m) => m.UnsignedRiskBanner),
  ),
  { ssr: false },
);

const POLL_MS = 5_000;

type T = ReturnType<typeof useTranslations>;

function proxySummary(proxy: ProxyListening | null, t: T): string | null {
  if (!proxy) return null;
  const edge = (flag: boolean | null) =>
    t(flag === null ? "edgeUnknown" : flag ? "edgeListening" : "edgeClosed");
  const udp =
    proxy.udp.length === 0
      ? t("edgeNone")
      : t("edgeSome", { up: proxy.udp.filter(Boolean).length, total: proxy.udp.length });
  const ws = proxy.ws === null ? t("edgeNotConfigured") : edge(proxy.ws);
  return `TCP ${edge(proxy.tcp)} · UDP ${udp} · WS ${ws}`;
}

function identitySummary(d: AgentDiagnostics, t: T): string | null {
  const id = d.fcSystemId === null ? null : String(d.fcSystemId);
  const verdict = d.fcIdentity;
  if (!verdict?.outcome) return id;
  const copy = FC_IDENTITY_OUTCOME_COPY[verdict.outcome] ?? verdict.outcome;
  const wanted =
    verdict.wantedSystemId !== null && verdict.wantedSystemId !== d.fcSystemId
      ? ` ${t("slotWants", { id: verdict.wantedSystemId })}`
      : "";
  return `${id ?? t("notReported")} · ${copy}${wanted}`;
}

/** The rows and notices for one diagnostics reading. Exported for tests. */
export function CommandPathView({ diagnostics: d }: { diagnostics: AgentDiagnostics }) {
  const t = useTranslations("nodeHeader.commandPath");
  const runtimeMode = useAgentCapabilitiesStore((s) => s.runtimeMode);
  const known = (table: Record<string, string>, value: string | null) =>
    value === null ? null : (table[value] ?? value);
  const drops =
    d.auxUplinkQueueFullDropped === null && d.auxUplinkPartialDropped === null
      ? null
      : t("drops", { full: d.auxUplinkQueueFullDropped ?? "—", partial: d.auxUplinkPartialDropped ?? "—" });
  const rows: Array<[string, string | null]> = [
    [t("fcSystemId"), identitySummary(d, t)],
    [t("fcDevice"), d.fcDevice ?? null],
    [t("proxy"), proxySummary(d.proxy, t)],
    [t("arbitration"), known(INJECTOR_ARBITRATION_COPY, d.injectorArbitration)],
    [t("signing"), known(AGENT_SIGNING_COPY, d.agentSigning)],
    [t("precedence"), d.swarmPrecedence === "operator" ? t("precedenceOperator") : d.swarmPrecedence],
    [t("auxDrops"), drops],
    [t("services"), runtimeMode ? t(`runtime.${runtimeMode}`) : null],
  ];
  return (
    <div className="flex flex-col gap-2">
      <UnsignedRiskBanner risk={d.unsignedRejectedRisk} />
      {d.fcIdentity?.note && (
        <p role="status" className="text-xs text-status-warning">
          {d.fcIdentity.note}
        </p>
      )}
      {d.encoderForcedSoftware === true && (
        <p className="flex items-center gap-1.5 text-xs text-status-warning">
          <Cpu size={13} aria-hidden />
          {t("softwareEncode")}
        </p>
      )}
      <div>
        {rows.map(([label, value]) => (
          <StatRow key={label} label={label} value={value ?? t("notReported")} text tone={value ? "default" : "muted"} />
        ))}
      </div>
    </div>
  );
}

/** This node's latest diagnostics, or null while its agent is not the attached one. */
function useAgentDiagnostics(agentDeviceId: string | null): AgentDiagnostics | null {
  const client = useAgentConnectionStore((s) => s.client);
  const attachedDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  const own = agentDeviceId !== null && attachedDeviceId === agentDeviceId;
  const [reading, setReading] = useState<{ client: unknown; value: AgentDiagnostics } | null>(null);

  const poll = useCallback(
    async (signal: AbortSignal) => {
      try {
        const next = await client?.getAgentDiagnostics();
        if (!signal.aborted && next) setReading({ client, value: next });
      } catch {
        // A missed poll keeps the last reading; the next round retries.
      }
    },
    [client],
  );
  usePoll({ fn: poll, intervalMs: POLL_MS, enabled: own && client !== null });

  return own && reading?.client === client ? reading.value : null;
}

export function CommandPathChip({ agentDeviceId }: { agentDeviceId: string | null }) {
  const t = useTranslations("nodeHeader.commandPath");
  const diagnostics = useAgentDiagnostics(agentDeviceId);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  if (!diagnostics) return null;
  const attention = diagnostics.unsignedRejectedRisk === true || diagnostics.encoderForcedSoftware === true ||
    Boolean(diagnostics.fcIdentity?.note);
  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-attention={attention || undefined}
        title={t("title")}
        className={cn(
          "flex h-6 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-2xs font-medium transition-colors duration-press focus-ring",
          attention
            ? "bg-status-warning/15 text-status-warning hover:bg-status-warning/25"
            : "bg-bg-tertiary/60 text-text-secondary hover:text-text-primary",
        )}
      >
        <Waypoints size={12} aria-hidden />
        {/* Icon alone where the header would otherwise wrap to a second row. */}
        <span className="sr-only min-[1400px]:not-sr-only">{t("title")}</span>
      </button>
      <Popover anchorRef={anchorRef} open={open} onOpenChange={setOpen} ariaLabel={t("title")} className="w-96 p-3">
        <CommandPathView diagnostics={diagnostics} />
      </Popover>
    </>
  );
}
