/**
 * Starting the USB bridge drops the MAVLink link, so it asks first, is off
 * while the vehicle may be armed, and sends nothing when the vehicle armed (or
 * its arm state became unknown) while the question was open.
 *
 * @license GPL-3.0-only
 */

import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../../../helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../helpers/selected-drone";
import messages from "../../../../../locales/en.json";
import type { PageModel } from "@/components/fc/workbench/page-model";
import type { PageField } from "@/components/fc/workbench/use-page-fields";
import { useDroneStore } from "@/stores/drone-store";

const enterSlcanMode = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/fc/slcan-flash-arbiter", () => ({ enterSlcanMode, SLCAN_TIMEOUT_MAX_S: 127 }));

import { BusSetupSection } from "@/components/config/can/BusSetupSection";

const text = messages.canConfig.busSetup;
const field = { param: "CAN_SLCAN_CPORT", label: "CAN port", kind: "number", scale: 1, format: String } as Partial<PageField> as PageField;
const model = { values: new Map([["CAN_SLCAN_CPORT", 0]]), metadata: new Map(), dirty: new Set<string>(), isInteger: () => true, judge: () => null, settledAt: () => undefined, hasLoaded: true } as Partial<PageModel> as PageModel;

const show = (transport: string) => {
  selectTestProtocol({ isConnected: true }, { transport: { type: transport } }, "d1");
  renderWithIntl(<BusSetupSection setup={{ model, fields: { can1: [], can2: [], bridge: [field] } }} />);
};
/** The card's button; the dialog's confirm carries the same words after it. */
const startButtons = () => screen.getAllByRole<HTMLButtonElement>("button", { name: text.start });

beforeEach(() => {
  enterSlcanMode.mockClear();
  useDroneStore.setState({ armState: "disarmed", connectionState: "connected" });
});
afterEach(() => {
  selectTestProtocol(null);
  useDroneStore.setState({ armState: "unknown", connectionState: "disconnected" });
});

describe("starting the CAN bridge", () => {
  it("asks first, then starts", async () => {
    show("webserial");
    fireEvent.click(startButtons()[0]);
    expect(screen.getByText(text.startBody)).toBeInTheDocument();
    expect(enterSlcanMode).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(startButtons().at(-1)!);
    });
    expect(enterSlcanMode).toHaveBeenCalledWith(expect.objectContaining({ droneId: "d1", transport: { type: "webserial" }, bus: 1 }));
  });

  it.each(["armed", "unknown"] as const)("cannot be confirmed once the vehicle is %s", async (armState) => {
    show("webserial");
    fireEvent.click(startButtons()[0]);
    act(() => useDroneStore.setState({ armState }));
    await act(async () => {
      fireEvent.click(startButtons().at(-1)!);
    });
    expect(enterSlcanMode).not.toHaveBeenCalled();
  });

  it("is off without a USB link, and says so", () => {
    show("websocket");
    expect(startButtons()[0].disabled).toBe(true);
    expect(screen.getByText(text.needsUsb)).toBeInTheDocument();
  });
});
