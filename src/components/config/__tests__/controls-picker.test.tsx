/**
 * @license GPL-3.0-only
 *
 * Settings › Controllers: the controller drawing answers a pointer only, so the
 * list beside it must reach every control and open its bindings.
 */

import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { DS4_CONTROLS } from "@/lib/input/ds4-bindings";
import { ControlsSettings } from "../ControlsSettings";

afterEach(cleanup);

describe("control list", () => {
  it("offers every control and opens the chosen one's bindings", () => {
    renderWithIntl(<ControlsSettings />);
    expect(screen.queryByTestId("control-sheet")).toBeNull();
    fireEvent.click(screen.getByRole("combobox", { name: "Control" }));
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options).toHaveLength(DS4_CONTROLS.length);
    fireEvent.click(options[0]);
    expect(screen.getByRole("group", { name: `Bindings of ${DS4_CONTROLS[0]}` })).toBeTruthy();
  });
});
