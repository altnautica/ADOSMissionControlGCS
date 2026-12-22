"use client";

/**
 * @module command/settings/remote-access/RemoteAccessPage
 * @description The node's Remote access page: Tailscale (install, put the node
 * on the operator's tailnet, publish it over HTTPS) beside the Cloudflare
 * tunnel as the alternative.
 * @license GPL-3.0-only
 */

import { CardPairs } from "@/components/command/nodes/CardPairs";
import { CloudflareTunnelSection } from "./CloudflareTunnelSection";
import { TailscaleCard } from "./TailscaleCard";

export function RemoteAccessPage({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  return (
    <CardPairs>
      <TailscaleCard nodeDeviceId={nodeDeviceId} />
      <CloudflareTunnelSection nodeDeviceId={nodeDeviceId} />
    </CardPairs>
  );
}
