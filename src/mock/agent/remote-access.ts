/**
 * @module mock/agent/remote-access
 * @description The demo node's Tailscale state, under the focused node's own
 * name. It starts connected and published over HTTPS on an example tailnet,
 * and the install / connect / publish / logout actions move it between the
 * states the Remote access page renders, so every card state is reachable in
 * demo mode.
 * @license GPL-3.0-only
 */

import type {
  TailscaleConnectResult,
  TailscaleStatus,
} from "@/lib/agent/agent-api.generated";
import { mockConfigNodeNames } from "./config";

const DEMO_TAILNET = "example-tailnet.ts.net";

/** Whether the node is logged in to its tailnet, and publishes itself there. */
let connected = true;
let published = true;
let installJob: TailscaleStatus["install_job"] = null;

export function getMockTailscaleStatus(): TailscaleStatus {
  const dnsName = `${mockConfigNodeNames().host}.${DEMO_TAILNET}`;
  return {
    schema: 1,
    installed: true,
    version: "1.90.0",
    backend_state: connected ? "Running" : "NeedsLogin",
    auth_url: null,
    dns_name: connected ? dnsName : null,
    tailnet: connected ? DEMO_TAILNET : null,
    ips: connected ? ["100.64.0.1", "fd7a:115c:a1e0::10"] : [],
    https_available: connected,
    serve: connected && published
      ? { enabled: true, url: `https://${dnsName}`, mode: "proxy-protocol" }
      : { enabled: false, url: null, mode: null },
    install_job: installJob,
    updated_at_ms: Date.now(),
  };
}

export function mockInstallTailscale(): TailscaleStatus {
  connected = false;
  installJob = { state: "done", log_tail: ["Installation complete."] };
  return getMockTailscaleStatus();
}

/** The demo approves the login at once, so connect lands on Running. */
export function mockConnectTailscale(): TailscaleConnectResult {
  connected = true;
  published = false;
  installJob = null;
  return { status: getMockTailscaleStatus(), auth_url: null };
}

export function mockSetTailscaleHttps(enabled: boolean): TailscaleStatus {
  published = enabled;
  return getMockTailscaleStatus();
}

export function mockLogoutTailscale(): TailscaleStatus {
  connected = false;
  return getMockTailscaleStatus();
}
