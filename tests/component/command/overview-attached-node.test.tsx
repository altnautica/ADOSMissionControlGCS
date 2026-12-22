/**
 * A node's header describes that node only. The browser holds one agent
 * connection; on another node's page the header shows that node's own
 * liveness, not the attached node's.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";


import messages from "../../../locales/en.json";
import { IntlWrapper } from "../../helpers/intl-wrapper";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useNodeBrand } from "@/components/dashboard/node-detail/node-brand";
import type { AgentStatus } from "@/lib/agent/types";

const ATTACHED = "node-a";
const OTHER = "node-b";

const connection = useAgentConnectionStore.getState();
const system = useAgentSystemStore.getState();

beforeEach(() => {
  // Node A's agent is attached, connected and reporting.
  useAgentConnectionStore.setState({
    nodeDeviceId: ATTACHED,
    agentUrl: "http://192.0.2.10:8080",
    apiKey: "key-a",
    connected: true,
  });
  useAgentSystemStore.setState({
    status: { version: "1.0.0", board: { name: "Attached board" } } as unknown as AgentStatus,
    services: [],
  });
  useNodeRegistryStore.setState({ nodes: {} });
  useCommandFleetStore.setState({ nodeStatuses: {} } as never);
});

afterEach(() => {
  cleanup();
  useAgentConnectionStore.setState(connection, true);
  useAgentSystemStore.setState(system, true);
  useNodeRegistryStore.setState({ nodes: {} });
  useCommandFleetStore.setState({ nodeStatuses: {} } as never);
});

describe("node header status", () => {
  it("shows another node's own liveness, not the attached connection", () => {
    const { result } = renderHook(
      () => useNodeBrand({ profile: "drone", title: "B", nodeDeviceId: OTHER }),
      { wrapper: IntlWrapper },
    );
    expect(result.current.statusLine).toBe(messages.nodeConsole.hero.offline);
  });

  it("reads another node as online when it is heard from", () => {
    useCommandFleetStore.setState({
      nodeStatuses: { [OTHER]: { deviceId: OTHER, updatedAt: Date.now() } },
    } as never);
    const { result } = renderHook(
      () => useNodeBrand({ profile: "drone", title: "B", nodeDeviceId: OTHER }),
      { wrapper: IntlWrapper },
    );
    expect(result.current.statusLine).toBe(messages.nodeConsole.hero.online);
  });

  it("follows the connection on the attached node's own page", () => {
    const { result } = renderHook(
      () => useNodeBrand({ profile: "drone", title: "A", nodeDeviceId: ATTACHED }),
      { wrapper: IntlWrapper },
    );
    expect(result.current.statusLine).toBe(messages.nodeConsole.hero.online);
  });
});
