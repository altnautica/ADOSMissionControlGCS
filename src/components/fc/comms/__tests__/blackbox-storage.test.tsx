/**
 * @license GPL-3.0-only
 *
 * The blackbox storage card reports what the flight controller says, and a
 * connection that cannot read onboard flash says so instead of showing a
 * made-up storage gauge.
 */

import { cleanup, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DroneProtocol, MspFacet } from "@/lib/protocol/types";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
let protocol: Partial<DroneProtocol> = {};
vi.mock("@/stores/drone-manager", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/drone-manager")>()),
  useDroneManager: (selector: (s: unknown) => unknown) =>
    selector({ drones: new Map([["d1", { protocol }]]), selectedDroneId: "d1" }),
}));

import { BlackboxStorage } from "../BlackboxStorage";

beforeEach(() => { protocol = { isConnected: true, facets: {} }; });
afterEach(cleanup);

describe("BlackboxStorage", () => {
  it("does not invent a storage gauge when the connection cannot read flash", async () => {
    renderWithIntl(<BlackboxStorage device={1} />);
    await waitFor(() => expect(screen.getByText("This connection cannot read onboard log storage.")).toBeTruthy());
    expect(screen.queryByText(/Used:/)).toBeNull();
  });

  it("shows the flight controller's reported usage", async () => {
    const msp: Partial<MspFacet> = {
      getDataflashSummary: async () => ({ totalSize: 4 * 1024 * 1024, usedSize: 1024 * 1024, ready: true }),
    };
    protocol = { isConnected: true, facets: { msp: msp as MspFacet } };
    renderWithIntl(<BlackboxStorage device={1} />);
    await waitFor(() => expect(screen.getByText(/Used: 1\.0 MB/)).toBeTruthy());
  });
});
