/**
 * @license GPL-3.0-only
 *
 * What a vehicle may be, and where its rotors are, cannot change while it may
 * be armed; ordinary tuning can.
 */

import { describe, expect, it } from "vitest";
import { isFrameGeometryParam } from "../frame-geometry-params";

describe("isFrameGeometryParam", () => {
  it.each([
    "H_SW_TYPE", "FRAME_CLASS", "FRAME_CONFIG", "SYS_AUTOSTART", "SYS_AUTOCONFIG", "Q_ENABLE", "Q_FRAME_TYPE", "Q_TILT_MASK",
    "Q_TAILSIT_ENABLE", "VT_TYPE", "CA_ROTOR_COUNT", "CA_ROTOR0_PX",
  ])("locks %s", (name) => expect(isFrameGeometryParam(name)).toBe(true));

  it.each(["H_COL_MIN", "Q_TRANSITION_MS", "VT_F_TRANS_DUR", "Q_TAILSIT_ANGLE"])("leaves %s open", (name) =>
    expect(isFrameGeometryParam(name)).toBe(false));
});
