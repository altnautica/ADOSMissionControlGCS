/**
 * The ground-station surfaces that name a radio adapter's self-reported
 * health.
 *
 * A ground station's receive adapter fails the same ways an air-side one does,
 * and every quality figure above it keeps reading plausibly when it fails. So
 * these tests pin the two cases a surface could get wrong: a reported fault has
 * to be visible, and an absent report has to read as unreported rather than
 * quietly borrowing the healthy styling. The radio blocks are built through the
 * real normalizer so the wire shape is exercised, not a hand-written stand-in.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithIntl } from "../helpers/intl-wrapper";

vi.mock("@/stores/ground-station-store", () => ({
  useGroundStationStore: (sel: (s: unknown) => unknown) =>
    sel({
      linkHealth: {
        rssi_dbm: -52,
        bitrate_mbps: 6.6,
        fec_rec: 0,
        fec_lost: 0,
        channel: 149,
      },
    }),
}));

vi.mock("@/stores/radio-network-health-store", () => ({
  useRadioNetworkHealthStore: (sel: (s: unknown) => unknown) =>
    sel({
      recentEvents: [],
      wifiReassocRecent: false,
      available: true,
      loading: false,
      deviceId: "gs-1",
      loadEvents: vi.fn(async () => {}),
      clear: vi.fn(),
    }),
}));

import { GroundStationLinkCard } from "@/components/command/shared/GroundStationLinkCard";
import { RadioNetworkHealthPanel } from "@/components/command/system/RadioNetworkHealthPanel";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import type { AgentCapabilitySnapshot } from "@/stores/agent-capabilities/types";
import { normalizeRadio } from "@/stores/agent-capabilities/normalizer";

const NODE = "gs-1";
const initialState = useAgentCapabilitiesStore.getState();

/** A ground-station receive snapshot with the adapter fields under test. */
function groundRadio(fields: Record<string, unknown>) {
  return normalizeRadio({
    state: "connected",
    iface: "wlan1",
    driver: "8812eu",
    channel: 149,
    freqMhz: 5745,
    validRxPacketsPerS: 327,
    ...fields,
  });
}

function setRadio(fields: Record<string, unknown>) {
  const radio = groundRadio(fields);
  useAgentCapabilitiesStore.setState(
    {
      ...initialState,
      radio,
      byDevice: { [NODE]: { radio, receivedAt: Date.now() } as AgentCapabilitySnapshot },
    },
    true,
  );
}

/** The className of the value at the far end of a labelled row. */
function valueClassFor(label: string): string {
  const value = screen.getByText(label).parentElement?.nextElementSibling;
  expect(value).toBeTruthy();
  return value!.className;
}

beforeEach(() => {
  useAgentCapabilitiesStore.setState({ ...initialState, radio: null }, true);
});

afterEach(() => {
  useAgentCapabilitiesStore.setState(initialState, true);
});

describe("GroundStationLinkCard adapter health", () => {
  it("names a degraded receive adapter and its enumerated speed", () => {
    setRadio({ adapterUsbDegraded: true, adapterUsbSpeedMbps: 12 });
    renderWithIntl(<GroundStationLinkCard nodeDeviceId={NODE} />);

    expect(screen.getByText("Degraded (12 Mbps)")).toBeDefined();
    expect(valueClassFor("USB link")).toContain("text-status-error");
  });

  it("names a healthy receive adapter with its speed", () => {
    setRadio({ adapterUsbDegraded: false, adapterUsbSpeedMbps: 480 });
    renderWithIntl(<GroundStationLinkCard nodeDeviceId={NODE} />);

    expect(screen.getByText("OK (480 Mbps)")).toBeDefined();
    // Healthy is quiet: only a fault takes colour.
    expect(valueClassFor("USB link")).toContain("text-text-primary");
  });

  it("renders an unreported USB link as unreported, not as healthy", () => {
    setRadio({ adapterUsbSpeedMbps: 480 });
    renderWithIntl(<GroundStationLinkCard nodeDeviceId={NODE} />);

    expect(valueClassFor("USB link")).not.toContain("text-text-primary");
    expect(screen.queryByText("OK (480 Mbps)")).toBeNull();
    // The slot still renders: a missing reading is the operator's cue that the
    // node never reported one, which an omitted row would hide.
    expect(valueClassFor("USB link")).toContain("text-text-tertiary");
  });

  it("names an adapter that cannot inject", () => {
    setRadio({ adapterChipset: "RTL8812EU", adapterInjectionOk: false });
    renderWithIntl(<GroundStationLinkCard nodeDeviceId={NODE} />);

    expect(screen.getByText("RTL8812EU — cannot inject")).toBeDefined();
    expect(valueClassFor("Adapter")).toContain("text-status-error");
  });

  it("does not read a chipset name as an injection verdict", () => {
    setRadio({ adapterChipset: "RTL8812EU" });
    renderWithIntl(<GroundStationLinkCard nodeDeviceId={NODE} />);

    expect(
      screen.getByText("RTL8812EU — injection not reported"),
    ).toBeDefined();
    expect(valueClassFor("Adapter")).not.toContain("text-text-primary");
  });
});

describe("RadioNetworkHealthPanel adapter health", () => {
  it("shows nothing for a node that never reported a radio, whichever node is attached", () => {
    setRadio({ adapterChipset: "RTL8812EU" });
    const { container } = renderWithIntl(<RadioNetworkHealthPanel nodeDeviceId="gs-2" />);
    expect(container.textContent).toBe("");
  });

  it("names a degraded USB link on a ground-station receive adapter", () => {
    setRadio({
      adapterChipset: "RTL8812EU",
      adapterInjectionOk: true,
      adapterUsbDegraded: true,
      adapterUsbSpeedMbps: 12,
    });
    renderWithIntl(<RadioNetworkHealthPanel nodeDeviceId={NODE} />);

    expect(screen.getByText("Radio USB link")).toBeDefined();
    expect(screen.getByText("Degraded (12 Mbps)")).toBeDefined();
    expect(valueClassFor("Radio USB link")).toContain("text-status-error");
  });

  it("renders an unreported USB link as unreported", () => {
    setRadio({ adapterChipset: "RTL8812EU", adapterInjectionOk: true });
    renderWithIntl(<RadioNetworkHealthPanel nodeDeviceId={NODE} />);

    expect(screen.getAllByText("Not reported").length).toBeGreaterThan(0);
    expect(valueClassFor("Radio USB link")).not.toContain("text-text-primary");
  });

  it("does not read the adapter as working off an unreported injection verdict", () => {
    // A chipset name says which adapter it is, not that it can inject.
    setRadio({ adapterChipset: "RTL8812EU" });
    renderWithIntl(<RadioNetworkHealthPanel nodeDeviceId={NODE} />);

    expect(valueClassFor("Radio adapter")).not.toContain("text-text-primary");
    expect(
      screen.getByText("RTL8812EU — injection not reported"),
    ).toBeDefined();
  });

  it("reads the adapter as working only on a reported injection verdict", () => {
    setRadio({ adapterChipset: "RTL8812EU", adapterInjectionOk: true });
    renderWithIntl(<RadioNetworkHealthPanel nodeDeviceId={NODE} />);

    expect(screen.getByText("RTL8812EU — injection OK")).toBeDefined();
    expect(valueClassFor("Radio adapter")).toContain("text-text-primary");
  });

  it("names an adapter that cannot inject", () => {
    setRadio({ adapterChipset: "RTL8812EU", adapterInjectionOk: false });
    renderWithIntl(<RadioNetworkHealthPanel nodeDeviceId={NODE} />);

    expect(screen.getByText("RTL8812EU — cannot inject")).toBeDefined();
    expect(valueClassFor("Radio adapter")).toContain("text-status-error");
  });
});
