/**
 * @license GPL-3.0-only
 *
 * Dragging needs a pointer, so each uplink also moves with its two buttons.
 */

import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { UplinkPriorityList } from "../UplinkPriorityList";

afterEach(cleanup);

it("moves an uplink one place, and stops at the ends", () => {
  const onChange = vi.fn();
  renderWithIntl(<UplinkPriorityList priority={["eth0", "wlan0", "wwan0"]} active="eth0" onChange={onChange} />);
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
  expect(button("Move Ethernet up").disabled).toBe(true);
  expect(button("Move Cellular modem down").disabled).toBe(true);
  fireEvent.click(button("Move Cellular modem up"));
  expect(onChange).toHaveBeenCalledWith(["eth0", "wwan0", "wlan0"]);
});
