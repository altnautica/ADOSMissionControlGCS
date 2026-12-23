/**
 * Renders a settings panel from a manifest's `gcs.contributes` block over an
 * in-memory vehicle: `written` records what reached it, in order.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { vi } from "vitest";

import { parsePluginSettings } from "@/lib/plugins/parameters/plugin-settings";
import type { SettingValue } from "@/lib/plugins/parameters/settings";
import { ToastProvider } from "@/components/ui/toast";
import enMessages from "../../../../../locales/en.json";

import { SettingsPanelView, type SettingsPanelVariant } from "../SettingsPanelView";
import type { ConfigReadState } from "../use-plugin-config";
import type { LiveReadings } from "../use-live-readings";
import type { StagedValue } from "../use-setting-edits";

export interface PanelHarnessOptions {
  stored?: Record<string, SettingValue>;
  strings?: Record<string, string>;
  readState?: ConfigReadState;
  variant?: SettingsPanelVariant;
  live?: LiveReadings;
  /** Why the vehicle refuses a write, by key. */
  refuse?: Record<string, string>;
}

export function renderPanel(contributes: unknown, options: PanelHarnessOptions = {}) {
  const written: [string, StagedValue][] = [];
  const reload = vi.fn();
  const settings = parsePluginSettings(contributes, () => {});
  function Harness() {
    const [stored, setStored] = useState<Record<string, SettingValue | undefined>>(options.stored ?? {});
    return (
      <SettingsPanelView
        settings={settings}
        strings={options.strings ?? {}}
        variant={options.variant}
        live={options.live}
        guardId="test-panel"
        config={{
          stored,
          readState: options.readState ?? "read",
          reload,
          write: async (key, value) => {
            written.push([key, value]);
            const reason = options.refuse?.[key];
            if (reason) return reason;
            setStored((s) => ({ ...s, [key]: value ?? undefined }));
            return null;
          },
        }}
      />
    );
  }
  const view = render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ToastProvider>
        <Harness />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
  const row = (key: string) => {
    const el = view.container.querySelector<HTMLElement>(`[data-param="${key}"]`);
    if (!el) throw new Error(`no row for ${key}`);
    return el;
  };
  return { ...view, written, reload, row };
}

/** Give every drawing a real size: 400 by its own height, one pixel a unit. */
export function sizeDrawings(): void {
  vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockImplementation(function (this: SVGElement) {
    const [, , width, height] = (this.getAttribute("viewBox") ?? "0 0 400 280").split(" ").map(Number);
    return new DOMRect(0, 0, width, height);
  });
}
