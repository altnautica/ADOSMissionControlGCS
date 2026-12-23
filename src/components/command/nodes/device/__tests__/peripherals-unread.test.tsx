/**
 * A peripheral list the node could not give is unread, not empty, and the
 * reason stays on the page while the next read is on its way.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../../tests/helpers/intl-wrapper";
import type { GroundStationApi } from "@/lib/api/ground-station-api";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { PeripheralsTab } from "../PeripheralsTab";

vi.mock("@/components/command/settings/use-node-direct-agent", () => {
  const agent = { agentUrl: "http://gs.example:8080", apiKey: "key", client: null };
  return { useNodeDirectAgent: () => agent };
});

let answer: () => Response;

beforeEach(() => {
  useGroundStationStore.getState().reset();
  vi.stubGlobal("fetch", async () => answer());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("does not call an unread list empty, also while it is read again", async () => {
  answer = () => new Response(JSON.stringify({ detail: "Not Found" }), { status: 501 });
  renderWithIntl(<PeripheralsTab nodeDeviceId="gs-1" />);
  expect((await screen.findByRole("alert")).textContent).toMatch(/service that is not running/);
  expect(screen.queryByText(/No peripherals registered/)).toBeNull();

  const pending = { baseUrl: "http://gs.example:8080", listPeripherals: () => new Promise(() => {}) };
  act(() => void useGroundStationStore.getState().loadPeripherals(pending as unknown as GroundStationApi));
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByText(/No peripherals registered/)).toBeNull();
});

it("says so when the node has none", async () => {
  answer = () => new Response(JSON.stringify({ peripherals: [] }));
  renderWithIntl(<PeripheralsTab nodeDeviceId="gs-1" />);
  expect(await screen.findByText(/No peripherals registered/)).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});
