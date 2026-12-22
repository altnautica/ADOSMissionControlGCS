"use client";

/**
 * @module FcSourcePicker
 * @description Picks where the agent finds the flight controller (auto,
 * serial, UDP or TCP) and, for serial, the device and speed. It writes the
 * agent's configuration, then says from the status poll whether a heartbeat
 * decoded, or a port is open but silent. The write goes straight to the agent,
 * so without a direct connection the picker says it cannot.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { Row } from "@/components/fc/workbench/controls";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, type SelectOption } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { directClientForNode } from "@/lib/agent/config-access";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { deriveMavlinkLink, heartbeatAgeLabel } from "@/lib/agent/mavlink-link";
import { useFreshness } from "@/lib/agent/freshness";
import type { FcSource } from "@/lib/agent/types";
import type { MavlinkPort } from "@/lib/agent/agent-api.generated";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { AgentArmedRefusal, armedRefusalReason } from "@/lib/agent/agent-client/transport";

const SOURCES = ["auto", "serial", "udp", "tcp"] as const satisfies readonly FcSource[];

const BAUD_OPTIONS: SelectOption[] = [
  "57600",
  "115200",
  "230400",
  "460800",
  "921600",
  "1500000",
].map((b) => ({ value: b, label: b }));

export interface FcSourcePickerProps {
  /** The node this picker is rendered for. The apply path WRITES this node's
   * `mavlink.*` config, so it uses the attached client only when that client
   * serves this node — the connection store tracks the FOCUSED node and lags
   * the render, and re-pointing a different aircraft's FC source is not a
   * recoverable mistake from the GCS. */
  nodeDeviceId: string | null;
}

export function FcSourcePicker({ nodeDeviceId }: FcSourcePickerProps) {
  const t = useTranslations("command.fcSourcePicker");
  const storeClient = useAgentConnectionStore((s) => s.client);
  const attachedDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  const status = useAgentSystemStore((s) => s.status);
  const statusUpdatedAt = useAgentSystemStore((s) => s.lastUpdatedAt);
  const freshness = useFreshness();

  // The port enumeration and the FC-source write are both direct-only agent
  // endpoints (the server-side config proxy forwards a fixed path map that
  // does not include `/api/mavlink/ports`), so this surface needs the client
  // itself — and only when it is this node's.
  const client = directClientForNode(
    storeClient,
    attachedDeviceId,
    nodeDeviceId,
  );

  const [ports, setPorts] = useState<MavlinkPort[]>([]);
  const [source, setSource] = useState<FcSource>("auto");
  const [serialPort, setSerialPort] = useState<string>("");
  const [baud, setBaud] = useState<string>("115200");
  const [applying, setApplying] = useState(false);
  // The choice the last successful Apply wrote, stamped with the wall-clock
  // time the agent accepted it. "Validated" is only claimed for a live status
  // received after that time whose source/port match this choice.
  const [appliedChoice, setAppliedChoice] = useState<{
    source: FcSource;
    port: string | null;
    at: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();
  const [loadingPorts, setLoadingPorts] = useState(false);
  const [portsError, setPortsError] = useState<string | null>(null);
  // Bumped on every enumeration and on a node/client change, so a late
  // response for an earlier node never lands in this node's form.
  const portsGenRef = useRef(0);

  // Seed the picker from the agent's reported source/port/baud once known, so
  // it reflects reality rather than always defaulting to "auto". Only seeds
  // until the operator first edits (the ref guards against clobbering edits on
  // every poll).
  //
  // The seed ref is RESET when `nodeDeviceId` changes. Without that, the ref
  // was set on the first non-null status and short-circuited forever while
  // `client` DID re-resolve to the new node — so switching node A → B kept A's
  // source/port/baud in the form and Apply wrote A's FC binding to B. That is
  // not a recoverable mistake from the GCS.
  const seededRef = useRef(false);
  const seenNodeRef = useRef(nodeDeviceId);
  if (seenNodeRef.current !== nodeDeviceId) {
    seenNodeRef.current = nodeDeviceId;
    seededRef.current = false;
  }
  useEffect(() => {
    // Clear the form on a node switch so a stale value cannot survive into the
    // window before the new node's status arrives.
    setSource("auto");
    setSerialPort("");
    setBaud("115200");
    setAppliedChoice(null);
    setError(null);
    setPorts([]);
    setPortsError(null);
  }, [nodeDeviceId]);
  useEffect(() => {
    if (seededRef.current || !status) return;
    if (status.fc_source) setSource(status.fc_source);
    if (status.fc_port) setSerialPort(status.fc_port);
    if (status.fc_baud) setBaud(String(status.fc_baud));
    seededRef.current = true;
  }, [status]);

  const loadPorts = useCallback(async () => {
    const gen = ++portsGenRef.current;
    if (!client || typeof client.getMavlinkPorts !== "function") return;
    setLoadingPorts(true);
    setPortsError(null);
    try {
      const list = await client.getMavlinkPorts();
      if (gen !== portsGenRef.current) return;
      setPorts(list);
      // Default the serial port to the first detected device when none is set.
      setSerialPort((prev) => prev || list[0]?.path || "");
    } catch (err) {
      if (gen !== portsGenRef.current) return;
      setPorts([]);
      setPortsError(err instanceof Error ? err.message : String(err));
    } finally {
      if (gen === portsGenRef.current) setLoadingPorts(false);
    }
  }, [client]);

  useEffect(() => {
    void loadPorts();
    // Invalidate any enumeration still in flight for the previous client.
    return () => {
      portsGenRef.current += 1;
    };
  }, [loadPorts]);

  const apply = useCallback(async () => {
    // Apply is disabled without a client.
    if (!client) return;
    setApplying(true);
    setAppliedChoice(null);
    setError(null);
    try {
      // Throws when the agent rejected a value or could not write it to disk,
      // so "applied" below is never claimed for a change that did not land.
      // While armed the agent refuses the first key before anything lands; the
      // operator confirms once and the whole source/port/baud sequence is
      // resent with the override, so it never applies half-way.
      await withArmedOverride((force) =>
        client.setMavlinkSource(source, {
          serialPort: source === "serial" ? serialPort || undefined : undefined,
          baudRate: source === "serial" ? Number(baud) : undefined,
          ...(force ? { force: true } : {}),
        }),
      );
      setAppliedChoice({
        source,
        port: source === "serial" ? serialPort || null : null,
        at: Date.now(),
      });
      // The router re-binds asynchronously; the live indicator below reads the
      // status poll, so no manual refresh is needed.
    } catch (err) {
      setError(err instanceof AgentArmedRefusal ? armedRefusalReason(err) : err instanceof Error ? err.message : String(err));
    } finally {
      setApplying(false);
    }
  }, [client, source, serialPort, baud, withArmedOverride]);

  const link = deriveMavlinkLink(status);
  // The status must be live, and after an Apply it must be a poll received
  // after the write that reports the applied source (and port, for serial).
  // A pre-apply or frozen snapshot never reads as "validated".
  const statusLive = freshness.state === "live";
  const reflectsApply =
    appliedChoice === null ||
    (statusUpdatedAt !== null &&
      statusUpdatedAt > appliedChoice.at &&
      status?.fc_source === appliedChoice.source &&
      (appliedChoice.port === null || status?.fc_port === appliedChoice.port));
  const statusConfirmed = statusLive && reflectsApply;

  const portOptions: SelectOption[] =
    ports.length > 0
      ? ports.map((p) => ({
          value: p.path,
          label: p.path,
          description: p.description || undefined,
        }))
      : serialPort
        ? [{ value: serialPort, label: serialPort }]
        : [];

  const portsPlaceholder = loadingPorts ? t("scanning") : portsError !== null ? t("portsUnknown") : t("noPorts");
  return (
    <Card title={t("fcSource")} className="h-auto">
      <Row label={t("source")}>
        <div className="min-w-0 flex-1">
          <Select
            compact
            ariaLabel={t("source")}
            options={SOURCES.map((value) => ({ value, label: t(`sources.${value}`), description: t(`sourceHelp.${value}`) }))}
            value={source}
            onChange={(v) => {
              setSource(v as FcSource);
              setAppliedChoice(null);
            }}
          />
        </div>
      </Row>
      {source === "serial" && (
        <>
          <Row label={t("port")}>
            <div className="min-w-0 flex-1">
              <Select
                compact
                ariaLabel={t("port")}
                options={portOptions}
                value={serialPort}
                placeholder={portsPlaceholder}
                onChange={(v) => {
                  setSerialPort(v);
                  setAppliedChoice(null);
                }}
              />
            </div>
            <Button variant="ghost" size="icon" aria-label={t("rescanSerialPorts")} title={t("rescanSerialPorts")} disabled={!client || loadingPorts} onClick={() => void loadPorts()}>
              <RefreshCw size={14} aria-hidden className={cn(loadingPorts && "animate-spin")} />
            </Button>
          </Row>
          {portsError !== null && <p className="text-xs text-status-warning">{t("portsFailed", { reason: portsError })}</p>}
          <Row label={t("baud")}>
            <div className="min-w-0 flex-1">
              <Select
                compact
                ariaLabel={t("baud")}
                options={BAUD_OPTIONS}
                value={baud}
                onChange={(v) => {
                  setBaud(v);
                  setAppliedChoice(null);
                }}
              />
            </div>
          </Row>
        </>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button
          loading={applying}
          disabled={!client || applying || (source === "serial" && !serialPort)}
          onClick={() => void apply()}
        >
          {t("apply")}
        </Button>
        {/* The status poll says whether the link proved itself, not just that
            the choice was written. */}
        {!statusConfirmed ? (
          (appliedChoice !== null || status) && (
            <LinkNote busy tone="text-text-tertiary">
              {appliedChoice !== null ? t("waitingReport") : t("waitingStatus")} {t("lastStatus", { age: freshness.label })}
            </LinkNote>
          )
        ) : link.state === "msp" ? (
          // An MSP board never sends a MAVLink heartbeat; reachable is enough.
          <LinkNote tone="text-status-success">{t("mspLinkActive")}</LinkNote>
        ) : link.mavlinkAlive ? (
          <LinkNote tone="text-status-success">{t("validated", { age: heartbeatAgeLabel(link.heartbeatAgeS) })}</LinkNote>
        ) : link.transportOpen && (
          <LinkNote busy tone="text-status-warning">{t("waitingMavlink")}</LinkNote>
        )}
      </div>
      {!client && <p className="mt-2 text-xs text-text-tertiary">{t("noWritePath")}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-status-error">{error}</p>}
      {armedOverrideDialog}
    </Card>
  );
}

function LinkNote({ busy, tone, children }: { busy?: boolean; tone: string; children: ReactNode }) {
  const Icon = busy ? Loader2 : CheckCircle2;
  return (
    <span role="status" className={cn("flex items-center gap-1.5 text-xs", tone)}>
      <Icon size={14} aria-hidden className={cn("shrink-0", busy && "animate-spin")} />
      <span>{children}</span>
    </span>
  );
}
