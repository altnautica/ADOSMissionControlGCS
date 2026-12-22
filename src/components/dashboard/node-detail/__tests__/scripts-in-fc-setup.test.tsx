/**
 * @module scripts-in-fc-setup.test
 * @description Guards that the ArduPilot Lua Scripts feature lives inside the
 * Setup tab's flight-controller nav (a Programming panel), not as a standalone
 * top-level drone surface. Onboard Lua scripting is an FC feature, so it belongs
 * with the other FC configuration panels.
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";

import { DRONE_SURFACES } from "@/components/dashboard/node-detail/surfaces/drone";
import { FC_PAGES } from "@/components/fc/pages";

describe("Scripts live in Setup", () => {
  it("has no standalone scripts surface", () => {
    expect(DRONE_SURFACES.some((s) => s.id === "scripts")).toBe(false);
  });

  it("is a page of the Programming section", () => {
    expect(FC_PAGES.find((p) => p.id === "scripts")?.section).toBe("programming");
  });
});
