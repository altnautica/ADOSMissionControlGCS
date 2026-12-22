/**
 * A ground station that stops answering keeps its last fix on screen only
 * briefly: past the reading's lifetime the fix is dropped.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GnssStatus, GroundStationApi } from "@/lib/api/ground-station-api";
import { GNSS_READING_TTL_MS, useGnssStore } from "@/stores/ground-station/gnss-store";

beforeEach(() => {
  vi.useFakeTimers();
  useGnssStore.getState().clear();
});
afterEach(() => vi.useRealTimers());

describe("GNSS reading lifetime", () => {
  it("survives one missed poll and is dropped once it is old", async () => {
    let answering = true;
    const api = {
      baseUrl: "http://192.168.1.50:8080",
      getGnss: async () => {
        if (!answering) throw new Error("no answer");
        return { present: true, receivers: [] } as unknown as GnssStatus;
      },
    } as unknown as GroundStationApi;
    const { load } = useGnssStore.getState();

    await load(api);
    answering = false;
    vi.advanceTimersByTime(2_000);
    await load(api);
    expect(useGnssStore.getState().gnss).not.toBeNull();

    vi.advanceTimersByTime(GNSS_READING_TTL_MS);
    await load(api);
    expect(useGnssStore.getState().gnss).toBeNull();
    expect(useGnssStore.getState().error).toBe("no answer");
  });
});
