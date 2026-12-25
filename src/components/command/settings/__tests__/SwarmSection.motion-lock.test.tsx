/**
 * @module command/settings/SwarmSection.motion-lock.test
 * @description The modes that move the aircraft are listed but cannot be
 * picked, with the reason, while the node's experimental motion is off; the
 * same holds on the page of all settings. Unlocked, picking one asks first.
 * @license GPL-3.0-only
 */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { flattenConfigSchema } from "@/lib/agent/config-schema";
import { renderSettingsPage } from "../../../../../tests/helpers/settings-form";
import { AllSettingsSection } from "../AllSettingsSection";
import { SwarmSection } from "../SwarmSection";

const REASON = /Formation and flocking are locked/;
const SCHEMA = flattenConfigSchema({
  properties: {
    swarm: {
      properties: {
        mode: { type: "string", enum: ["hold", "flocking", "formation"] },
        experimental_motion: { type: "boolean" },
      },
    },
  },
});

function show(page: "swarm" | "all", swarm: Record<string, unknown>) {
  const setValue = vi.fn(async () => true);
  renderSettingsPage(
    page === "swarm" ? <SwarmSection droneId="drone-1" /> : <AllSettingsSection focus={{ key: "swarm.mode" } as never} />,
    { config: { swarm }, schema: SCHEMA, setValue },
  );
  fireEvent.click(screen.getByRole("combobox", { name: page === "swarm" ? "Swarm mode" : "Mode" }));
  return setValue;
}
const option = (name: RegExp) => screen.getByRole("option", { name });

describe("swarm mode choice", () => {
  it.each(["swarm", "all"] as const)("locks flocking and formation with the reason on the %s page", (page) => {
    const setValue = show(page, { mode: "hold", experimental_motion: false });
    for (const name of [/^flocking/i, /^formation/i]) {
      expect(option(name)).toHaveAttribute("aria-disabled", "true");
      expect(option(name)).toHaveTextContent(REASON);
      fireEvent.click(option(name));
    }
    expect(option(/^hold/i)).not.toHaveAttribute("aria-disabled", "true");
    expect(setValue).not.toHaveBeenCalled();
  });

  it("says a stored mode is locked, and still offers hold without asking", async () => {
    const setValue = show("swarm", { mode: "formation" });
    expect(screen.getByTestId("swarm-modes-locked")).toHaveTextContent(REASON);
    fireEvent.click(option(/^hold/i));
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("swarm.mode", "hold"));
  });

  it("offers every mode once unlocked, and asks before the swarm moves", async () => {
    const setValue = show("swarm", { mode: "hold", experimental_motion: true });
    expect(screen.queryByTestId("swarm-modes-locked")).toBeNull();
    fireEvent.click(option(/^formation/i));
    expect(setValue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Change mode" }));
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("swarm.mode", "formation"));
  });
});
