/**
 * @license GPL-3.0-only
 *
 * Demo aircraft that fly the same loop are apart on it, so a map never draws
 * two of them on one point.
 */

import { afterEach, describe, expect, it } from "vitest";

import { haversineDistance } from "@/lib/geo/distance";
import { getFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { DEMO_DRONES } from "../drones";
import { mockEngine } from "../engine";

afterEach(() => mockEngine.stop());

describe("demo aircraft on a shared loop", () => {
  it("are at least 50 m apart once the demo runs", () => {
    mockEngine.start(1_000_000);
    mockEngine.tick();
    const flying = DEMO_DRONES.filter((d) => d.status === "in_mission" && d.pathIndex >= 0);
    const at = new Map(getFleetDrones().map((d) => [d.name, d.position]));
    for (const a of flying) {
      for (const b of flying) {
        if (a.id >= b.id || a.pathIndex !== b.pathIndex) continue;
        const pa = at.get(a.name)!;
        const pb = at.get(b.name)!;
        expect(haversineDistance(pa.lat, pa.lon, pb.lat, pb.lon), `${a.name} and ${b.name}`).toBeGreaterThan(50);
      }
    }
  });
});
