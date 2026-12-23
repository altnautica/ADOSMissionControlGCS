/**
 * The front-panel page reads the node's panel config once. The read replaces
 * the stored config, so a load that depends on the stored config repeats for
 * as long as the page is open and uses up the node's request budget.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../../tests/helpers/intl-wrapper";
import { ToastProvider } from "@/components/ui/toast";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { PhysicalUiTab } from "../PhysicalUiTab";

vi.mock("@/components/command/settings/use-node-direct-agent", () => {
  const agent = { agentUrl: "http://gs.example:8080", apiKey: "key", client: null };
  return { useNodeDirectAgent: () => agent };
});

const reads: string[] = [];

beforeEach(() => {
  reads.length = 0;
  useGroundStationStore.getState().reset();
  vi.stubGlobal("fetch", async (url: string) => {
    const { pathname } = new URL(String(url));
    reads.push(pathname);
    const body = pathname.endsWith("/ui")
      ? { oled: { brightness: 120 }, buttons: { mapping: {} }, screens: { order: ["home"], enabled: ["home"] } }
      : { devices: [] };
    return new Response(JSON.stringify(body));
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("reads the panel config once", async () => {
  renderWithIntl(<ToastProvider><PhysicalUiTab nodeDeviceId="gs-1" profile="ground_station" /></ToastProvider>);
  await screen.findByText(/home/i);
  await act(() => new Promise((done) => setTimeout(done, 100)));
  expect(reads.filter((path) => path.endsWith("/ui"))).toHaveLength(1);
  expect(reads.filter((path) => path.endsWith("/bluetooth/paired"))).toHaveLength(1);
});
