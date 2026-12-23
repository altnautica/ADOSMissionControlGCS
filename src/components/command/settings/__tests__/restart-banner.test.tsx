/**
 * @module command/settings/restart-banner.test
 * @description A saved setting a service reads only at start leaves one banner:
 * it names the services this node runs, restarts them, and is blocked while the
 * vehicle is armed. A radio the node restarts itself gets no button.
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { AGENT_SCHEMA } from "../../../../../tests/helpers/settings-form";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { ConfigSchema } from "@/lib/agent/config-schema";

const state = vi.hoisted(() => ({
  armed: null as "armed" | "unknown" | null,
  hostKind: "appliance",
  client: { getServices: vi.fn(), restartService: vi.fn(), rebootNode: vi.fn() },
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("../use-node-armed", () => ({ useNodeArmed: () => state.armed }));
vi.mock("../use-node-direct-agent", () => ({ useNodeDirectAgent: () => ({ client: state.client }) }));
vi.mock("../use-node-host", () => ({ useNodeHostKind: () => state.hostKind }));

import { usePendingRestartStore } from "../pending-restart-store";
import { RestartBanner } from "../RestartBanner";

const NODE = "dev-1";
const leaf = (key: string, restart: string[] | null) =>
  [key, { key, kind: { type: "text" }, default: "", secret: false, restart, upgrade: false }] as const;
const SCHEMA: ConfigSchema = new Map([
  leaf("both", ["ados-mavlink", "ados-groundlink"]),
  leaf("live", null),
  leaf("node", []),
]);
const note = (keys: string[], radio = false) => usePendingRestartStore.getState().note(NODE, SCHEMA, keys, radio);
const show = () => renderWithIntl(<RestartBanner nodeId={`node:${NODE}`} nodeDeviceId={NODE} />);
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
  state.armed = null;
  state.hostKind = "appliance";
  usePendingRestartStore.setState({ byNode: {} });
  state.client.getServices.mockReset().mockResolvedValue([{ name: "ados-mavlink" }]);
  state.client.restartService.mockReset().mockResolvedValue(undefined);
  state.client.rebootNode.mockReset().mockResolvedValue(undefined);
});

describe("RestartBanner", () => {
  it("restarts only the services this node runs, then goes away", async () => {
    note(["live", "both"]);
    show();
    await waitFor(() => expect(screen.getByRole("status").textContent).not.toContain("groundlink"));
    fireEvent.click(screen.getByRole("button", { name: "Restart now" }));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(state.client.restartService.mock.calls).toEqual([["mavlink"]]);
  });

  it("names the services of a node that cannot list them, and offers no restart", async () => {
    state.client.getServices.mockResolvedValue([]);
    note(["both"]);
    show();
    await waitFor(() => expect(state.client.getServices).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.getByRole("status").textContent).toContain("mavlink");
    expect(button("Restart now").disabled).toBe(true);
  });

  it("asks the operator to restart their own computer instead of doing it", async () => {
    state.hostKind = "personal";
    note(["node"]);
    show();
    expect(screen.getByRole("status").textContent).toContain("Restart the computer this node runs on");
    expect(screen.queryByRole("button", { name: "Restart the node" })).toBeNull();
  });

  it("stays after a failed restart", async () => {
    state.client.restartService.mockRejectedValue(new Error("no"));
    note(["both"]);
    show();
    await waitFor(() => expect(button("Restart now").disabled).toBe(false));
    fireEvent.click(button("Restart now"));
    await waitFor(() => expect(state.client.restartService).toHaveBeenCalled());
    await waitFor(() => expect(button("Restart now").disabled).toBe(false));
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it.each(["armed", "unknown"] as const)("does not restart while the vehicle is %s", (armed) => {
    state.armed = armed;
    note(["both"]);
    show();
    expect(button("Restart now").disabled).toBe(true);
  });

  it("asks before it restarts the whole node", async () => {
    note(["node"]);
    show();
    fireEvent.click(screen.getByRole("button", { name: "Restart the node" }));
    expect(state.client.rebootNode).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole("button", { name: "Restart the node" });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(state.client.rebootNode).toHaveBeenCalledOnce());
  });

  it("offers no button for a radio the node restarts itself", () => {
    note(["both"], true);
    show();
    expect(screen.getByRole("status").textContent).toContain("as soon as the vehicle is disarmed");
    expect(screen.queryByRole("button", { name: "Restart now" })).toBeNull();
  });

  it("shows nothing for a setting that applies by itself", () => {
    note(["live"]);
    show();
    expect(screen.queryByRole("status")).toBeNull();
    // The agent's own schema marks at least one key either way.
    expect([...AGENT_SCHEMA.values()].some((l) => l.restart?.length)).toBe(true);
    expect([...AGENT_SCHEMA.values()].some((l) => l.restart === null)).toBe(true);
  });
});
