"use client";

/**
 * @module command/settings/remote-access/CloudflareTunnelSection
 * @description The Cloudflare tunnel alternative to Tailscale: provider and
 * on/off are config writes (the node starts and enables its tunnel service
 * when the provider is Cloudflare and the tunnel is on, and stops it
 * otherwise), and the status row is the node's own report of that service, so
 * a start or stop that did not land reads as such.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import type { SetupStatus } from "@/lib/agent/agent-api.generated";
import {
  ConfigSelectField,
  ConfigToggleField,
  ReadoutRow,
} from "../ConfigFields";
import { PollFailureNote } from "../Section";
import { useSettingsForm } from "../SettingsForm";
import { readConfigPath } from "../use-node-config";
import { useNodeDirectAgent } from "../use-node-direct-agent";

type TunnelStatus = SetupStatus["remote_access"]["status"];

/** How often the tunnel report is re-read. The node starts or stops the
 * tunnel service after a config write without waiting on it, so the report
 * catches up on the next read. */
const TUNNEL_POLL_MS = 5000;

/** The Cloudflare tunnel publishes these reach endpoints once provisioned. */
const TUNNEL_URL_KEYS = [
  ["remote_access.cloudflare.setup_url", "setupUrlLabel"],
  ["remote_access.cloudflare.api_url", "apiUrlLabel"],
  ["remote_access.cloudflare.video_whep_url", "videoUrlLabel"],
  ["remote_access.cloudflare.mavlink_ws_url", "mavlinkUrlLabel"],
] as const;

/** The node's own report of its tunnel service, read from its setup status
 * over a connection attached to this node. Null while unread or when there
 * is no direct connection; `failed` when the newest read did not answer. */
function useTunnelStatus(nodeDeviceId: string | null): {
  status: TunnelStatus | null;
  error: string | null;
  reachable: boolean;
  failed: boolean;
  fetchedAt: number | null;
} {
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const [read, setRead] = useState<{
    client: unknown;
    status: TunnelStatus;
    error: string;
    fetchedAt: number;
  } | null>(null);
  const [failedClient, setFailedClient] = useState<unknown>(null);
  useEffect(() => {
    if (!client) return;
    let current = true;
    const load = () => {
      client
        .getSetupStatus()
        .then((s) => {
          if (current) {
            setRead({
              client,
              status: s.remote_access.status,
              error: s.remote_access.error,
              fetchedAt: Date.now(),
            });
            setFailedClient(null);
          }
        })
        .catch(() => {
          if (current) setFailedClient(client);
        });
    };
    load();
    const timer = setInterval(load, TUNNEL_POLL_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [client]);
  // A report read from a previously attached node never renders here.
  const mine = read !== null && read.client === client ? read : null;
  return {
    status: mine?.status ?? null,
    error: mine?.error ? mine.error : null,
    reachable: client !== null,
    failed: client !== null && failedClient === client,
    fetchedAt: mine?.fetchedAt ?? null,
  };
}

export function CloudflareTunnelSection({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const t = useTranslations("remoteAccess.cloudflare");
  const { config } = useSettingsForm();
  const tunnel = useTunnelStatus(nodeDeviceId);

  return (
    <Card title={t("title")} help={t("blurb")}>
      <ConfigSelectField
        configKey="remote_access.provider"
        label={t("providerLabel")}
        help={t("providerHint")}
        options={[
          { value: "none", label: t("optionNone") },
          { value: "cloudflare", label: t("optionCloudflare") },
        ]}
      />
      {/* Turning the tunnel off takes the node off the internet, which also
          cuts an operator who is reaching it through that tunnel. */}
      <ConfigToggleField
        configKey="remote_access.cloudflare.enabled"
        label={t("enabledLabel")}
        help={t("activeHint")}
        confirm={(on) => on ? null : {
          title: t("offConfirmTitle"),
          message: t("offConfirmMessage"),
          confirmLabel: t("offConfirmAction"),
        }}
      />
      <ReadoutRow
        text
        label={t("statusLabel")}
        help={t("statusHint")}
        value={
          !tunnel.reachable
            ? t("statusNotMeasured")
            : tunnel.status === null
              ? t("statusUnknown")
              : t(`status_${tunnel.status}`)
        }
      />
      <PollFailureNote failed={tunnel.failed} fetchedAt={tunnel.fetchedAt} message={t("statusReadFailed")} />
      {tunnel.error && <p className="text-xs text-status-error">{tunnel.error}</p>}
      {TUNNEL_URL_KEYS.map(([key, labelKey]) => {
        const url = readConfigPath(config, key);
        return typeof url === "string" && url.length > 0 ? (
          <div key={key} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5">
            <span className="text-ui text-text-secondary">{t(labelKey)}</span>
            <span className="min-w-0 font-mono text-xs break-all text-text-primary">{url}</span>
          </div>
        ) : null;
      })}
    </Card>
  );
}
