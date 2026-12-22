/**
 * Tests for the node Settings "Perception setup" page: the detector picker
 * needs the node's own connection, and the page says so without one.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithIntl } from "../helpers/intl-wrapper";

import { VisionPerceptionSection } from "@/components/command/settings/VisionPerceptionSection";
import { useAgentConnectionStore } from "@/stores/agent-connection";

const initialConnection = useAgentConnectionStore.getState();

afterEach(() => {
  useAgentConnectionStore.setState(initialConnection, true);
});

describe("VisionPerceptionSection honesty", () => {
  it("states the LAN requirement instead of rendering a dead model picker", () => {
    // No agent URL in the connection store → no vision client resolves.
    renderWithIntl(<VisionPerceptionSection droneId="node:dev-1" nodeDeviceId="dev-1" />);
    expect(screen.getByText("Detector model")).toBeTruthy();
    expect(screen.getByText(/needs the node's LAN connection/)).toBeTruthy();
  });
});
