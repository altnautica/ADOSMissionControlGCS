"use client";

/**
 * @module command/settings/DiscoverySection
 * @description How the node announces itself: the mDNS switch, and the names
 * and links the node itself reports. Every name is shown as the node sent it;
 * nothing here is built by the app, because a built name may not resolve.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";
import type { SetupAccessUrl } from "@/lib/agent/agent-api.generated";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { ConfigReadonlyRow, ConfigToggleField, ReadoutRow } from "./ConfigFields";
import { useNodeDirectAgent } from "./use-node-direct-agent";

/** The slice of the agent's setup report this page renders. */
interface AdvertisedReach {
  hostname: string;
  mdnsHost: string;
  apiPort: number;
  localIps: string[];
  accessUrls: SetupAccessUrl[];
}

type ReachLoad =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "loaded"; reach: AdvertisedReach };

export function DiscoverySection({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const t = useTranslations("nodeSettings.discovery");
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  // A report belongs to the client it was requested from; an answer from the
  // previously attached node is dropped.
  const clientRef = useRef(client);
  useEffect(() => {
    clientRef.current = client;
  }, [client]);
  const [load, setLoad] = useState<ReachLoad>({ state: "loading" });

  const refresh = useCallback(async () => {
    if (!client) return;
    try {
      const status = await client.getSetupStatus();
      if (clientRef.current !== client) return;
      setLoad({
        state: "loaded",
        reach: {
          hostname: status.network.hostname,
          mdnsHost: status.network.mdns_host,
          apiPort: status.network.api_port,
          localIps: status.network.local_ips,
          accessUrls: status.access_urls,
        },
      });
    } catch {
      if (clientRef.current !== client) return;
      setLoad({ state: "failed" });
    }
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const reach = load.state === "loaded" ? load.reach : null;
  const unread = !client ? t("requiresLan") : load.state === "failed" ? t("loadFailed") : undefined;
  const readState = unread ? "empty" : reach ? "ready" : "loading";
  const urls = reach?.accessUrls ?? [];

  return (
    <CardPairs>
      <Card title={t("announceTitle")}>
        <ConfigToggleField configKey="discovery.mdns_enabled" label={t("mdnsLabel")} help={t("mdnsHint")} />
        <ConfigReadonlyRow configKey="discovery.service_type" label={t("serviceTypeLabel")} />
      </Card>
      <Card
        title={t("advertisedTitle")}
        help={t("advertisedHint")}
        state={readState}
        emptyText={unread}
        trailing={client && (
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={12} />}
            disabled={load.state === "loading"}
            onClick={() => {
              setLoad({ state: "loading" });
              void refresh();
            }}
          >
            {t("refresh")}
          </Button>
        )}
      >
        {reach && (
          <>
            <ReadoutRow label={t("hostnameLabel")} value={reach.hostname || null} />
            <ReadoutRow label={t("mdnsHostLabel")} value={reach.mdnsHost || null} />
            <ReadoutRow label={t("apiPortLabel")} value={Number.isFinite(reach.apiPort) ? String(reach.apiPort) : null} />
            <ReadoutRow label={t("localIpsLabel")} value={reach.localIps.join(", ") || null} />
          </>
        )}
      </Card>
      <Card
        title={t("urlsTitle")}
        state={readState === "ready" && urls.length === 0 ? "empty" : readState}
        emptyText={unread ?? t("urlsEmpty")}
        bodyClassName="gap-1"
      >
        {urls.map((u, idx) => (
          <div key={`${u.kind}-${u.url}-${idx}`} className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-md bg-bg-tertiary/50 px-3 py-1.5">
            <span className="flex items-center gap-1.5 text-xs text-text-secondary">
              {u.label}
              {u.primary && <Badge variant="info" size="sm">{t("primaryBadge")}</Badge>}
            </span>
            <span className="min-w-0 font-mono text-xs break-all text-text-primary">{u.url}</span>
          </div>
        ))}
      </Card>
    </CardPairs>
  );
}
