/**
 * @module agent/agent-client/system
 * @description Pin or unpin the address of one network adapter. The node writes
 * the pin as a next-boot rule, so the live connection is not touched. Both are
 * refused with `AgentArmedRefusal` while armed unless `opts.force` is set.
 * @license GPL-3.0-only
 */

import { AGENT_ROUTES, agentPath, type MacPinned, type MacUnpinned } from "../../agent-api.generated";
import { agentRequest, withForceQuery, type ArmedOverrideOptions, type RequestContext } from "../transport";

export function pinMac(ctx: RequestContext, iface: string, mac: string, opts?: ArmedOverrideOptions): Promise<MacPinned> {
  const route = AGENT_ROUTES.postV1NetworkMacPin;
  return agentRequest(ctx, withForceQuery(route.path, opts), {
    method: "POST",
    body: JSON.stringify({ iface, mac }),
    schema: route.response,
  });
}

export function unpinMac(ctx: RequestContext, iface: string, opts?: ArmedOverrideOptions): Promise<MacUnpinned> {
  const route = AGENT_ROUTES.deleteV1NetworkMacByIface;
  return agentRequest(ctx, withForceQuery(agentPath(route.path, { iface }), opts), {
    method: "DELETE",
    schema: route.response,
  });
}
