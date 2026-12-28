// Network surface: AP, ethernet, WiFi client, modem, uplink priority, share-uplink, and the uplink event stream.

import type {
  ApView,
  ApUpdate,
  EthernetConfig,
  EthernetConfigUpdate,
  FleetRouterUpdate,
  FleetRouterView,
  ModemDetailStatus,
  ModemView,
  ModemUpdate,
  NetworkStatus,
  ShareUplinkResult,
  UplinkEvent,
  UplinkPriorityConfig,
  WifiJoinResult,
  WifiLeaveResult,
  WifiScanResponse,
} from "./types";
import { AGENT_ROUTES } from "@/lib/agent/agent-api.generated";
import { withForceQuery, type ArmedOverrideOptions } from "@/lib/agent/agent-client/transport";
import { WIFI_COMMAND_TIMEOUT_MS } from "@/lib/agent/agent-client/timeout";
import { gsRequest, type RequestContext } from "./request";
import { subscribeWebSocket } from "./ws";

export function getNetwork(ctx: RequestContext): Promise<NetworkStatus> {
  return gsRequest<NetworkStatus>(ctx, "/api/v1/ground-station/network");
}

/** Save and apply the access point's settings. A start waits for the radio to
 * come up, so the request gets the Wi-Fi command deadline. */
export function setAp(ctx: RequestContext, update: ApUpdate, opts?: ArmedOverrideOptions): Promise<ApView> {
  return gsRequest<ApView>(
    ctx,
    withForceQuery("/api/v1/ground-station/network/ap", opts),
    { method: "PUT", body: JSON.stringify(update) },
    WIFI_COMMAND_TIMEOUT_MS,
  );
}

/** The router the fleet can join beside the hotspot. A node without the route
 * answers 404. */
export function getFleetRouter(ctx: RequestContext): Promise<FleetRouterView> {
  const route = AGENT_ROUTES.getV1GroundStationNetworkFleetRouter;
  return gsRequest<FleetRouterView>(ctx, route.path, { schema: route.response });
}

/** Save the router's settings; the answer is the router after the change. */
export function setFleetRouter(
  ctx: RequestContext,
  update: FleetRouterUpdate,
  opts?: ArmedOverrideOptions,
): Promise<FleetRouterView> {
  const route = AGENT_ROUTES.putV1GroundStationNetworkFleetRouter;
  return gsRequest<FleetRouterView>(ctx, withForceQuery(route.path, opts), {
    method: route.method,
    body: JSON.stringify(update),
    schema: route.response,
  });
}

/**
 * Get Ethernet config. Returns 404 AgentHttpError until the
 * agent endpoint ships.
 */
export function getEthernetConfig(ctx: RequestContext): Promise<EthernetConfig> {
  return gsRequest<EthernetConfig>(ctx, "/api/v1/ground-station/network/ethernet");
}

/**
 * Set Ethernet config. Returns 404 AgentHttpError until the
 * agent endpoint ships.
 */
export function setEthernetConfig(
  ctx: RequestContext,
  update: EthernetConfigUpdate,
  opts?: ArmedOverrideOptions,
): Promise<EthernetConfig> {
  return gsRequest<EthernetConfig>(ctx, withForceQuery("/api/v1/ground-station/network/ethernet", opts), {
    method: "PUT",
    body: JSON.stringify(update),
  });
}

export function scanWifiClient(ctx: RequestContext, timeoutS = 10): Promise<WifiScanResponse> {
  const q = encodeURIComponent(String(timeoutS));
  return gsRequest<WifiScanResponse>(
    ctx,
    `/api/v1/ground-station/network/client/scan?timeout_s=${q}`,
    undefined,
    WIFI_COMMAND_TIMEOUT_MS,
  );
}

/** Join a network. `takeRadio` stops the access point holding the Wi-Fi radio
 * (body `force`); `opts.force` is the armed override, a separate answer. */
export function joinWifiClient(
  ctx: RequestContext,
  ssid: string,
  passphrase?: string,
  takeRadio?: boolean,
  opts?: ArmedOverrideOptions,
): Promise<WifiJoinResult> {
  const body: Record<string, unknown> = { ssid };
  if (passphrase !== undefined) body.passphrase = passphrase;
  if (takeRadio) body.force = true;
  return gsRequest<WifiJoinResult>(
    ctx,
    withForceQuery("/api/v1/ground-station/network/client/join", opts),
    { method: "PUT", body: JSON.stringify(body) },
    WIFI_COMMAND_TIMEOUT_MS,
  );
}

export function leaveWifiClient(ctx: RequestContext, opts?: ArmedOverrideOptions): Promise<WifiLeaveResult> {
  return gsRequest<WifiLeaveResult>(
    ctx,
    withForceQuery("/api/v1/ground-station/network/client", opts),
    { method: "DELETE" },
    WIFI_COMMAND_TIMEOUT_MS,
  );
}

export function getModem(ctx: RequestContext): Promise<ModemView> {
  return gsRequest<ModemView>(ctx, "/api/v1/ground-station/network/modem");
}

/** Persist the modem config; the agent answers with the same view the read
 * route serves, over the freshly-persisted config. */
export function setModem(ctx: RequestContext, update: ModemUpdate): Promise<ModemView> {
  return gsRequest<ModemView>(ctx, "/api/v1/ground-station/network/modem", {
    method: "PUT",
    body: JSON.stringify(update),
  });
}

/** The cellular detail snapshot: modem presence + the agent's reason when
 * none is present. */
export function getModemDetail(ctx: RequestContext): Promise<ModemDetailStatus> {
  return gsRequest<ModemDetailStatus>(ctx, "/api/v1/ground-station/modem-status");
}

export function getPriority(ctx: RequestContext): Promise<UplinkPriorityConfig> {
  return gsRequest<UplinkPriorityConfig>(ctx, "/api/v1/ground-station/network/priority");
}

export function setPriority(
  ctx: RequestContext,
  priority: string[],
): Promise<UplinkPriorityConfig> {
  return gsRequest<UplinkPriorityConfig>(ctx, "/api/v1/ground-station/network/priority", {
    method: "PUT",
    body: JSON.stringify({ priority }),
  });
}

export function setShareUplink(
  ctx: RequestContext,
  enabled: boolean,
  opts?: ArmedOverrideOptions,
): Promise<ShareUplinkResult> {
  return gsRequest<ShareUplinkResult>(ctx, withForceQuery("/api/v1/ground-station/network/share_uplink", opts), {
    method: "PUT",
    body: JSON.stringify({ enabled }),
  });
}

/**
 * Subscribe to uplink events via WebSocket.
 * Fixed-cadence reconnect; pairing key is exchanged for a
 * one-shot ticket and presented through the WebSocket subprotocol.
 */
export function subscribeUplinkEvents(
  ctx: RequestContext,
  onEvent: (e: UplinkEvent) => void,
): () => void {
  return subscribeWebSocket<UplinkEvent>({
    ctx,
    path: "/api/v1/ground-station/ws/uplink",
    scope: "gs.uplink_events",
    onEvent,
  });
}
