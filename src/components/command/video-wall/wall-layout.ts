/**
 * @module video-wall/wall-layout
 * @description Where every tile of the video wall goes: the order, the page and
 * the place on the page. Pure. Each page fills the viewport, so places are
 * shares of a page and no reading on a tile can move another one.
 * @license GPL-3.0-only
 */

import type { WallLayout } from "@/stores/ui-prefs-store";

export type FixedLayout = Exclude<WallLayout, "auto">;

/** Auto keeps one large picture up to this many tiles. */
const ONE_LARGE_MAX = 8;

const PER_PAGE: Record<FixedLayout, number> = { "1+7": 8, "3x3": 9, "4x4": 16, "6x4": 24 };

const EQUAL_GRID: Record<Exclude<FixedLayout, "1+7">, { cols: number; rows: number }> = {
  "3x3": { cols: 3, rows: 3 },
  "4x4": { cols: 4, rows: 4 },
  "6x4": { cols: 6, rows: 4 },
};

export interface OrderedNode {
  deviceId: string;
  name: string;
  /** The drone's place in its ground station's fleet. */
  slot: number | null;
}

/** Pinned tiles in the order they were pinned, then fleet slot, then name.
 * Nothing that changes while flying takes part, so tiles hold their places. */
export function orderWall(nodes: readonly OrderedNode[], pinnedIds: readonly string[]): string[] {
  const pinRank = new Map(pinnedIds.map((id, i) => [id, i]));
  const rank = (n: OrderedNode) => pinRank.get(n.deviceId) ?? Infinity;
  // Not a subtraction: two unranked tiles are both at Infinity.
  const ascending = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);
  return [...nodes]
    .sort(
      (a, b) =>
        ascending(rank(a), rank(b)) ||
        ascending(a.slot ?? Infinity, b.slot ?? Infinity) ||
        a.name.localeCompare(b.name, undefined, { numeric: true }) ||
        (a.deviceId < b.deviceId ? -1 : 1),
    )
    .map((n) => n.deviceId);
}

export function resolveLayout(layout: WallLayout, tiles: number): FixedLayout {
  if (layout !== "auto") return layout;
  return tiles <= ONE_LARGE_MAX ? "1+7" : "3x3";
}

export const tilesPerPage = (layout: FixedLayout): number => PER_PAGE[layout];

export const pageCount = (layout: FixedLayout, tiles: number): number =>
  Math.max(1, Math.ceil(tiles / PER_PAGE[layout]));

/** The page of `next` that shows what leads `page` of `current`. */
export function pageAfterChange(current: FixedLayout, next: FixedLayout, page: number, tiles: number): number {
  const first = page * PER_PAGE[current];
  return Math.min(Math.floor(first / PER_PAGE[next]), pageCount(next, tiles) - 1);
}

/** A place on a page, in whole cells of that page's grid. */
interface Cell {
  col: number;
  row: number;
  w: number;
  h: number;
}

interface PageGrid {
  cols: number;
  rows: number;
  cells: Cell[];
}

/** One large picture with the others down the right side and along the bottom.
 * With too few tiles for the bottom row the large one takes its height, and a
 * tile alone takes the page. */
function oneLargeGrid(tiles: number): PageGrid {
  if (tiles <= 1) return { cols: 1, rows: 1, cells: [{ col: 0, row: 0, w: 1, h: 1 }] };
  const side = [0, 1, 2].map((row) => ({ col: 3, row, w: 1, h: 1 }));
  const bottom = [0, 1, 2, 3].map((col) => ({ col, row: 3, w: 1, h: 1 }));
  const cells = [{ col: 0, row: 0, w: 3, h: 3 }, ...side, ...bottom].slice(0, tiles);
  return { cols: 4, rows: tiles <= 4 ? 3 : 4, cells };
}

/** `cell` grown to about two thirds of the page each way, still covering the
 * place it grew from. */
function grown(cell: Cell, cols: number, rows: number): Cell {
  const w = Math.ceil((cols * 2) / 3);
  const h = Math.ceil((rows * 2) / 3);
  const start = (at: number, size: number, limit: number) =>
    Math.max(0, Math.min(at - Math.floor((size - 1) / 2), limit - size));
  return { col: start(cell.col, w, cols), row: start(cell.row, h, rows), w, h };
}

function pageGrid(layout: FixedLayout, tiles: number, enlarged: number | null): PageGrid {
  if (layout === "1+7") {
    const grid = oneLargeGrid(tiles);
    // The large place already exists: the two tiles trade places.
    if (enlarged !== null && enlarged > 0 && enlarged < tiles) {
      const { cells } = grid;
      [cells[0], cells[enlarged]] = [cells[enlarged], cells[0]];
    }
    return grid;
  }
  const { cols, rows } = EQUAL_GRID[layout];
  const cells = Array.from({ length: tiles }, (_, i) => ({ col: i % cols, row: Math.floor(i / cols), w: 1, h: 1 }));
  if (enlarged !== null && enlarged < tiles) cells[enlarged] = grown(cells[enlarged], cols, rows);
  return { cols, rows, cells };
}

/** A tile's place on the whole wall (every page stacked), in percent. */
export interface TilePlace {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Every tile's place, in wall order. `enlarged` is an index into the wall. */
export function placeTiles(layout: FixedLayout, tiles: number, enlarged: number | null): TilePlace[] {
  const perPage = PER_PAGE[layout];
  const pages = pageCount(layout, tiles);
  const places: TilePlace[] = [];
  for (let page = 0; page < pages; page++) {
    const first = page * perPage;
    const onPage = Math.min(perPage, tiles - first);
    const local = enlarged !== null && enlarged >= first && enlarged < first + onPage ? enlarged - first : null;
    const { cols, rows, cells } = pageGrid(layout, onPage, local);
    for (const { col, row, w, h } of cells) {
      places.push({
        left: (col / cols) * 100,
        top: ((page + row / rows) / pages) * 100,
        width: (w / cols) * 100,
        height: (h / rows / pages) * 100,
      });
    }
  }
  return places;
}
