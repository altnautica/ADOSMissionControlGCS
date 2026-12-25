/**
 * The headless connection layer every route depends on: each bridge mounts
 * exactly once, and the demo engine loads only when demo
 * mode is on. Without these a page opened in a fresh tab starts with empty
 * stores and never sees a vehicle.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "../helpers/intl-wrapper";
import React, { Suspense } from "react";

vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<React.ComponentType>) => {
    const Lazy = React.lazy(async () => ({ default: await loader() }));
    return (props: Record<string, unknown>) => (
      <Suspense fallback={null}>
        <Lazy {...props} />
      </Suspense>
    );
  },
}));

vi.mock("@/components/layout/DemoResidueSweep", () => ({
  DemoResidueSweep: () => null,
}));
vi.mock("@/mock/demo-provider", () => ({
  DemoProvider: () => <i data-testid="bridge-demo" />,
}));
vi.mock("@/components/layout/FcSessionBridge", () => ({
  FcSessionBridge: () => <i data-testid="bridge-fc-sessions" />,
}));
vi.mock("@/components/command/AgentBridges", () => ({
  AgentBridges: () => <i data-testid="bridge-agent" />,
}));
vi.mock("@/components/dashboard/LocalDroneBridge", () => ({
  LocalDroneBridge: () => <i data-testid="bridge-local-drone" />,
}));
vi.mock("@/components/dashboard/RelayedDroneBridge", () => ({
  RelayedDroneBridge: () => <i data-testid="bridge-relayed-drone" />,
}));

import { ShellBridges } from "@/components/layout/ShellBridges";
import { useSettingsStore } from "@/stores/settings-store";

const BRIDGES = [
  "bridge-fc-sessions",
  "bridge-agent",
  "bridge-local-drone",
  "bridge-relayed-drone",
];

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ demoMode: false });
});

describe("ShellBridges", () => {
  it("mounts every connection bridge and the demo engine once", async () => {
    useSettingsStore.setState({ demoMode: true, _hasHydrated: true });
    renderWithIntl(<ShellBridges />);

    for (const id of BRIDGES) {
      expect(screen.getAllByTestId(id)).toHaveLength(1);
    }
    expect(await screen.findByTestId("bridge-demo")).toBeTruthy();
  });

  it("does not load the demo engine when demo mode is off", () => {
    useSettingsStore.setState({ demoMode: false, _hasHydrated: true });
    renderWithIntl(<ShellBridges />);
    expect(screen.getAllByTestId("bridge-agent")).toHaveLength(1);
    expect(screen.queryByTestId("bridge-demo")).toBeNull();
  });
});
