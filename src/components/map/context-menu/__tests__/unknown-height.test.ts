/**
 * @license GPL-3.0-only
 *
 * Loiter, land and orbit from the map reposition the vehicle at its own
 * height. While that height is unknown nothing is sent: a stand-in value would
 * make a flying vehicle descend to it.
 */

import { cleanup, renderHook } from "@testing-library/react";
import type { Map as LeafletMap } from "leaflet";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useDroneManager } from "@/stores/drone-manager";
import { handleOrbitConfirmed } from "../actions/orbit";
import { useMenuActions } from "../use-menu-actions";

const menuPos = { lat: 12.97, lon: 77.59, x: 10, y: 10 };
const refused = { success: false, resultCode: -1, message: "refused" };
const initial = useDroneManager.getState();

afterEach(() => {
  cleanup();
  useDroneManager.setState(initial, true);
});

function menu(relativeAlt: number | undefined) {
  const guidedGoto = vi.fn(async () => refused);
  const report = vi.fn();
  useDroneManager.setState({
    selectedDroneId: "d1",
    drones: new Map([["d1", { id: "d1", protocol: { guidedGoto } }]]) as never,
  });
  const noop = () => {};
  const { result } = renderHook(() =>
    useMenuActions({
      map: { getContainer: () => document.createElement("div") } as unknown as LeafletMap,
      menuPos,
      latestPos: { lat: 12.96, lon: 77.58, relativeAlt },
      distLabel: "",
      bearingToDrone: 0,
      openOrbitPanel: noop,
      openHomeConfirmPanel: noop,
      openPoiInputPanel: noop,
      openRallyPanel: noop,
      report,
    }),
  );
  return { dispatch: result.current.dispatch, guidedGoto, report };
}

describe("map reposition commands with an unknown height", () => {
  it.each(["loiter-here", "land-here"])("%s sends nothing and says why", (id) => {
    const { dispatch, guidedGoto, report } = menu(undefined);
    dispatch(id);
    expect(guidedGoto).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(expect.stringContaining("height is unknown"), "error");
  });

  it("repositions at the vehicle's own height when it is known", () => {
    const { dispatch, guidedGoto } = menu(82);
    dispatch("loiter-here");
    expect(guidedGoto).toHaveBeenCalledWith(menuPos.lat, menuPos.lon, 82);
  });

  it("orbit sends nothing and says why", async () => {
    const orbit = vi.fn();
    const report = vi.fn();
    await handleOrbitConfirmed({
      protocol: { orbit } as never,
      menuPos,
      radius: 50,
      clockwise: true,
      relativeAlt: undefined,
      report,
    });
    expect(orbit).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(expect.stringContaining("height is unknown"), "error");
  });
});
