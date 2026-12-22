/**
 * One node has one liveness, taken from the newest moment any agent source
 * heard from it. The flight controller's own heartbeat never makes an agent
 * that went quiet look current.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OFFLINE_THRESHOLD_MS, STALE_THRESHOLD_MS } from "@/lib/agent/freshness";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useNodeRegistryStore } from "@/stores/node-registry/node-registry-store";
import { selectNodeLiveness } from "../presence";

const NOW = 10_000_000;
const ID = "node:dev-a";

function registryEntry(over: { sources?: string[]; lastHeartbeat?: number; managedId?: string | null; fcHeartbeat?: number }) {
  useNodeRegistryStore.setState({
    nodes: {
      [ID]: {
        presence: { sources: over.sources ?? ["lan"], lastHeartbeat: over.lastHeartbeat ?? 0 },
        fc: { managedId: over.managedId ?? null, lastHeartbeat: over.fcHeartbeat ?? 0 },
      },
    } as never,
  });
}

function status(updatedAt: number) {
  useCommandFleetStore.setState({ nodeStatuses: { "dev-a": { deviceId: "dev-a", updatedAt } } } as never);
}

function reset() {
  useNodeRegistryStore.setState({ nodes: {} });
  useCommandFleetStore.setState({ nodeStatuses: {} } as never);
}
beforeEach(reset);
afterEach(reset);

describe("selectNodeLiveness", () => {
  it("is offline for a node nobody has heard from", () => {
    expect(selectNodeLiveness(ID, undefined, NOW)).toBe("offline");
  });

  it("steps from live to stale to offline as the last contact ages", () => {
    const at = (age: number) => selectNodeLiveness(ID, { lastSeen: NOW - age }, NOW);
    expect(at(STALE_THRESHOLD_MS - 1)).toBe("live");
    expect(at(STALE_THRESHOLD_MS)).toBe("stale");
    expect(at(OFFLINE_THRESHOLD_MS)).toBe("offline");
  });

  it("takes the newest of the membership row, the registry and the status row", () => {
    const old = NOW - OFFLINE_THRESHOLD_MS - 1;
    registryEntry({ lastHeartbeat: old });
    status(old);
    expect(selectNodeLiveness(ID, { lastSeen: old }, NOW)).toBe("offline");
    status(NOW - 1_000);
    expect(selectNodeLiveness(ID, { lastSeen: old }, NOW)).toBe("live");
    status(old);
    registryEntry({ lastHeartbeat: NOW - 1_000 });
    expect(selectNodeLiveness(ID, { lastSeen: old }, NOW)).toBe("live");
  });

  it("does not count the flight controller's heartbeat as contact with the agent", () => {
    registryEntry({ lastHeartbeat: NOW - OFFLINE_THRESHOLD_MS - 1, managedId: "m1", fcHeartbeat: NOW });
    expect(selectNodeLiveness(ID, undefined, NOW)).toBe("offline");
  });

  it("is live for a directly connected flight controller, which has no agent", () => {
    expect(selectNodeLiveness("fc-1", { isDirectFc: true }, NOW)).toBe("live");
    registryEntry({ sources: [], managedId: "m1" });
    expect(selectNodeLiveness(ID, undefined, NOW)).toBe("live");
  });
});
