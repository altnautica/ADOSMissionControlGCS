/**
 * @license GPL-3.0-only
 *
 * Settings › General › Units is labelled for what it changes (planning,
 * simulation and logs, not the flight screen), and no temperature unit it never applies.
 */

import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { RegionalCard } from "../GeneralSection";

afterEach(cleanup);

describe("Planner units", () => {
  it("names its scope", () => {
    renderWithIntl(<RegionalCard />);
    expect(screen.getByText("Units")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About Units" }));
    expect(screen.getByText(/Applies to Plan, Simulate and Flight logs/)).toBeInTheDocument();
    expect(screen.queryByText(/°C/)).toBeNull();
  });
});
