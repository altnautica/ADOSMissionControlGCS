/**
 * Tests for the node Settings "MAC pinning" page: the adapter list rendered
 * from the node's own status report (with "not reported" and "none tracked"
 * as distinct facts), the per-state labels, and the two config switches
 * writing through the shared config writer.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderSettingsPage } from "../helpers/settings-form";

import { MacPinSection } from "@/components/command/settings/MacPinSection";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import type { MacStability } from "@/lib/agent/feature-types";

const initialCapabilities = useAgentCapabilitiesStore.getState();

afterEach(() => {
  useAgentCapabilitiesStore.setState(initialCapabilities, true);
  vi.restoreAllMocks();
});

const NODE = "node-1";

/** File a reading under this page's node, the way a status report does. */
function reportMacStability(macStability: MacStability) {
  const { focusedDeviceId: _f, byDevice: _b, ...slice } =
    useAgentCapabilitiesStore.getState();
  useAgentCapabilitiesStore.setState({
    byDevice: { [NODE]: { ...slice, macStability } },
  });
}

function renderSection(config: Record<string, unknown> | null = null) {
  const setValue = vi.fn(async () => {});
  renderSettingsPage(<MacPinSection nodeDeviceId={NODE} />, { config: config ?? {
          network: { mac_pin: { enabled: true, apply_live_allowed: false } },
        }, setValue });
  return { setValue };
}

describe("MacPinSection adapter list", () => {
  it("distinguishes an unreported list from a reported-empty list", () => {
    // No status report at all: the store default is undefined.
    renderSection();
    expect(
      screen.getByText("This node has not reported adapter stability."),
    ).toBeTruthy();
  });

  it("never shows the focused node's adapters under another node's page", () => {
    // The flat slice belongs to whichever node is focused; this page's node
    // has reported nothing.
    useAgentCapabilitiesStore.setState({
      macStability: { adapters: [{ name: "wlan9", state: "pinned" }] } as MacStability,
    });
    renderSection();
    expect(screen.queryByText("wlan9")).toBeNull();
    expect(
      screen.getByText("This node has not reported adapter stability."),
    ).toBeTruthy();
  });

  it("renders 'none tracked' when the node reports an empty list", () => {
    reportMacStability({ adapters: [] } as MacStability);
    renderSection();
    expect(
      screen.getByText("The agent reports no adapters that need MAC pinning."),
    ).toBeTruthy();
    expect(
      screen.queryByText("This node has not reported adapter stability."),
    ).toBeNull();
  });

  it("renders the reported adapters with state labels and MACs", () => {
    reportMacStability({
      adapters: [
        {
          name: "wlan0",
          vidpid: "a69c:8d81",
          state: "pinned",
          source: "learned",
          pinnedMac: "02:c6:75:83:1a:3e",
          lastSeenMac: "02:c6:75:83:1a:3e",
        },
        {
          name: "wlan1",
          state: "candidate",
          lastSeenMac: "de:ad:be:ef:00:01",
        },
      ],
    } as MacStability);
    renderSection();

    expect(screen.getByText("wlan0")).toBeTruthy();
    expect(screen.getByText("Pinned (next boot)")).toBeTruthy();
    expect(screen.getByText("02:c6:75:83:1a:3e")).toBeTruthy();
    expect(screen.getByText("Learned across boots")).toBeTruthy();

    // Candidate adapter: state label and what to do about it.
    expect(screen.getByText("Candidate")).toBeTruthy();
    expect(screen.getByText(/changes its address at every start/)).toBeTruthy();
    // Its current MAC renders since no pinned MAC exists.
    expect(screen.getByText("de:ad:be:ef:00:01")).toBeTruthy();

    // A pinned MAC exists, so the DHCP-reservation hint is offered.
    fireEvent.click(screen.getByRole("button", { name: "About Tracked adapters" }));
    expect(screen.getByText(/DHCP reservation/)).toBeTruthy();
  });

  it("renders a forward-versioned state string raw instead of mislabeling it", () => {
    reportMacStability({
      adapters: [{ name: "eth1", state: "quarantined" as never }],
    } as MacStability);
    renderSection();
    expect(screen.getByText("quarantined")).toBeTruthy();
  });
});

describe("MacPinSection pinning", () => {
  it("pins the address an adapter has now, and unpins a pinned one", async () => {
    const pinMac = vi.fn(async () => ({}));
    const unpinMac = vi.fn(async () => ({}));
    useAgentConnectionStore.setState({ agentUrl: "http://node.example.test:8080", client: { pinMac, unpinMac } as never, nodeDeviceId: NODE });
    reportMacStability({
      adapters: [
        { name: "wlan1", state: "candidate", lastSeenMac: "de:ad:be:ef:00:01" },
        { name: "wlan0", state: "pinned-next-boot" as never, pinnedMac: "02:00:5e:00:00:02" },
      ],
    } as MacStability);
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "Pin this address" }));
    await waitFor(() => expect(pinMac).toHaveBeenCalledWith("wlan1", "de:ad:be:ef:00:01", { force: false }));
    fireEvent.click(screen.getByRole("button", { name: "Unpin" }));
    await waitFor(() => expect(unpinMac).toHaveBeenCalledWith("wlan0", { force: false }));
    useAgentConnectionStore.setState({ agentUrl: null, client: null, nodeDeviceId: null });
  });
});

describe("MacPinSection config switches", () => {
  it("writes the pin-service enable through the shared config writer", async () => {
    const { setValue } = renderSection({
      network: { mac_pin: { enabled: true, apply_live_allowed: false } },
    });
    fireEvent.click(screen.getByRole("switch", { name: "Automatic MAC pinning" }));
    await waitFor(() =>
      expect(setValue).toHaveBeenCalledWith("network.mac_pin.enabled", "false"),
    );
  });

  it("confirms the live re-tag opt-in, which can cut the operator's link", async () => {
    const { setValue } = renderSection({
      network: { mac_pin: { enabled: true, apply_live_allowed: false } },
    });
    fireEvent.click(screen.getByRole("switch", { name: "Change the address live" }));
    expect(setValue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await waitFor(() =>
      expect(setValue).toHaveBeenCalledWith(
        "network.mac_pin.apply_live_allowed",
        "true",
      ),
    );
  });
});
