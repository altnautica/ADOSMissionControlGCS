/**
 * A bus session that finishes opening after another drone was selected is
 * closed, never offered: an ESC sweep or a node write from the page would
 * reach the wrong aircraft.
 *
 * @license GPL-3.0-only
 */

import { afterEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const opened = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("@/lib/dronecan/session", () => ({ openForwardedDroneCanSession: opened.open }));

import { useDroneCanSession } from "../use-dronecan-session";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";

const drone = (id: string) => ({ id, name: id, protocol: { id } }) as unknown as ManagedDrone;

afterEach(() => useDroneManager.setState({ drones: new Map(), selectedDroneId: null }));

it("closes a session whose drone was switched away while it opened", async () => {
  useDroneManager.setState({ drones: new Map([["a", drone("a")], ["b", drone("b")]]), selectedDroneId: "a" });
  const pending = Promise.withResolvers<{ close: () => Promise<void> }>();
  opened.open.mockReturnValue(pending.promise);
  const { result } = renderHook(() => useDroneCanSession());
  await act(async () => { void result.current.open(1); });
  expect(result.current.state.status).toBe("opening");

  await act(async () => useDroneManager.setState({ selectedDroneId: "b" }));
  const close = vi.fn(async () => {});
  await act(async () => pending.resolve({ close }));

  expect(close).toHaveBeenCalledOnce();
  expect(result.current.state.status).toBe("closed");
});
