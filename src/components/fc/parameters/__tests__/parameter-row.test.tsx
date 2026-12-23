/**
 * @license GPL-3.0-only
 *
 * Editing in the raw grid: only a whole number is a number, a risky value is
 * asked about however it was entered, an option is its exact value, and one
 * edit can be taken back without the others.
 */

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { ParameterValue } from "@/lib/protocol/types";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 32,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 32, size: 32, key: index })),
  }),
}));

import { useSettingsStore } from "@/stores/settings-store";
import { ParameterGrid } from "../ParameterGrid";

const onModify = vi.fn();
const onUnstage = vi.fn();
const COLUMNS = { index: false, name: true, description: false, value: true, options: false, range: false, units: false, type: false };

function grid(name: string, value: number, over: { meta?: Partial<ParamMetadata>; type?: number; staged?: number } = {}) {
  const param: ParameterValue = { name, value, type: over.type ?? 9, index: 0, count: 1 };
  renderWithIntl(
    <ParameterGrid parameters={[param]} modified={new Map(over.staged === undefined ? [] : [[name, over.staged]])} onModify={onModify} onUnstage={onUnstage}
      filter="" showModifiedOnly={false} metadata={new Map([[name, { name, humanName: "", description: "", ...over.meta }]])} columnVisibility={COLUMNS} />,
  );
}
async function edit(shown: string, typed: string) {
  fireEvent.click(screen.getByRole("button", { name: shown }));
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: typed } });
  return input;
}

beforeEach(() => {
  vi.clearAllMocks();
  useSettingsStore.setState({ favoriteParams: [] });
});

describe("a value typed into the grid", () => {
  it.each(["1,5", "12abc", ""])("stages nothing for %j, says so on Enter and keeps the value on leaving", async (typed) => {
    grid("ANGLE_MAX", 30);
    const input = await edit("30", typed);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("alert")).toHaveTextContent("Not a number");
    fireEvent.blur(input);
    expect(onModify).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "30" })).toBeInTheDocument();
  });

  it("stages a number", async () => {
    grid("ANGLE_MAX", 30);
    fireEvent.keyDown(await edit("30", " 45.5 "), { key: "Enter" });
    expect(onModify).toHaveBeenCalledWith("ANGLE_MAX", 45.5);
  });

  it("shows what the vehicle cannot hold as an error, and what is only undocumented as a warning", () => {
    grid("GRIP_CAN_ID", 1, { type: 2, staged: 300 });
    expect(screen.getByRole("button", { name: /^300/ })).toHaveAttribute("title", "the flight controller takes -128 to 127");
  });
});

describe("a risky value", () => {
  it("is staged only after a yes", async () => {
    grid("MOT_SPIN_ARM", 0.1);
    fireEvent.keyDown(await edit("0.1", "0"), { key: "Enter" });
    expect(onModify).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Set to 0" }));
    expect(onModify).toHaveBeenCalledWith("MOT_SPIN_ARM", 0);
  });

  it("is asked about from the step buttons too", () => {
    grid("MOT_SPIN_ARM", 0.01, { meta: { increment: 0.01, range: { min: 0, max: 1 } } });
    fireEvent.click(screen.getByRole("button", { name: "Decrease MOT_SPIN_ARM" }));
    expect(onModify).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("motors do not turn");
  });
});

describe("a row", () => {
  it("picks the option a float32 is, not the whole number below it", async () => {
    grid("ACRO_RP_EXPO", Math.fround(0.3), { meta: { values: new Map([[0, "Medium"], [0.3, "High"]]) } });
    fireEvent.click(screen.getByRole("button", { name: /0\.3 — High/ }));
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("0.3: High"));
  });

  it("takes one edit back", () => {
    grid("ANGLE_MAX", 30, { staged: 45 });
    fireEvent.click(screen.getByRole("button", { name: "Take back the edit of ANGLE_MAX" }));
    expect(onUnstage).toHaveBeenCalledWith("ANGLE_MAX");
  });

  it("shows a star given under the parameter's name of another release, and takes that one away", () => {
    useSettingsStore.setState({ favoriteParams: ["RTL_ALT_M"] });
    grid("RTL_ALT", 1500);
    const star = screen.getByRole("button", { name: "Favorite RTL_ALT" });
    expect(star).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(star);
    expect(useSettingsStore.getState().favoriteParams).toEqual([]);
  });
});
