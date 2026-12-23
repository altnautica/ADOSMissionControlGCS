/**
 * @license GPL-3.0-only
 *
 * What differs from the defaults or from a file: found whatever the case of its
 * name, and only the rows in view are drawn, however many there are.
 */

import { fireEvent, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { DroneProtocol } from "@/lib/protocol/types";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { ParamCompare } from "../ParamCompare";
import { ParamDefaultsDiff } from "../ParamDefaultsDiff";

beforeAll(() => {
  // The list measures its box, which has no size in a test.
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(560);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(800);
});

const names = Array.from({ length: 1400 }, (_, i) => `nav_setting_${i}`);
const parameters = names.map((name, index) => ({ name, value: 2, type: 9, index, count: names.length }));

describe("ParamDefaultsDiff", () => {
  it("draws only what is in view", () => {
    renderWithIntl(<ParamDefaultsDiff parameters={parameters} modified={new Map()} defaults={new Map(names.map((name) => [name, 1]))} />);
    const drawn = screen.getAllByRole("row").length - 1;
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(60);
  });

  it("finds a lower-case name", () => {
    renderWithIntl(<ParamDefaultsDiff parameters={parameters} modified={new Map()} defaults={new Map(names.map((name) => [name, 1]))} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "NAV 1399" } });
    expect(screen.getAllByRole("cell")[0]).toHaveTextContent("nav_setting_1399");
  });
});

describe("ParamCompare", () => {
  it("draws only what is in view of a file that differs everywhere", async () => {
    selectTestProtocol({ isConnected: true, facets: {}, onParameter: () => () => {} } as Partial<DroneProtocol> as DroneProtocol);
    const { container } = renderWithIntl(<ParamCompare fcParams={new Map(names.map((name) => [name, 2]))} metadata={new Map()} onApplied={vi.fn()} />);
    const file = new File([names.map((name) => `${name} 1`).join("\n")], "other.param");
    fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [file] } });
    await screen.findByRole("button", { name: /^Apply 1,?400 parameters$/ });
    const drawn = screen.getAllByRole("checkbox").length;
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(60);
  });
});
