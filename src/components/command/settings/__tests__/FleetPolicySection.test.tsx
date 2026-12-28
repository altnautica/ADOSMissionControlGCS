/**
 * @module command/settings/FleetPolicySection.test
 * @description The fleet policy page writes the station's own keys, and holds
 * two limits that would make the station lower and raise its drones in turn.
 * @license GPL-3.0-only
 */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { flattenConfigSchema } from "@/lib/agent/config-schema";
import { editAndSave, renderSettingsPage } from "../../../../../tests/helpers/settings-form";
import { FleetPolicySection } from "../FleetPolicySection";

const percent = { type: "integer", minimum: 1, maximum: 100 };
const schema = flattenConfigSchema({
  properties: {
    fleet: {
      properties: {
        policy: {
          properties: {
            grid_tier: { type: "string", enum: ["thumb", "low", "grid"] },
            max_focus: { type: "integer", minimum: 1, maximum: 24 },
            busy_high_pct: percent,
            busy_low_pct: percent,
          },
        },
      },
    },
  },
});

function show() {
  const setValue = vi.fn(async () => true);
  const policy = { grid_tier: "grid", max_focus: 4, busy_high_pct: 70, busy_low_pct: 50 };
  renderSettingsPage(<FleetPolicySection />, { config: { fleet: { policy } }, schema, setValue });
  return setValue;
}

describe("fleet policy page", () => {
  it("saves the number of drones in focus", async () => {
    const setValue = show();
    editAndSave("Drones in focus at once", "6");
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("fleet.policy.max_focus", "6"));
  });

  it("offers every quality but full, and writes the chosen one", async () => {
    const setValue = show();
    fireEvent.click(screen.getByRole("combobox", { name: "Quality without focus" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Standard quality",
      "Low quality",
      "Preview quality",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "Low quality" }));
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("fleet.policy.grid_tier", "low"));
  });

  it("does not save limits that cross", () => {
    const setValue = show();
    editAndSave("Raise quality below", "70");
    expect(screen.getByText("The lower limit must stay below the upper one.")).toBeTruthy();
    expect(setValue).not.toHaveBeenCalled();
  });
});
