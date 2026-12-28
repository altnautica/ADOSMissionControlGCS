/**
 * @license GPL-3.0-only
 *
 * The offer to connect to the ground station on this computer: asked once,
 * silent when nothing answers, and only for a ground station not in the list.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ probe: vi.fn(), local: true }));
vi.mock("@/lib/agent/local-pair/probe", () => ({ probeAgent: h.probe }));
vi.mock("@/lib/agent/local-station", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  shouldAutoProbeLocal: () => h.local,
}));

import { LOCAL_GROUND_STATION_URL } from "@/lib/agent/local-station";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { usePairDialogStore } from "@/stores/pair-dialog-store";
import { useSettingsStore } from "@/stores/settings-store";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { LocalStationOffer } from "../LocalStationOffer";

const STATION = { deviceId: "gs-0001", name: "Field station", profile: "ground-station" };
const offer = () => screen.queryByTestId("local-station-offer");

async function start() {
  const view = renderWithIntl(<LocalStationOffer />);
  await act(async () => undefined);
  return view;
}

beforeEach(() => {
  h.local = true;
  h.probe.mockReset().mockResolvedValue(STATION);
  window.localStorage.clear();
  useLocalNodesStore.setState({ nodes: [] });
  usePairDialogStore.setState({ open: false, prefillHost: null });
  useSettingsStore.setState({ _hasHydrated: true, demoMode: false });
});
afterEach(cleanup);

describe("the station on this computer", () => {
  it("is offered, and connecting opens the ordinary pairing dialog on it", async () => {
    await start();
    expect(offer()?.textContent).toContain("Field station");
    fireEvent.click(screen.getByRole("button", { name: "Connect to this computer's ground station" }));
    expect(usePairDialogStore.getState()).toMatchObject({ open: true, prefillHost: LOCAL_GROUND_STATION_URL });
  });

  it("is asked for once and quietly when nothing answers", async () => {
    const logged = (["warn", "error"] as const).map((level) => vi.spyOn(console, level));
    h.probe.mockRejectedValue(new TypeError("Failed to fetch"));
    await start();
    expect(offer()).toBeNull();
    expect(h.probe).toHaveBeenCalledTimes(1);
    for (const spy of logged) expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("is not asked for from a page served by another computer", async () => {
    h.local = false;
    await start();
    expect(h.probe).not.toHaveBeenCalled();
  });

  it.each([
    ["a drone answers", () => h.probe.mockResolvedValue({ ...STATION, profile: "drone" })],
    ["it is already in the list", () => useLocalNodesStore.setState({ nodes: [{ deviceId: "gs-0001" } as never] })],
  ])("is not offered when %s", async (_why, given) => {
    given();
    await start();
    expect(offer()).toBeNull();
  });

  it("stays away once dismissed", async () => {
    const first = await start();
    fireEvent.click(screen.getByRole("button", { name: "Do not offer this again" }));
    expect(offer()).toBeNull();
    first.unmount();
    await start();
    expect(offer()).toBeNull();
  });
});
