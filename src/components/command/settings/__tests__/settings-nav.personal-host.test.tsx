/**
 * @module command/settings/__tests__/settings-nav.personal-host
 * @description A ground station on somebody's own computer runs a smaller
 * service set than one on a dedicated box: no access point, no HDMI kiosk, no
 * status panel, no uplink router. Those pages must not be offered there: they
 * would present settings the node never applies.
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";

import type { NodeProfile } from "@/lib/nodes/node-profile";
import {
  SETTINGS_NAV_ITEMS,
  type SettingsPageContext,
} from "../settings-nav";

function ctx(
  profile: NodeProfile,
  hostKind: SettingsPageContext["hostKind"],
): SettingsPageContext {
  return {
    droneId: "node:gs-1",
    nodeDeviceId: "gs-1",
    relayReach: null,
    profile,
    hostKind,
    config: { ground_station: { display: { type: "auto" } } },
    readOnly: false,
    setValue: async () => true,
    demoMode: false,
  };
}

function visibleIds(c: SettingsPageContext): string[] {
  return SETTINGS_NAV_ITEMS.filter((i) => i.when?.(c) ?? true).map((i) => i.id);
}

describe("settings pages on a personal ground station", () => {
  it("hides the access point, uplink and display pages", () => {
    const ids = visibleIds(ctx("ground-station", "personal"));
    expect(ids).not.toContain("network");
    expect(ids).not.toContain("display");
  });

  it.each(["appliance", null] as const)("keeps every page while the host kind is %s", (hostKind) => {
    const ids = visibleIds(ctx("ground-station", hostKind));
    expect(ids).toContain("network");
    expect(ids).toContain("display");
  });
});

describe("the network row", () => {
  it("opens the ground station's Network tab instead of a second page", () => {
    const row = SETTINGS_NAV_ITEMS.find((i) => i.id === "network");
    expect(row?.opensTab).toBe("network");
    expect(row?.render).toBeUndefined();
  });

  it("is not offered where no uplink router runs", () => {
    for (const profile of ["drone", "workstation", "compute", "visor"] as NodeProfile[]) {
      expect(visibleIds(ctx(profile, "appliance"))).not.toContain("network");
    }
  });
});
