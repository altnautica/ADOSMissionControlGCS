/**
 * @license GPL-3.0-only
 *
 * ArduPilot answers nothing typed over telemetry: its page shows what it says
 * and has no line to type on.
 */

import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { visiblePages } from "@/components/fc/pages";
import type { MockFirmware } from "@/mock/mock-firmware";
import { MockProtocol } from "@/mock/mock-protocol";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { MessagesPage } from "../MessagesPage";

afterEach(() => {
  cleanup();
  selectTestProtocol(null);
});

const cliPages = (firmware: MockFirmware) => {
  const protocol = new MockProtocol(firmware);
  const { firmwareType, vehicleClass, vehicleType } = protocol.getVehicleInfo();
  return visiblePages({
    supports: (cap) => !!protocol.getCapabilities()[cap], hasFacet: (facet) => !!protocol.facets[facet],
    firmwareType, vehicleClass, vehicleType,
  }).filter((p) => p.id === "cli").map((p) => p.labelKey);
};

it("shows what the vehicle reports, without a command line", async () => {
  const protocol = new MockProtocol("ardupilot-copter");
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() });
  renderWithIntl(<MessagesPage />);
  const save = screen.getByRole("button", { name: "Save as a file" });
  expect(save).toBeDisabled();
  await act(async () => {
    protocol.emitStatusText(4, "PreArm: Compass not calibrated");
    await new Promise((done) => requestAnimationFrame(done));
  });
  expect(save).toBeEnabled();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("stands in for the command line on ArduPilot only", () => {
  expect(cliPages("ardupilot-plane")).toEqual(["fcMessages"]);
  expect(cliPages("betaflight")).toEqual(["cli"]);
  expect(cliPages("px4")).toEqual(["shell"]);
});
