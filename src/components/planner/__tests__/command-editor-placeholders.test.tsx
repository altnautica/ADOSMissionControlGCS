/**
 * @license GPL-3.0-only
 *
 * An empty command field shows the value it uploads. The encoder sends 0 for
 * an unset slot, so a placeholder naming another number would show the
 * operator a servo position or a speed the vehicle never receives.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "@testing-library/react";

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { CommandSpecificEditors } from "../WaypointCommandEditors";

afterEach(cleanup);

const COMMANDS = [
  "LOITER_TURNS",
  "NAV_PAYLOAD_PLACE",
  "DO_SET_SERVO",
  "DO_SET_SPEED",
  "DO_GRIPPER",
  "DO_WINCH",
  "CONDITION_YAW",
  "DELAY",
];

describe("command editor placeholders", () => {
  it.each(COMMANDS)("%s shows 0 for every unset number", (cmd) => {
    const { container } = renderWithIntl(
      <CommandSpecificEditors cmd={cmd} params={{}} onUpdate={() => {}} onHoldTime={() => {}} />,
    );
    const inputs = [...container.querySelectorAll("input")].filter((i) => /^-?\d/.test(i.placeholder));
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((i) => i.placeholder === "0")).toBe(true);
  });
});
