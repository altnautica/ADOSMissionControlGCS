"use client";

/**
 * @module command/settings/MavlinkRoutingSection
 * @description The node's MAVLink page. Read-only where the agent only reads:
 * the flight controller transport (the Overview's connection picker owns it)
 * and the endpoint list. The router's own ids are editable. Signing shows the
 * agent's capability and signed-frame counters, which only a direct connection
 * serves; keys are enrolled in the flight controller's Setup. There is no
 * require-signing switch because no firmware exposes one.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type {
  SigningCapability,
  SigningCounters,
} from "@/lib/agent/agent-api.generated";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { formatLogTime } from "../shared/LogViewer";
import { ConfigIntField, ConfigReadonlyRow, ReadoutRow } from "./ConfigFields";
import { useSettingsForm } from "./SettingsForm";
import { readConfigPath } from "./use-node-config";
import { useNodeDirectAgent } from "./use-node-direct-agent";

/** MAV_COMP_ID_AUTOPILOT1. The router shares the flight controller's system
 * id, so speaking as component 1 would make its heartbeats indistinguishable
 * from the autopilot's; 0 is the broadcast id. Neither is a valid router id. */
const AUTOPILOT_COMPONENT_ID = 1;

interface SectionProps {
  /** The signing reads go only to a connection attached to this node. */
  nodeDeviceId: string | null;
}

/** One configured MAVLink endpoint, as the agent's config carries it. Reads
 * are defensive: a malformed entry renders what it has, never a guess. */
interface EndpointEntry {
  type: string | null;
  host: string | null;
  port: number | null;
  enabled: boolean;
}

/** Parse the `mavlink.endpoints` config list. Returns null while the config
 * has not loaded (or carries no list) — distinct from a present-but-empty
 * list. */
export function parseEndpoints(
  config: Record<string, unknown> | null,
): EndpointEntry[] | null {
  const raw = readConfigPath(config, "mavlink.endpoints");
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
    .map((e) => ({
      type: typeof e.type === "string" && e.type.length > 0 ? e.type : null,
      host: typeof e.host === "string" && e.host.length > 0 ? e.host : null,
      port:
        typeof e.port === "number" && Number.isFinite(e.port) ? e.port : null,
      // Absent reads enabled (the agent's model default), an explicit false
      // reads disabled.
      enabled: e.enabled !== false,
    }));
}

/** The signing sub-surface load result. The agent always serves both signing
 * routes (`register/system.rs`); "failed" is any error reading them. */
type SigningLoad =
  | { state: "loading" }
  | { state: "failed" }
  | {
      state: "loaded";
      capability: SigningCapability;
      counters: SigningCounters | null;
    };

/** Agent capability-reason enum → readable text. Unknown reasons render the
 * agent's own token raw rather than a mislabel. */
function reasonLabel(t: (key: string) => string, reason: string): string {
  switch (reason) {
    case "ok":
      return t("signingReasonOk");
    case "fc_not_connected":
      return t("signingReasonFcNotConnected");
    case "firmware_not_supported":
      return t("signingReasonFirmwareNotSupported");
    case "firmware_px4_no_persistent_store":
      return t("signingReasonPx4NoStore");
    case "msp_protocol":
      return t("signingReasonMsp");
    default:
      return reason;
  }
}

export function MavlinkRoutingSection({ nodeDeviceId }: SectionProps) {
  const t = useTranslations("nodeSettings.mavlinkRouting");
  const { config, loading, setValue } = useSettingsForm();
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();

  // The router's ids are refused while armed. Ask once and resend the same
  // write with the override; a declined prompt writes nothing.
  const armedWrite = (key: string) => (value: string) =>
    withArmedOverride((force) =>
      force ? setValue(key, value, { force: true }) : setValue(key, value),
    );

  const [signing, setSigning] = useState<SigningLoad>({ state: "loading" });

  // Every load belongs to the client it started on. A newer load, or a switch
  // to another node's client, supersedes it, so a slow answer from the previous
  // node never lands on this node's page.
  const signingSeq = useRef(0);

  const loadSigning = useCallback(async () => {
    const seq = ++signingSeq.current;
    if (!client) return;
    setSigning({ state: "loading" });
    try {
      const capability = await client.getSigningCapability();
      const counters = await client.getSigningCounters().catch(() => null);
      if (seq !== signingSeq.current) return;
      setSigning({ state: "loaded", capability, counters });
    } catch {
      if (seq !== signingSeq.current) return;
      setSigning({ state: "failed" });
    }
  }, [client]);

  useEffect(() => {
    void loadSigning();
  }, [loadSigning]);

  const sourceOptions: Record<string, string> = {
    auto: t("sourceAuto"),
    serial: t("sourceSerial"),
    udp: t("sourceUdp"),
    tcp: t("sourceTcp"),
  };

  const endpoints = parseEndpoints(config);

  const signed = signing.state === "loaded" ? signing : null;
  const counters = signed?.counters?.observed === true ? signed.counters : null;
  const unread = !client
    ? t("signingRequiresLan")
    : signing.state === "failed"
      ? t("signingLoadFailed")
      : undefined;
  const count = (n: number | null) => (n === null ? null : String(n));

  return (
    <>
      <CardPairs>
        <Card title={t("transportTitle")} help={t("transportHint")}>
          <ConfigReadonlyRow
            text
            configKey="mavlink.source"
            label={t("sourceLabel")}
            format={(raw) =>
              typeof raw === "string" && raw.length > 0 ? (sourceOptions[raw] ?? raw) : null
            }
          />
          <ConfigReadonlyRow configKey="mavlink.serial_port" label={t("portLabel")} />
          <ConfigReadonlyRow configKey="mavlink.baud_rate" label={t("baudLabel")} />
        </Card>
        <Card title={t("identityTitle")}>
          <ConfigIntField
            configKey="mavlink.system_id"
            label={t("systemIdLabel")}
            help={t("systemIdHint")}
            min={1}
            max={255}
            write={armedWrite("mavlink.system_id")}
          />
          <ConfigIntField
            configKey="mavlink.component_id"
            label={t("componentIdLabel")}
            help={t("componentIdHint")}
            min={AUTOPILOT_COMPONENT_ID + 1}
            max={255}
            write={armedWrite("mavlink.component_id")}
          />
        </Card>
        <Card
          title={t("endpointsTitle")}
          state={endpoints?.length ? "ready" : loading ? "loading" : "empty"}
          emptyText={endpoints ? t("endpointsEmpty") : t("endpointsNotReported")}
        >
          {endpoints?.map((e, idx) => (
            <ReadoutRow
              key={`${e.type ?? "endpoint"}-${e.port ?? idx}`}
              label={e.type ?? t("endpointFallbackType")}
              value={`${e.host ?? "?"}:${e.port ?? "?"} · ${
                e.enabled ? t("endpointEnabled") : t("endpointDisabled")
              }`}
            />
          ))}
        </Card>
        <Card
          title={t("signingTitle")}
          help={t("signingEnrollHint")}
          state={unread ? "empty" : signed ? "ready" : "loading"}
          emptyText={unread}
        >
          {signed && (
            <>
              <ReadoutRow
                text
                label={t("signingCapabilityLabel")}
                value={
                  signed.capability.supported
                    ? t("signingSupported")
                    : reasonLabel(t, signed.capability.reason)
                }
              />
              {signed.capability.firmware_name && (
                <ReadoutRow
                  label={t("signingFirmwareLabel")}
                  value={[signed.capability.firmware_name, signed.capability.firmware_version].filter(Boolean).join(" ")}
                />
              )}
              {counters === null ? (
                // No signing observer on the agent: nothing was measured.
                <ReadoutRow text label={t("signingCountersLabel")} value={t("signingNotMeasured")} />
              ) : (
                <>
                  <ReadoutRow label={t("signingTxLabel")} value={count(counters.tx_signed_count) ?? t("signingNotMeasured")} />
                  <ReadoutRow label={t("signingRxLabel")} value={count(counters.rx_signed_count) ?? t("signingNotMeasured")} />
                  <ReadoutRow
                    label={t("signingLastRxLabel")}
                    value={
                      counters.last_signed_rx_at != null
                        ? formatLogTime(new Date(counters.last_signed_rx_at * 1000).toISOString())
                        : t("signingNoneSeen")
                    }
                  />
                </>
              )}
            </>
          )}
        </Card>
      </CardPairs>
      {armedOverrideDialog}
    </>
  );
}
