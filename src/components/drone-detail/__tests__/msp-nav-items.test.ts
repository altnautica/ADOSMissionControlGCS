/**
 * Betaflight and iNav configure flight modes, sensors and the frame over MSP
 * (Aux Modes, their own setup pages); the MAVLink parameter pages for them
 * read ArduPilot parameters the board does not have. iNav's receiver and rate
 * pages are likewise Betaflight's or ArduPilot's, so they stay off iNav.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { FC_PAGES, FC_SECTIONS, visiblePages } from "@/components/fc/pages";
import type { FirmwareType, VehicleClass } from "@/lib/protocol/types";

/** The pages of a vehicle that supports everything, so only firmware decides. */
function pagesOf(firmwareType: FirmwareType | null, vehicleClass: VehicleClass = "copter"): string[] {
  return visiblePages({
    supports: () => true, hasFacet: (facet) => facet === "inav" && firmwareType === "inav", firmwareType, vehicleClass, vehicleType: 2,
  }).map((p) => p.id);
}

describe("configuration pages by firmware", () => {
  it.each(["modes", "sensors", "frame", "outputs"])("%s is hidden on Betaflight and iNav", (id) => {
    expect(pagesOf("betaflight")).not.toContain(id);
    expect(pagesOf("inav")).not.toContain(id);
    expect(pagesOf("ardupilot-copter")).toContain(id);
    expect(pagesOf("px4")).toContain(id);
  });

  it("rate profiles are Betaflight's; iNav keeps its rates in the control profile", () => {
    expect(pagesOf("inav")).not.toContain("rate-profiles");
    expect(pagesOf("betaflight")).toContain("rate-profiles");
  });

  it.each(["receiver", "ports"])("%s is there on both", (id) => {
    expect(pagesOf("inav")).toContain(id);
    expect(pagesOf("betaflight")).toContain(id);
  });

  it.each([["inav-fw-approach", "plane"], ["inav-mc-braking", "copter"]] as const)("%s is for a %s only", (id, vehicleClass) => {
    expect(pagesOf("inav", vehicleClass)).toContain(id);
    expect(pagesOf("inav", vehicleClass === "plane" ? "copter" : "plane")).not.toContain(id);
  });

  it("Betaflight and iNav keep their MSP flight-mode page", () => {
    expect(pagesOf("betaflight")).toContain("aux-modes");
    expect(pagesOf("inav")).toContain("aux-modes");
  });

  it("the onboard scripts page is for ArduPilot only, and waits for the firmware to be known", () => {
    expect(pagesOf("ardupilot-plane")).toContain("scripts");
    for (const firmware of ["px4", "betaflight", "inav", null] as const) expect(pagesOf(firmware)).not.toContain("scripts");
  });

  it("PX4 planes and rovers have no multicopter rate gains", () => {
    expect(pagesOf("px4", "copter")).toContain("pid");
    expect(pagesOf("px4", "plane")).not.toContain("pid");
    expect(pagesOf("ardupilot-plane", "plane")).toContain("pid");
  });

  it.each(["ardupilot-copter", "px4", "betaflight", "inav", "unknown"] as const)("%s gets each page once", (firmware) => {
    const ids = pagesOf(firmware);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it("lists the pages in section order", () => {
    const order = FC_PAGES.map((p) => FC_SECTIONS.indexOf(p.section));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
