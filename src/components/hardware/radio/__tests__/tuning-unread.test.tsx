/**
 * The preset list names a preset only from what the radio reported: a radio
 * that reported nothing is unknown, not on custom settings.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { WfbTuningCard } from "../WfbTuningCard";

const show = (mcsIndex: number | null, fecK: number | null, fecN: number | null) =>
  renderWithIntl(
    <WfbTuningCard
      {...{ mcsIndex, fecK, fecN }}
      adaptiveBitrateEnabled={null}
      recommendedTierName={null}
      onApplyPreset={vi.fn()}
      onApplyFec={vi.fn()}
      onApplyMcs={vi.fn()}
      onToggleAdaptive={vi.fn()}
      onCalibrate={vi.fn()}
    />,
  );
const preset = () => screen.getByRole("combobox", { name: "Link preset" }).textContent;

describe("the link preset", () => {
  it("is unknown until the radio reports its settings", () => {
    show(1, null, null);
    expect(preset()).toBe("—");
  });

  it("is the preset the settings match, else custom", () => {
    const { unmount } = show(1, 8, 12);
    expect(preset()).toContain("Conservative");
    unmount();
    show(2, 8, 14);
    expect(preset()).toBe("Custom");
  });
});
