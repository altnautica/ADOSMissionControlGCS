/**
 * @description The board's mounting as each firmware stores it: a named
 * rotation, tenths of a degree or whole degrees.
 * @license GPL-3.0-only
 */
import { expect, it } from "vitest";
import { boardMounting } from "../AttitudeVisual";

const read = (entries: Record<string, number>, option?: string) => boardMounting(new Map(Object.entries(entries)), () => option);

it("reads iNav's tenths of a degree and Betaflight's whole degrees", () => {
  expect(read({ align_board_yaw: 900 })).toEqual({ label: "90 °", yaw: 90 });
  expect(read({ align_board_yaw: 455 })).toEqual({ label: "45.5 °", yaw: 45.5 });
  expect(read({ BF_ALIGN_BOARD_YAW: -90 })).toEqual({ label: "-90 °", yaw: -90 });
});

it("does not draw a turn for a board that is also tipped over", () => {
  expect(read({ align_board_yaw: 900, align_board_roll: 1800 }).yaw).toBeNull();
  expect(read({ BF_ALIGN_BOARD_YAW: 90, BF_ALIGN_BOARD_ROLL: 0 }).yaw).toBe(90);
});

it("names a rotation, and draws it only when it is a plain turn", () => {
  expect(read({ AHRS_ORIENTATION: 2 }, "Yaw90")).toEqual({ label: "Yaw90", yaw: 90 });
  expect(read({ AHRS_ORIENTATION: 8 }, "Roll180")).toEqual({ label: "Roll180", yaw: null });
  // Without the firmware's list the number is an option, not an angle.
  expect(read({ AHRS_ORIENTATION: 8 })).toEqual({ label: "8", yaw: null });
  expect(read({})).toEqual({ label: null, yaw: null });
});
