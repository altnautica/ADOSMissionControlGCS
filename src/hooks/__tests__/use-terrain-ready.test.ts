/**
 * @license GPL-3.0-only
 *
 * A terrain source that never loads is reported as missing after a time limit,
 * so the 3D views stop waiting for it; one that still arrives clears that.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

vi.mock("@cesium/engine", () => ({ EllipsoidTerrainProvider: class {} }));

import { EllipsoidTerrainProvider } from "@cesium/engine";
import { TERRAIN_LOAD_TIMEOUT_MS, useTerrainReady } from "../use-terrain-ready";

function fakeViewer() {
  let changed = () => {};
  const globe = {
    terrainProvider: new EllipsoidTerrainProvider() as object,
    terrainProviderChanged: {
      addEventListener: (fn: () => void) => {
        changed = fn;
        return () => {};
      },
    },
  };
  return {
    viewer: { isDestroyed: () => false, scene: { globe } } as never,
    load: () => {
      globe.terrainProvider = {};
      changed();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useTerrainReady", () => {
  it("gives up on a source that never loads, and recovers when it arrives late", () => {
    const { viewer, load } = fakeViewer();
    const { result } = renderHook(() => useTerrainReady(viewer));
    expect(result.current).toMatchObject({ isReady: false, unavailable: false });

    act(() => void vi.advanceTimersByTime(TERRAIN_LOAD_TIMEOUT_MS));
    expect(result.current).toMatchObject({ isReady: false, unavailable: true });

    act(load);
    expect(result.current).toMatchObject({ isReady: true, unavailable: false });
  });
});
