/**
 * @module command/settings/AllSettingsSection.test
 * @description Every key of the node's schema is reachable, nothing is written
 * before Save, ranges come from the schema, a restart-only key says so and a
 * secret is never shown.
 * @license GPL-3.0-only
 */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { flattenConfigSchema } from "@/lib/agent/config-schema";
import { renderSettingsPage } from "../../../../../tests/helpers/settings-form";
import { AllSettingsSection } from "../AllSettingsSection";
import { configLabel } from "../config-words";

const SCHEMA = flattenConfigSchema({
  properties: {
    alpha: {
      properties: {
        fast_mode: { type: "boolean", "x-restart": ["ados-alpha"] },
        rate: { type: "integer", minimum: 1, maximum: 9 },
        offset: { anyOf: [{ type: "integer", minimum: 1 }, { type: "null" }], default: null },
      },
    },
    beta: { properties: { token: { type: "string", "x-secret": true } } },
  },
});
const CONFIG = { alpha: { fast_mode: false, rate: 3, offset: 5 }, beta: { token: "***" } };

function show(key: string | null = null) {
  const setValue = vi.fn(async () => true);
  renderSettingsPage(<AllSettingsSection focus={key ? { key } as never : null} />, { config: CONFIG, schema: SCHEMA, setValue });
  return setValue;
}
const search = (text: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value: text } });
const save = () => screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;

describe("AllSettingsSection", () => {
  it("finds a key by its name and holds even a switch for Save", async () => {
    const setValue = show();
    expect(screen.queryByRole("switch")).toBeNull();
    search("fast");
    expect(screen.getByText("Applies after a restart")).toBeTruthy();
    expect(screen.queryByLabelText("Rate")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Fast mode" }));
    expect(setValue).not.toHaveBeenCalled();
    // A filter that hides the row keeps its draft.
    search("token");
    fireEvent.click(save());
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("alpha.fast_mode", "true"));
  });

  it("clears an optional number, and no other", async () => {
    const setValue = show("alpha.offset");
    fireEvent.change(screen.getByLabelText("Rate"), { target: { value: "" } });
    expect(save().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Rate"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Offset"), { target: { value: "" } });
    fireEvent.click(save());
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("alpha.offset", ""));
  });

  it("takes the range from the schema", () => {
    show("alpha.rate");
    fireEvent.change(screen.getByLabelText("Rate"), { target: { value: "10" } });
    expect(screen.getByText(/between 1 and 9/)).toBeTruthy();
    expect(save().disabled).toBe(true);
  });

  it("shows only that a secret is set, and writes what is typed", async () => {
    const setValue = show("beta.token");
    const field = screen.getByLabelText("Token") as HTMLInputElement;
    expect(field.value).toBe("");
    expect(field.placeholder).toBe("Set");
    fireEvent.change(field, { target: { value: "new" } });
    fireEvent.click(save());
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("beta.token", "new"));
  });
});

describe("configLabel", () => {
  it.each([
    ["voltage_drop_mv_per_s", "Voltage drop (mV/s)"],
    ["repairs_per_window", "Repairs per window"],
    ["max_current_a", "Max current (A)"],
    ["lat_deg", "Latitude (°)"],
    ["mdns_enabled", "mDNS enabled"],
  ])("%s reads %s", (key, label) => expect(configLabel(key)).toBe(label));
});
