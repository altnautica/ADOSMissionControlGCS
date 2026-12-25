/**
 * @module command/settings/SwarmSection.mode.test
 * @description Picking a swarm mode that moves the aircraft asks first;
 * holding does not.
 * @license GPL-3.0-only
 */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { flattenConfigSchema } from "@/lib/agent/config-schema";
import { renderSettingsPage } from "../../../../../tests/helpers/settings-form";
import { SwarmSection } from "../SwarmSection";

const SCHEMA = flattenConfigSchema({
  properties: {
    swarm: { properties: { mode: { type: "string", enum: ["hold", "flocking", "formation"] } } },
  },
});

function show(mode: string) {
  const setValue = vi.fn(async () => true);
  renderSettingsPage(<SwarmSection droneId="drone-1" />, { config: { swarm: { mode } }, schema: SCHEMA, setValue });
  fireEvent.click(screen.getByRole("combobox", { name: "Swarm mode" }));
  return setValue;
}

describe("swarm mode choice", () => {
  it.each(["flocking", "formation"])("asks before the swarm moves in %s", async (mode) => {
    const setValue = show("hold");
    fireEvent.click(screen.getByRole("option", { name: new RegExp(`^${mode}`, "i") }));
    expect(setValue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Change mode" }));
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("swarm.mode", mode));
  });

  it("goes back to hold without asking", async () => {
    const setValue = show("formation");
    fireEvent.click(screen.getByRole("option", { name: /^hold/i }));
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("swarm.mode", "hold"));
  });
});
