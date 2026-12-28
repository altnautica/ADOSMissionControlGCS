/**
 * @license GPL-3.0-only
 *
 * The picture never goes black: a stream replaces another only once it has
 * shown a frame, and a full-quality stream that shows none leaves the
 * always-on one alone.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/video/whep-player", () => import("../../../../tests/helpers/fake-whep-player"));

import { fakePlayers, openPaths, playerOf } from "../../../../tests/helpers/fake-whep-player";
import type { PlaybackStats } from "../playback-stats";
import {
  createTierSwapPlayer,
  MAIN_FIRST_FRAME_MS,
  MAIN_RETRY_MS,
  type SwapTarget,
  type SwapView,
} from "../tier-swap-player";

const url = (name: string) => `http://192.168.4.1:8080/whep?camera=${name}`;
const GRID: SwapTarget = { grid: url("d03-grid"), main: url("d03-main"), focused: false };
const FOCUSED: SwapTarget = { ...GRID, focused: true };

let elements: [HTMLVideoElement, HTMLVideoElement];
let views: SwapView[];
let stats: PlaybackStats[];
let player: ReturnType<typeof createTierSwapPlayer>;

const quality = () => views.at(-1)?.quality;
/** The stream on the visible element. */
const shown = () => {
  const visible = elements.filter((el) => el.style.opacity === "1");
  expect(visible).toHaveLength(1);
  return fakePlayers.find((p) => p.open && p.options.video === visible[0])?.path;
};

beforeEach(() => {
  vi.useFakeTimers();
  fakePlayers.length = 0;
  views = [];
  stats = [];
  elements = [document.createElement("video"), document.createElement("video")];
  player = createTierSwapPlayer({
    elements,
    apiKey: "station-key",
    onView: (v) => views.push(v),
    onStats: (s) => stats.push(s),
  });
});
afterEach(() => {
  player.stop();
  vi.useRealTimers();
});

/** Playing `grid`, then focused with `main` still hidden. */
function focusFromGrid() {
  player.update(GRID);
  playerOf("d03-grid").feed("live");
  player.update(FOCUSED);
}

describe("focus", () => {
  it("swaps on the first main frame, and only then closes grid", () => {
    focusFromGrid();
    expect(openPaths()).toEqual(["d03-grid", "d03-main"]);
    expect(playerOf("d03-main").options.video).not.toBe(playerOf("d03-grid").options.video);

    playerOf("d03-main").feed("connecting");
    expect(shown()).toBe("d03-grid");
    expect(quality()).toBe("switching");

    playerOf("d03-main").feed("live");
    expect(shown()).toBe("d03-main");
    expect(openPaths()).toEqual(["d03-main"]);
    expect(quality()).toBe("main");
  });

  it("swaps back the same way when focus ends", () => {
    focusFromGrid();
    playerOf("d03-main").feed("live");
    player.update(GRID);
    expect(shown()).toBe("d03-main");
    playerOf("d03-grid").feed("live");
    expect(shown()).toBe("d03-grid");
    expect(openPaths()).toEqual(["d03-grid"]);
  });

  it("stays on grid when main shows no frame in time, and tries again", () => {
    focusFromGrid();
    vi.advanceTimersByTime(MAIN_FIRST_FRAME_MS - 1);
    expect(openPaths()).toEqual(["d03-grid", "d03-main"]);
    vi.advanceTimersByTime(1);
    expect(openPaths()).toEqual(["d03-grid"]);
    expect(shown()).toBe("d03-grid");
    expect(quality()).toBe("unavailable");

    vi.advanceTimersByTime(MAIN_RETRY_MS);
    expect(openPaths()).toEqual(["d03-grid", "d03-main"]);
    expect(quality()).toBe("unavailable");
    playerOf("d03-main").feed("live");
    expect(quality()).toBe("main");
  });

  it("keeps the hidden main while its page is hidden", () => {
    focusFromGrid();
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    vi.advanceTimersByTime(MAIN_FIRST_FRAME_MS * 3);
    expect(quality()).toBe("switching");
    hidden.mockRestore();
  });

  it("leaves exactly one player after rapid focus and unfocus", () => {
    player.update(GRID);
    playerOf("d03-grid").feed("live");
    for (let i = 0; i < 5; i += 1) {
      player.update(FOCUSED);
      player.update(GRID);
    }
    expect(openPaths()).toEqual(["d03-grid"]);

    // A frame from a session closed on the way changes nothing.
    playerOf("d03-main").feed("live");
    vi.advanceTimersByTime(MAIN_FIRST_FRAME_MS + MAIN_RETRY_MS);
    expect(shown()).toBe("d03-grid");
    expect(openPaths()).toEqual(["d03-grid"]);
    expect(quality()).toBe("grid");
  });
});

describe("recovery", () => {
  it("falls back to grid when main freezes on screen, then tries main again", () => {
    focusFromGrid();
    playerOf("d03-main").feed("live");
    playerOf("d03-main").feed("frozen");
    expect(shown()).toBe("d03-main");
    expect(quality()).toBe("unavailable");
    playerOf("d03-grid").feed("live");
    expect(shown()).toBe("d03-grid");
    expect(openPaths()).toEqual(["d03-grid"]);
    vi.advanceTimersByTime(MAIN_RETRY_MS);
    expect(openPaths()).toEqual(["d03-grid", "d03-main"]);
  });

  it("keeps a frozen main that comes back before grid has a frame", () => {
    focusFromGrid();
    playerOf("d03-main").feed("live");
    playerOf("d03-main").feed("frozen");
    playerOf("d03-main").feed("live");
    expect(openPaths()).toEqual(["d03-main"]);
    expect(quality()).toBe("main");
  });
});

describe("a drone that changes links", () => {
  it("swaps to the stream's new name without closing the old one first", () => {
    player.update(GRID);
    playerOf("d03-grid").feed("live");
    player.update({ grid: url("d03-rtl"), main: null, focused: false });
    expect(shown()).toBe("d03-grid");
    playerOf("d03-rtl").feed("live");
    expect(shown()).toBe("d03-rtl");
    expect(openPaths()).toEqual(["d03-rtl"]);
  });

  it("keeps the last picture while there is no stream, until it stops", () => {
    player.update(GRID);
    playerOf("d03-grid").feed("live");
    player.update({ grid: null, main: null, focused: false });
    expect(openPaths()).toEqual(["d03-grid"]);
    playerOf("d03-grid").feed("frozen");
    expect(openPaths()).toEqual([]);
    expect(views.at(-1)).toEqual({ feed: null, quality: "grid" });
  });
});

it("closes both players on stop and reports that nothing plays", () => {
  focusFromGrid();
  player.stop();
  expect(openPaths()).toEqual([]);
  expect(stats.at(-1)).toMatchObject({ fps: null, kbps: null, decoder: "unknown" });
});

it("plays main at once when the drone has no always-on stream", () => {
  player.update({ grid: null, main: url("d03-main"), focused: true });
  expect(openPaths()).toEqual(["d03-main"]);
  vi.advanceTimersByTime(MAIN_FIRST_FRAME_MS * 2);
  expect(openPaths()).toEqual(["d03-main"]);
});
