/**
 * CanStatusBanner: the SLCAN readout follows the live SLCAN session, not the
 * CAN_SLCAN_CPORT routing parameter left behind by an earlier session.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../helpers/intl-wrapper";
import { useSlcanModeStore } from "@/stores/slcan-mode-store";
import { CanStatusBanner } from "@/components/config/can/CanStatusBanner";

describe("CanStatusBanner", () => {
  beforeEach(() => {
    useSlcanModeStore.getState().reset();
  });

  it("reports SLCAN inactive when only the route parameter is set", () => {
    renderWithIntl(<CanStatusBanner values={new Map([["CAN_SLCAN_CPORT", 1]])} />);
    expect(screen.getByText("Inactive")).toBeDefined();
    expect(screen.getByText("route: CAN1")).toBeDefined();
  });

  it("reports SLCAN active while a session is open", () => {
    useSlcanModeStore.setState({ state: "SLCAN_ACTIVE" });
    renderWithIntl(<CanStatusBanner values={new Map()} />);
    expect(screen.getByText("Active")).toBeDefined();
  });

  it("gives each bus's bitrate with its unit", () => {
    renderWithIntl(<CanStatusBanner values={new Map([["CAN_P1_BITRATE", 1_000_000], ["CAN_P2_BITRATE", 500_000]])} />);
    expect(screen.getByText("1000 kbit/s")).toBeDefined();
    expect(screen.getByText("500 kbit/s")).toBeDefined();
  });
});
