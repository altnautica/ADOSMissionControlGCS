/**
 * @license GPL-3.0-only
 *
 * The Links page: a figure nobody read is a dash, an armed drone can be neither
 * moved nor removed, a silent station stops every action, and a join file goes
 * into the download and nowhere else.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

const h = vi.hoisted(() => ({ request: vi.fn(), download: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/api/ground-station/fleet-request", () => ({ fleetRequest: h.request }));
vi.mock("@/lib/download", () => ({ downloadBlob: h.download }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: h.toast }) }));

import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import type { FleetMembers, HotspotView } from "@/lib/api/ground-station/fleet-members";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { fleetMember, fleetTable } from "../../../../../../../tests/helpers/fleet-member";
import { renderWithIntl } from "../../../../../../../tests/helpers/intl-wrapper";
import { LinksTab } from "../LinksTab";

const hotspot = (id: string, over: Partial<HotspotView> = {}): HotspotView => ({
  id,
  iface: "wlan1",
  bssid: null,
  channel: 36,
  width_mhz: 80,
  standard: "ac",
  up: true,
  error: null,
  stations: 1,
  max_stations: 15,
  busy_pct: 20,
  ...over,
});

const TOKEN = "f".repeat(64);

function show(doc: FleetMembers) {
  useFleetMembersStore.getState().setGround("gs-1", doc);
  return renderWithIntl(<LinksTab nodeDeviceId="gs-1" />);
}
const table = (over: Partial<FleetMembers>, ...members: FleetMembers["members"]) => ({ ...fleetTable(...members), ...over });
const rowOf = (name: string) => screen.getByRole("button", { name }).closest("tr")!;
const menuItem = (drone: string, name: string) => {
  fireEvent.click(screen.getByRole("button", { name: `Actions for ${drone}` }));
  return screen.getByRole("menuitem", { name });
};

beforeEach(() => {
  h.request.mockReset().mockResolvedValue({});
  h.download.mockReset();
  h.toast.mockReset();
  useLocalNodesStore.setState({
    nodes: [
      { deviceId: "gs-1", name: "Ground", hostname: "http://192.168.1.50:8080", apiKey: "k", profile: "ground-station", pairedAt: 0 },
    ],
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useFleetMembersStore.setState({ byGround: {}, watchers: 0 });
});

describe("figures", () => {
  it("shows a dash, never a zero, for what could not be read", () => {
    show(
      table(
        { hotspots: [hotspot("a", { stations: null, busy_pct: null })] },
        fleetMember(1, {
          signal_dbm: null,
          rx_mbps: null,
          retry_pct: null,
          detections_hz: null,
          bearer: "none",
          last_seen_ms: null,
          video: { grid_path: null, main_path: null, grid_kbps: null, main_kbps: null, last_frame_age_ms: null },
        }),
      ),
    );
    const cells = within(rowOf("Drone 1")).getAllByRole("cell").map((c) => c.textContent);
    expect(cells.slice(1, 9)).toEqual(["No link", "—", "—", "—", "Standard quality", "—", "—", "—"]);
    expect(screen.getByRole("img", { name: "— of 15 places taken" })).toBeTruthy();
    expect(screen.getByRole("meter", { name: "Channel busy" }).getAttribute("aria-valuetext")).toBe("—");
  });

  it("says why a hotspot is not running, and draws radio groups only when there are some", () => {
    show(table({ hotspots: [hotspot("a", { up: false, error: "No Wi-Fi adapter was found." })] }, fleetMember(1)));
    expect(screen.getByRole("alert").textContent).toBe("No Wi-Fi adapter was found.");
    expect(screen.queryByText(/Radio group/)).toBeNull();
  });
});

it("says beside the link why a drone is on it", () => {
  const link_note = "Wi-Fi is lost. The radio carries it.";
  show(table({}, fleetMember(1, { bearer: "rtl", group: "g2", link_note }), fleetMember(2)));
  const link = (name: string) => within(rowOf(name)).getAllByRole("cell")[1];
  expect(link("Drone 1").textContent).toContain(link_note);
  expect(within(link("Drone 1")).getByTitle(link_note)).toBeTruthy();
  expect(link("Drone 2").querySelector("[title]")).toBeNull();
});

describe("operations", () => {
  const two = { hotspots: [hotspot("a"), hotspot("b", { channel: 149 })] };

  it("asks before it moves a drone, then moves it", async () => {
    h.request.mockResolvedValue({ moved: true, reason: null });
    show(table(two, fleetMember(1)));
    fireEvent.click(menuItem("Drone 1", "Move to Hotspot B"));
    expect(h.request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    await waitFor(() =>
      expect(h.request).toHaveBeenCalledWith(expect.anything(), {
        method: "POST",
        path: "members/drone-0001/move",
        body: { ap_id: "b" },
      }),
    );
  });

  it("locks moving and removing an armed drone, with the reason, and leaves the rest", () => {
    show(table(two, fleetMember(1, { armed: true })));
    const move = menuItem("Drone 1", "Move to Hotspot B");
    for (const item of [move, screen.getByRole("menuitem", { name: "Remove" })]) {
      expect(item.getAttribute("aria-disabled")).toBe("true");
      expect(item.title).toMatch(/while the vehicle is armed/);
    }
    expect(screen.getByRole("menuitem", { name: "Restart video" }).getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(move);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("locks them too while a linked flight controller has not said it is disarmed", () => {
    show(table(two, fleetMember(1, { armed: null })));
    expect(menuItem("Drone 1", "Remove").title).toMatch(/until the vehicle reports it is disarmed/);
  });

  it("takes no second action on a drone until the first is answered", async () => {
    const restarted = Promise.withResolvers<{ restarted: boolean }>();
    h.request.mockReturnValue(restarted.promise);
    show(table(two, fleetMember(1), fleetMember(2)));
    fireEvent.click(menuItem("Drone 1", "Restart video"));
    fireEvent.click(screen.getByRole("button", { name: "Restart video" }));
    const actions = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name: `Actions for ${name}` });
    expect(actions("Drone 1").disabled).toBe(true);
    expect(actions("Drone 2").disabled).toBe(false);
    restarted.resolve({ restarted: true });
    await waitFor(() => expect(actions("Drone 1").disabled).toBe(false));
  });

  it("keeps a drone busy while the station says it is moving, whoever asked", () => {
    show(table(two, fleetMember(1, { moving: true })));
    const actions = () => screen.getByRole<HTMLButtonElement>("button", { name: "Actions for Drone 1" });
    expect(actions().disabled).toBe(true);
    act(() => useFleetMembersStore.getState().setGround("gs-1", table(two, fleetMember(1))));
    expect(actions().disabled).toBe(false);
  });

  it("removes a drone that does not answer only after a second question", async () => {
    const refusal = { detail: { error: { code: "E_DRONE_NOT_HEARD", message: "Not heard." } } };
    h.request.mockRejectedValueOnce(new AgentHttpError(409, JSON.stringify(refusal)));
    show(table(two, fleetMember(1)));
    fireEvent.click(menuItem("Drone 1", "Remove"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    const anyway = await screen.findByRole("button", { name: "Remove anyway" });
    expect(h.request).toHaveBeenCalledTimes(1);

    h.request.mockResolvedValue({ removed: true, confirmed: false, reason: "Not heard." });
    fireEvent.click(anyway);
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.stringMatching(/reserved: Not heard\./), "warning"));
    expect(h.request).toHaveBeenLastCalledWith(expect.anything(), {
      method: "DELETE",
      path: "members/drone-0001",
      query: { force: "true" },
    });
  });

  it("releases a reserved slot after a question", async () => {
    h.request.mockResolvedValue({ released: true });
    const reserved = [{ slot: 7, device_id: "drone-0007", name: "Drone 7", reason: "Not heard.", removed_at_ms: 1 }];
    show(table({ ...two, reserved }));
    expect(screen.getByText("Not heard.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Release slot" }));
    expect(h.request).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Release slot" }));
    await waitFor(() =>
      expect(h.request).toHaveBeenCalledWith(expect.anything(), { method: "DELETE", path: "reserved/7" }),
    );
  });

  it("does not remove a drone that armed while the question was open", async () => {
    show(table(two, fleetMember(1)));
    fireEvent.click(menuItem("Drone 1", "Remove"));
    act(() => useFleetMembersStore.getState().setGround("gs-1", table(two, fleetMember(1, { armed: true }))));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.stringMatching(/armed/), "warning"));
    expect(h.request).not.toHaveBeenCalled();
  });

  it("will not fill a full hotspot", () => {
    show(table({ hotspots: [hotspot("a"), hotspot("b", { stations: 15 })] }, fleetMember(1)));
    expect(menuItem("Drone 1", "Move to Hotspot B").title).toBe("Hotspot B is full.");
  });

  it("stops every action while the station is silent, and keeps the last figures", () => {
    show(table(two, fleetMember(1)));
    act(() => useFleetMembersStore.getState().setGround("gs-1", null));
    expect(screen.getByText(/These are the last figures it sent/)).toBeTruthy();
    expect(within(rowOf("Drone 1")).getByText("-58 dBm")).toBeTruthy();
    expect(menuItem("Drone 1", "Rename").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Rebalance" }).disabled).toBe(true);
  });
});

describe("Add drones", () => {
  it("downloads the join file, lists who joined, and keeps the token nowhere", async () => {
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => undefined),
    );
    const store = vi.spyOn(Storage.prototype, "setItem");
    let active = false;
    h.request.mockImplementation(async (_ctx: unknown, call: { method: string }) => {
      if (call.method === "POST") {
        active = true;
        return { v: 1, ssid: "ADOS", psk: "secret-pass", token: TOKEN, expires_at: 0, max_uses: 24 };
      }
      if (call.method === "DELETE") {
        active = false;
        return { revoked: true };
      }
      return {
        active,
        expires_at: active ? Date.now() / 1000 + 7200 : null,
        uses: active ? 1 : 0,
        max_uses: active ? 24 : 0,
        joined: active ? [{ device_id: "drone-0007", name: "Newcomer", slot: 7, at_ms: 1 }] : [],
      };
    });
    const { container } = show(fleetTable());
    fireEvent.click(screen.getByRole("button", { name: "Add drones" }));
    expect(screen.getByText(/Copy ados-join.json to the boot partition/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Make join file" }));
    await screen.findByText("Newcomer");
    expect(screen.getByText(/used 1 of 24 times/)).toBeTruthy();
    const [blob, name] = h.download.mock.calls[0] as [Blob, string];
    expect(name).toBe("ados-join.json");
    expect(JSON.parse(await blob.text())).toMatchObject({ token: TOKEN, psk: "secret-pass" });

    const seen = JSON.stringify([...logs.flatMap((l) => l.mock.calls), ...store.mock.calls]);
    for (const secret of [TOKEN, "secret-pass"]) {
      expect(seen).not.toContain(secret);
      expect(container.ownerDocument.body.innerHTML).not.toContain(secret);
    }

    fireEvent.click(screen.getByRole("button", { name: "Revoke file" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Revoke file" })).toBeNull());
    vi.restoreAllMocks();
  });

  it.each([
    ["still offers to revoke a file whose uses are all taken", 7200, true],
    ["offers nothing to revoke once the file has expired", -60, false],
  ])("%s", async (_, secondsLeft, revocable) => {
    h.request.mockResolvedValue({
      active: false,
      expires_at: Date.now() / 1000 + secondsLeft,
      uses: 1,
      max_uses: 1,
      joined: [{ device_id: "drone-0007", name: "Newcomer", slot: 7, at_ms: 1 }],
    });
    show(fleetTable());
    fireEvent.click(screen.getByRole("button", { name: "Add drones" }));
    await screen.findByText("Newcomer");
    expect(screen.queryByRole("button", { name: "Revoke file" }) !== null).toBe(revocable);
    expect(screen.queryByText(/Every use is taken/) !== null).toBe(revocable);
    expect(screen.queryByText("No join file works now.") === null).toBe(revocable);
  });
});
