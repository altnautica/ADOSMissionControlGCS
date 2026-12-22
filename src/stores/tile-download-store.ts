/**
 * Tile download state management.
 *
 * @module tile-download-store
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import {
  downloadTiles,
  type DownloadProgress,
  type DownloadResult,
  type TileStorageError,
} from "@/lib/tile-downloader";
import { generateTileUrls, totalTileCount, type LatLngBounds, type TileProvider } from "@/lib/tile-math";

/**
 * Most tiles one download may fetch. Above this the area is a zoomed-out view
 * with a deep zoom range, not a flying area; the panel disables the download.
 */
export const MAX_DOWNLOAD_TILES = 250_000;

/** Why a download did not finish. */
export type TileDownloadError =
  | TileStorageError
  | { kind: "tooMany"; count: number }
  | { kind: "cancelled" }
  | { kind: "failed"; reason: string };

interface TileDownloadState {
  isDownloading: boolean;
  progress: DownloadProgress;
  result: DownloadResult | null;
  error: TileDownloadError | null;

  startDownload: (
    bounds: LatLngBounds,
    zMin: number,
    zMax: number,
    provider: TileProvider,
  ) => Promise<void>;
  cancelDownload: () => void;
  clearResult: () => void;
}

let abortController: AbortController | null = null;

export const useTileDownloadStore = create<TileDownloadState>((set, get) => ({
  isDownloading: false,
  progress: { completed: 0, total: 0, bytes: 0, skipped: 0, failed: 0 },
  result: null,
  error: null,

  startDownload: async (bounds, zMin, zMax, provider) => {
    if (get().isDownloading) return;

    const total = totalTileCount(bounds, zMin, zMax);
    if (total > MAX_DOWNLOAD_TILES) {
      set({ result: null, error: { kind: "tooMany", count: total } });
      return;
    }

    const controller = new AbortController();
    abortController = controller;
    set({
      isDownloading: true,
      progress: { completed: 0, total, bytes: 0, skipped: 0, failed: 0 },
      result: null,
      error: null,
    });

    try {
      const result = await downloadTiles(
        generateTileUrls(bounds, zMin, zMax, provider),
        total,
        (progress) => set({ progress }),
        { signal: controller.signal },
      );

      // The workers stop quietly on a cancel, so the partial count alone would
      // read as a finished download.
      set({ isDownloading: false, result, error: controller.signal.aborted ? { kind: "cancelled" } : result.storageError });
    } catch (err) {
      set({
        isDownloading: false,
        error: controller.signal.aborted
          ? { kind: "cancelled" }
          : { kind: "failed", reason: err instanceof Error ? err.message : String(err) },
      });
    } finally {
      abortController = null;
    }
  },

  cancelDownload: () => {
    abortController?.abort();
  },

  clearResult: () => set({ result: null, error: null }),
}));
