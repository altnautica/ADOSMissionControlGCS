/**
 * After pairing, the operator's own region is offered for a node whose radio
 * has none, and is written only when they press the button.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

const connect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/agent/node-click-handler", () => ({ connectLocalNode: connect }));
vi.mock("@/lib/agent/local-pair-client", async (original) => ({
  ...(await original<object>()),
  pairLocally: async () => ({ deviceId: "dev-2", name: "Bravo", apiKey: "k", mdnsHost: "bravo.local" }),
}));

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import messages from "../../../../locales/en.json";
import { normalizeRadio } from "@/stores/agent-capabilities/normalizer";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";
import { useRegionOfferStore } from "@/stores/region-offer-store";
import { useSettingsStore } from "@/stores/settings-store";
import { AgentArmedRefusal } from "@/lib/agent/agent-client/transport";
import type { ProbeResult } from "@/lib/agent/local-pair-client";
import { ProbeResultCard } from "../disconnected/ProbeResultCard";
import { PairedRegionOffer } from "../PairedRegionOffer";

const NODE = "dev-1";
const applySetup = vi.fn(async (_update: unknown) => ({ overall: true, sections: {}, rolled_back: [], rollback_failed: {} }));

function radioReports(fields: Record<string, unknown>) {
  const snapshot = { ...useAgentCapabilitiesStore.getState(), radio: normalizeRadio({ state: "connected", iface: "wlan1", ...fields }) };
  useAgentCapabilitiesStore.setState({ byDevice: { [NODE]: snapshot } });
}

beforeEach(() => {
  applySetup.mockClear();
  useSettingsStore.setState({ operatorRegion: "IN", demoMode: false });
  useLocalNodesStore.setState({ nodes: [{ deviceId: NODE, name: "Alpha", hostname: "http://alpha.local:8080", apiKey: "k" } as LocalNode] });
  useAgentConnectionStore.setState({ client: { applySetup } as never, nodeDeviceId: NODE });
  useRegionOfferStore.getState().offerFor({ deviceId: NODE, name: "Alpha" });
});
afterEach(() => {
  cleanup();
  useRegionOfferStore.getState().clear();
  useAgentCapabilitiesStore.setState({ byDevice: {} });
  useAgentConnectionStore.setState({ client: null, nodeDeviceId: null });
  useSettingsStore.setState({ operatorRegion: null });
});

describe("pairing a node", () => {
  const probe = { deviceId: "dev-2", name: "Bravo", hostname: "http://bravo.local:8080", profile: "drone", board: "b", version: "1" } as ProbeResult;
  const pair = async () => {
    useRegionOfferStore.getState().clear();
    const view = renderWithIntl(<ProbeResultCard probe={probe} onPaired={vi.fn()} onCancel={vi.fn()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pair locally" }));
    });
    return view;
  };

  it("makes the offer even when the page closes as the node connects", async () => {
    const connected = Promise.withResolvers<string>();
    connect.mockReturnValue(connected.promise);
    const { unmount } = await pair();
    unmount();
    await act(async () => connected.resolve("connected"));
    expect(useRegionOfferStore.getState().node).toEqual({ deviceId: "dev-2", name: "Bravo" });
  });

  it("makes none for a node that could not be reached", async () => {
    connect.mockResolvedValue("failed");
    await pair();
    expect(useRegionOfferStore.getState().node).toBeNull();
  });
});

describe("PairedRegionOffer", () => {
  it("waits for the node to say its radio has no region, then writes on the press", async () => {
    renderWithIntl(<PairedRegionOffer />);
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => radioReports({ regPosture: { mode: "unrestricted", domain: null, strict: false } }));
    expect(applySetup).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Set region to India" }));
    });
    expect(applySetup).toHaveBeenCalledExactlyOnceWith({ regulatory: { mode: "region", region: "IN" } });
    expect(useLocalNodesStore.getState().nodes[0].region).toBe("IN");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks before it changes the radio of an armed vehicle", async () => {
    applySetup.mockRejectedValueOnce(new AgentArmedRefusal('{"error":"E_ARMED"}'));
    radioReports({ regPosture: { mode: "unrestricted", domain: null, strict: false } });
    renderWithIntl(<PairedRegionOffer />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Set region to India" }));
    });
    expect(applySetup).toHaveBeenCalledTimes(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: messages.armedOverride.confirm }));
    });
    expect(applySetup).toHaveBeenLastCalledWith({ regulatory: { mode: "region", region: "IN" }, force: true });
    expect(useLocalNodesStore.getState().nodes[0].region).toBe("IN");
  });

  it("writes nothing on Not now", () => {
    radioReports({ regPosture: { mode: "unrestricted", domain: null, strict: false } });
    renderWithIntl(<PairedRegionOffer />);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(applySetup).not.toHaveBeenCalled();
  });

  it("is not made for a node that has a region, or when the operator chose none", () => {
    radioReports({ regPosture: { mode: "region", domain: "DE", strict: true }, pinnedRegion: "DE" });
    const { unmount } = renderWithIntl(<PairedRegionOffer />);
    expect(screen.queryByRole("dialog")).toBeNull();
    unmount();
    radioReports({ regPosture: { mode: "unrestricted", domain: null, strict: false } });
    useSettingsStore.setState({ operatorRegion: null });
    renderWithIntl(<PairedRegionOffer />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
