/**
 * The status card says the flight controller is connected when the node says
 * so, also for an agent that does not report the heartbeat separately.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import messages from "../../../../../locales/en.json";
import { NodeStatusHoverCard } from "../NodeStatusHoverCard";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { useCommandFleetStore } from "@/stores/command-fleet-store";

const text = messages.command.nodeStatusHoverCard;

const node = (fcConnected: boolean): FleetNodeEntry => ({
  _id: "node:n1",
  deviceId: "n1",
  name: "Alpha",
  apiKey: "",
  pairedAt: Date.now(),
  lastSeen: Date.now(),
  profile: "drone",
  isLocal: false,
  fcConnected,
});

afterEach(() => {
  cleanup();
  useCommandFleetStore.getState().clear();
});

describe("NodeStatusHoverCard", () => {
  it("reads the node's own connection flag", () => {
    renderWithIntl(<NodeStatusHoverCard node={node(true)} />);
    expect(screen.getByText(text.fcConnected)).toBeTruthy();
  });

  it("still says disconnected when the node does", () => {
    renderWithIntl(<NodeStatusHoverCard node={node(false)} />);
    expect(screen.getByText(text.fcDisconnected)).toBeTruthy();
  });
});
