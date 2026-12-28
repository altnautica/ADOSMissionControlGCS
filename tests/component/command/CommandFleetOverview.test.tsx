/**
 * The video wall: what plays and how, the order tiles keep, enlarging, paging,
 * the keys, and that one drone's telemetry renders no other tile.
 *
 * @license GPL-3.0-only
 */

import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubIntersectionObserver } from "../../helpers/fake-intersection-observer";
import { renderWithIntl } from "../../helpers/intl-wrapper";
import type { FleetMember, FleetMembers } from "@/lib/api/ground-station/fleet-members";
import { NO_PLAYBACK_STATS, type PlaybackStats } from "@/lib/video/playback-stats";
import type * as TileBadgesModule from "@/components/command/AgentFeedTileBadges";
import type { TileModel } from "@/components/command/agent-feed-tile-format";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import type { FocusState } from "@/stores/fleet-focus-store";

const probe = vi.hoisted(() => ({
  tileRenders: 0,
  onStats: new Map<string, (stats: unknown) => void>(),
  lease: { granted: true, reason: null } as FocusState,
  leased: [] as string[],
}));

vi.mock("@/hooks/use-agent-video-session", () => ({
  useAgentVideoSession: () => ({ state: "connected", error: null, stats: NO_PLAYBACK_STATS }),
}));
vi.mock("@/components/vision/DetectionOverlay", () => ({ DetectionOverlay: () => null }));
vi.mock("@/components/video/FleetMemberVideo", () => ({
  FleetMemberVideo: ({ member, focused, onStats }: { member: FleetMember; focused: boolean; onStats: () => void }) => {
    probe.onStats.set(member.device_id, onStats);
    return <div data-testid="member-video" data-path={member.video.grid_path} data-focused={focused} />;
  },
}));
vi.mock("@/stores/fleet-focus-store", () => ({
  useFleetFocusLease: (deviceId: string, _ctx: unknown, active: boolean): FocusState | undefined => {
    if (!active) return undefined;
    probe.leased.push(deviceId);
    return probe.lease;
  },
}));
vi.mock("@/components/command/AgentFeedTileBadges", async (original) => {
  const real = await original<typeof TileBadgesModule>();
  return {
    ...real,
    // Not memoised, so it renders exactly when its tile does.
    TileBadges: (props: { model: TileModel }) => {
      probe.tileRenders += 1;
      return <real.TileBadges {...props} />;
    },
  };
});

import { CommandFleetOverview } from "@/components/command/CommandFleetOverview";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useUiPrefsStore } from "@/stores/ui-prefs-store";

const GROUND = "ground-0001";
const id = (slot: number) => `drone-${String(slot).padStart(4, "0")}`;
const pathOf = (slot: number) => `d${String(slot).padStart(2, "0")}-grid`;

function member(slot: number, over: Partial<FleetMember> = {}): FleetMember {
  return {
    slot,
    device_id: id(slot),
    name: `Drone ${slot}`,
    bearer: "wifi",
    ap_id: "a",
    via_router: false,
    group: null,
    signal_dbm: -58,
    rx_mbps: 120,
    retry_pct: 1,
    tier: "grid",
    tier_pinned: false,
    focus: false,
    armed: false,
    battery_pct: 80,
    link_note: null,
    moving: false,
    system_id: slot,
    system_id_conflict: false,
    detections_hz: 10,
    last_seen_ms: Date.now(),
    video: {
      grid_path: pathOf(slot),
      main_path: `d${String(slot).padStart(2, "0")}-main`,
      grid_kbps: 812,
      main_kbps: null,
      last_frame_age_ms: 40,
    },
    ...over,
  };
}

const setMembers = (members: FleetMember[]) =>
  useFleetMembersStore.getState().setGround(GROUND, { v: 1, members } as FleetMembers);

function row(slot: number): FleetNodeEntry {
  return {
    _id: `node:${id(slot)}`,
    deviceId: id(slot),
    name: `Drone ${slot}`,
    apiKey: "",
    lastSeen: Date.now(),
    pairedAt: 0,
    profile: "drone",
    isLocal: false,
    isRelayed: true,
    reachedVia: `node:${GROUND}`,
  };
}

const slots = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const wall = (rows: FleetNodeEntry[], onOpenAgent: (id: string) => void = () => {}) => (
  <CommandFleetOverview fleetNodes={rows} onOpenAgent={onOpenAgent} onOpenPairing={() => {}} />
);
const fleet = (n: number) => {
  setMembers(slots(n).map((s) => member(s)));
  return slots(n).map(row);
};
const tiles = () => screen.getAllByTestId("agent-feed-tile");
const tileNames = () => tiles().map((el) => el.querySelector("[data-wall-tile]")!.getAttribute("aria-label"));
const button = (name: string) => screen.getByRole("button", { name });
const playing = () => screen.queryAllByTestId("member-video").map((el) => el.dataset.path);
const enlarged = () => document.querySelector("[data-enlarged] [data-wall-tile]")?.getAttribute("aria-label") ?? null;
const seconds = (n: number) => act(() => void vi.advanceTimersByTime(n * 1000));

let observer: ReturnType<typeof stubIntersectionObserver>;

beforeEach(() => {
  vi.useFakeTimers();
  observer = stubIntersectionObserver({ onScreen: true });
  probe.tileRenders = 0;
  probe.onStats.clear();
  probe.lease = { granted: true, reason: null };
  probe.leased = [];
  useCommandFleetStore.getState().clear();
  useFleetMembersStore.setState({ byGround: {} });
  useUiPrefsStore.setState({ wallLayout: "auto", pinnedNodeIds: [] });
  useLocalNodesStore.setState({
    nodes: [{ deviceId: GROUND, name: "Ground", hostname: "http://192.168.4.1:8080", apiKey: "k" }] as never,
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("what plays", () => {
  it("plays every visible fleet drone through its ground station, with no cap", () => {
    renderWithIntl(wall(fleet(24)));
    expect(playing()).toHaveLength(24);
    expect(screen.getByText("24 playing")).toBeTruthy();
  });

  it("plays a drone paired with this browser from its own address", () => {
    useLocalNodesStore.setState({
      nodes: [{ deviceId: "drone-0100", name: "Own", hostname: "http://192.168.1.50:8080", apiKey: "k" }] as never,
    });
    useCommandFleetStore.getState().setNodeStatuses([
      { deviceId: "drone-0100", videoState: "running", videoWhepUrl: "/whep", updatedAt: Date.now() },
    ]);
    const own = { ...row(100), name: "Own", isRelayed: false, reachedVia: undefined, isLocal: true };
    const { container } = renderWithIntl(wall([own]));
    expect(playing()).toHaveLength(0);
    expect(container.querySelector("video")).toBeTruthy();
  });

  it("closes a tile's picture five seconds after it leaves the screen", () => {
    renderWithIntl(wall(fleet(3)));
    observer.show(tiles()[2], 0);
    seconds(4);
    expect(playing()).toContain(pathOf(3));
    seconds(1);
    expect(playing()).toEqual([pathOf(1), pathOf(2)]);
  });

  it("plays nothing for a drone with no link and says there is no video", () => {
    const rows = fleet(2);
    setMembers([member(1), member(2, { bearer: "none", video: { ...member(2).video, grid_path: null } })]);
    renderWithIntl(wall(rows));
    expect(playing()).toEqual([pathOf(1)]);
    expect(within(tiles()[1]).getByRole("img", { name: "No link" })).toBeTruthy();
    expect(within(tiles()[1]).getByText("No video")).toBeTruthy();
  });

  it("keeps playing through one missed poll of the ground station", () => {
    renderWithIntl(wall(fleet(2)));
    act(() => useFleetMembersStore.getState().setGround(GROUND, null));
    seconds(5);
    expect(playing()).toHaveLength(2);
    seconds(6);
    expect(playing()).toHaveLength(0);
  });

  it("gives the ground station that lists the fleet no tile of its own", () => {
    const ground = { ...row(99), deviceId: GROUND, _id: `node:${GROUND}`, name: "Ground", profile: "ground-station" };
    renderWithIntl(wall([ground as FleetNodeEntry, ...fleet(2)]));
    expect(tileNames()).toEqual(["Drone 1", "Drone 2"]);
  });
});

describe("order", () => {
  it("follows the fleet slot whoever was heard from last, and pins lead", () => {
    const rows = fleet(4);
    const { rerender } = renderWithIntl(wall([rows[3], rows[1], rows[0], rows[2]]));
    const bySlot = ["Drone 1", "Drone 2", "Drone 3", "Drone 4"];
    expect(tileNames()).toEqual(bySlot);
    rerender(wall(rows.map((r, i) => ({ ...r, lastSeen: Date.now() - i * 1000 })).reverse()));
    seconds(1);
    expect(tileNames()).toEqual(bySlot);
    act(() => useUiPrefsStore.getState().togglePinnedNode(id(3)));
    expect(tileNames()).toEqual(["Drone 3", "Drone 1", "Drone 2", "Drone 4"]);
  });
});

describe("enlarging and keys", () => {
  it("enlarges on click, leases full quality, and Escape returns", () => {
    renderWithIntl(wall(fleet(9)));
    fireEvent.click(button("Drone 5"));
    expect(enlarged()).toBe("Drone 5");
    expect(new Set(probe.leased)).toEqual(new Set([id(5)]));
    expect(document.querySelectorAll('[data-focused="true"]')).toHaveLength(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(enlarged()).toBeNull();
    expect(document.querySelectorAll('[data-focused="true"]')).toHaveLength(0);
  });

  it("says why full quality was refused and stays on the normal stream", () => {
    probe.lease = { granted: false, reason: "4 drones already have it" };
    renderWithIntl(wall(fleet(2)));
    fireEvent.click(button("Drone 2"));
    expect(screen.getByText("High quality unavailable: 4 drones already have it")).toBeTruthy();
    expect(document.querySelectorAll('[data-focused="true"]')).toHaveLength(0);
  });

  /** What is under a point of the wall (percent of its width and height). The
   * test DOM has no layout, so it is read from the places the tiles are given. */
  function underPointer(x: number, y: number): HTMLElement {
    const hits = tiles().filter((el) => {
      const { left, top, width, height } = el.style;
      const dx = x - parseFloat(left);
      const dy = y - parseFloat(top);
      return dx >= 0 && dx < parseFloat(width) && dy >= 0 && dy < parseFloat(height);
    });
    const top = hits.find((el) => el.dataset.enlarged) ?? hits[0];
    return top.querySelector<HTMLElement>("[data-wall-tile]")!;
  }

  /** The events of a double-click at one point. Each click goes to what is there
   * at that moment; `dblclick` goes where the second click went. */
  function doubleClickAt(x: number, y: number) {
    fireEvent.click(underPointer(x, y), { detail: 1 });
    const second = underPointer(x, y);
    fireEvent.click(second, { detail: 2 });
    fireEvent.doubleClick(second, { detail: 2 });
  }

  it.each([
    ["1+7", 8],
    ["3x3", 9],
  ] as const)("a double-click in %s opens the drone it began on", (_layout, count) => {
    const onOpen = vi.fn();
    renderWithIntl(wall(fleet(count), onOpen));
    // The last tile of the page, which in 1+7 trades places with the large one.
    const began = underPointer(95, 95).getAttribute("aria-label");
    expect(began).toBe(`Drone ${count}`);
    doubleClickAt(95, 95);
    expect(onOpen.mock.calls).toEqual([[id(count)]]);
    expect(enlarged()).toBe(began);
    expect(underPointer(95, 95).getAttribute("aria-label")).toBe(count === 8 ? "Drone 1" : began);
  });

  it("keeps the second click from a button that moved under the pointer", () => {
    renderWithIntl(wall(fleet(8)));
    fireEvent.click(button("Drone 8"), { detail: 1 });
    fireEvent.click(within(tiles()[0]).getByRole("button", { name: "Pause feed" }), { detail: 2 });
    expect(playing()).toHaveLength(8);
  });

  it("opens nothing when the double-click began on another button, which takes both presses", () => {
    const onOpen = vi.fn();
    renderWithIntl(wall(fleet(8), onOpen));
    fireEvent.click(button("Drone 8"), { detail: 1 });
    const pause = within(tiles()[0]).getByRole("button", { name: "Pause feed" });
    fireEvent.click(pause, { detail: 1 });
    expect(playing()).toHaveLength(7);
    fireEvent.click(pause, { detail: 2 });
    fireEvent.doubleClick(pause, { detail: 2 });
    expect(playing()).toHaveLength(8);
    fireEvent.click(button("Back to the wall"), { detail: 1 });
    fireEvent.click(button("Drone 8"), { detail: 2 });
    fireEvent.doubleClick(button("Drone 8"), { detail: 2 });
    expect(enlarged()).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("opens the drone on Enter", () => {
    const onOpen = vi.fn();
    renderWithIntl(wall(fleet(9), onOpen));
    fireEvent.keyDown(window, { key: "4" });
    expect(document.activeElement).toBe(button("Drone 4"));
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    expect(onOpen.mock.calls).toEqual([[id(4)]]);
  });

  it("numbers the tiles of the page on screen and leaves keys to a text field", () => {
    renderWithIntl(
      <>
        <input aria-label="field" />
        {wall(fleet(24))}
      </>,
    );
    fireEvent.keyDown(screen.getByLabelText("field"), { key: "2" });
    expect(enlarged()).toBeNull();
    fireEvent.keyDown(window, { key: "PageDown" });
    expect(screen.getByText("2 / 3")).toBeTruthy();
    fireEvent.keyDown(window, { key: "2" });
    expect(enlarged()).toBe("Drone 11");
  });

  it("gives the enlarged tile back when the page turns and stops at the last page", () => {
    renderWithIntl(wall(fleet(24)));
    fireEvent.keyDown(window, { key: "1" });
    fireEvent.click(button("Next page"));
    expect(enlarged()).toBeNull();
    fireEvent.keyDown(window, { key: "PageDown" });
    fireEvent.keyDown(window, { key: "PageDown" });
    expect(screen.getByText("3 / 3")).toBeTruthy();
    expect((button("Next page") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("protecting this computer", () => {
  const report = (droppedPct: number) =>
    act(() => {
      const stats: PlaybackStats = { ...NO_PLAYBACK_STATS, fps: 15, droppedPct, decoder: "software" };
      for (const send of probe.onStats.values()) send(stats);
    });
  /** Seconds in which the ground station keeps answering its poll. */
  const polledSeconds = (n: number) => {
    for (let i = 0; i < n; i++) {
      act(() => setMembers(slots(9).map((s) => member(s))));
      seconds(1);
    }
  };

  it("pauses the last tile after ten seconds of lost frames and brings it back when clean", () => {
    renderWithIntl(wall(fleet(9)));
    report(30);
    expect(screen.getAllByText("Software decoding").length).toBeGreaterThan(0);
    polledSeconds(12);
    expect(playing()).toEqual(slots(8).map(pathOf));
    expect(within(tiles()[8]).getByText("Paused: this computer can't decode more")).toBeTruthy();
    report(0);
    polledSeconds(32);
    expect(playing()).toHaveLength(9);
  });
});

describe("rendering", () => {
  it("renders no tile for telemetry, and only its own tile when a drone arms", () => {
    renderWithIntl(wall(fleet(24)));
    seconds(2);
    probe.tileRenders = 0;
    for (let i = 0; i < 100; i++) {
      act(() => {
        for (const slot of slots(24)) {
          useCommandFleetStore.getState().setTelemetry(id(slot), {
            armed: undefined,
            position: { alt_rel: i, heading: i },
            velocity: { groundspeed: i / 10 },
          });
        }
      });
    }
    // Fresh tables with the figures that move every poll.
    for (let i = 0; i < 5; i++) {
      act(() => setMembers(slots(24).map((s) => member(s, { rx_mbps: 100 + i, last_seen_ms: i }))));
      seconds(1);
    }
    expect(probe.tileRenders).toBe(0);

    act(() => useCommandFleetStore.getState().setTelemetry(id(7), { armed: true }));
    expect(within(tiles()[6]).getByText("ARMED")).toBeTruthy();
    expect(probe.tileRenders).toBe(1);
  });
});

describe("empty wall", () => {
  it("offers to add a node when there is none", () => {
    renderWithIntl(wall([]));
    expect(button("Add a node")).toBeTruthy();
  });
});
