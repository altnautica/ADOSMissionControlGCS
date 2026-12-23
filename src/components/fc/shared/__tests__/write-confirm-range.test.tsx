/**
 * @license GPL-3.0-only
 *
 * The parameter write confirmation says what each change does: the option it
 * picks by its exact value, and whether it waits for a reboot. A value outside
 * its documented range is asked about after it, so it does not stop here.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { IntlWrapper } from "../../../../../tests/helpers/intl-wrapper";
import { WriteConfirmDialog } from "../WriteConfirmDialog";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";

const META = new Map<string, ParamMetadata>([
  ["WPNAV_SPEED", { range: { min: 10, max: 2000 } } as ParamMetadata],
  ["ACRO_RP_EXPO", { values: new Map([[0, "Medium"], [0.3, "High"]]) } as ParamMetadata],
  ["SERIAL1_BAUD", { rebootRequired: true } as ParamMetadata],
]);

const show = (changes: Parameters<typeof WriteConfirmDialog>[0]["changes"]) =>
  render(<WriteConfirmDialog open onCancel={vi.fn()} onConfirm={vi.fn()} metadata={META} changes={changes} />, { wrapper: IntlWrapper });

describe("WriteConfirmDialog", () => {
  it("lets a value outside its documented range through to the question about it", () => {
    show([{ name: "WPNAV_SPEED", oldValue: 500, newValue: 5000 }]);
    expect(screen.getByText("1 parameter will be written to the flight controller.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Write 1 parameter/ })).toBeEnabled();
  });

  it("names the option a fraction is, never the whole number below it", () => {
    show([{ name: "ACRO_RP_EXPO", oldValue: Math.fround(0.3), newValue: 0 }]);
    expect(screen.getByText("High")).toBeTruthy();
    expect(screen.getAllByText("Medium")).toHaveLength(1);
  });

  it("marks what waits for a reboot", () => {
    show([{ name: "SERIAL1_BAUD", oldValue: 57, newValue: 115 }, { name: "WPNAV_SPEED", oldValue: 500, newValue: 600 }]);
    expect(screen.getAllByText("Takes effect after a reboot")).toHaveLength(1);
  });
});
