/**
 * The preview names what is wrong with a manifest and still renders the rest.
 * @license GPL-3.0-only
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui/toast";
import { useSettingsStore } from "@/stores/settings-store";
import enMessages from "../../../../../locales/en.json";
import { SettingsPreview } from "../SettingsPreview";

vi.mock("@/components/vision/ModelPicker", () => ({ ModelPicker: () => null }));

const MANIFEST = `
id: com.example.follow
version: 1.0.0
gcs:
  contributes:
    settings:
      - id: position
        title: settings.position
        visual: { kind: orbit, bind: { distance: distance_m, angle: angel_deg } }
      - id: extra
        title: settings.extra
        visual: { kind: hologram }
    parameters:
      - key: distance_m
        schema: { type: number, minimum: 3, maximum: 30, default: 6 }
        ui: { widget: range, label: settings.distance, group: position, unit: m }
      - key: beep
        schema: { type: boolean, default: false }
        ui: { label: settings.beep, group: extra }
`;
const LOCALE = JSON.stringify({ "settings.position": "Position", "settings.extra": "Extra", "settings.distance": "Follow distance" });

function drop(files: File[]) {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ToastProvider>
        <SettingsPreview />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Choose files"), { target: { files } });
}

beforeEach(() => useSettingsStore.setState({ units: "metric" }));

describe("SettingsPreview", () => {
  it("lists three named problems and renders the rest", async () => {
    drop([new File([MANIFEST], "manifest.yaml"), new File([LOCALE], "en.json")]);
    const problems = await screen.findByRole("group", { name: "Problems" });
    await waitFor(() =>
      expect(within(problems).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
        "position refers to a setting that is not declared: angel_deg",
        "Section extra has an unknown drawing: hologram",
        "locales/en.json has no text for settings.beep",
      ]),
    );
    // Both sections, the drawing with the role that is left, and the unnamed
    // switch in readable words.
    expect(screen.getByRole("region", { name: "Position" }).querySelector("svg[role=group]")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Beep" })).toBeTruthy();
  });

  it("changes its width, and lets a change be tried", async () => {
    drop([new File([MANIFEST], "manifest.yaml"), new File([LOCALE], "en.json")]);
    const slider = (await screen.findAllByRole("slider")).find((el) => el.tagName === "INPUT") as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "12" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Cockpit drawer" }));
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("names a file it cannot read, and one it does not know", async () => {
    drop([new File(["gcs: ["], "manifest.yaml"), new File(["x"], "icon.png")]);
    expect(await screen.findByText(/^manifest\.yaml could not be read/)).toBeTruthy();
    expect(screen.getByText("icon.png is neither a manifest nor a locale file")).toBeTruthy();
    expect(screen.getByText("This manifest declares no settings.")).toBeTruthy();
  });
});
