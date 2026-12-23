/**
 * The node Extensions page's settings: a setting picked in a search is brought
 * into view with its folded section opened, and a section for another kind of
 * node, or for one of the plugin's own pages, shows only where it applies.
 * @license GPL-3.0-only
 */

import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui/toast";
import { useSettingsStore } from "@/stores/settings-store";
import { narrowSettings, parsePluginSettings } from "@/lib/plugins/parameters/plugin-settings";
import { focusPluginSetting, useNodeSettingsIndex } from "@/lib/plugins/parameters/node-settings-index";
import { loadDemo } from "@/lib/demo/load";
import messages from "../../../../locales/en.json";
import { DronePluginParametersSection } from "../DronePluginParametersSection";

vi.mock("@/components/vision/ModelPicker", () => ({ ModelPicker: () => null }));

const FOLLOW = "com.altnautica.follow-me";
const wrapper = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={messages}>
    <ToastProvider>{children}</ToastProvider>
  </NextIntlClientProvider>
);

describe("settings search", () => {
  beforeEach(async () => {
    useSettingsStore.setState({ _hasHydrated: true, demoMode: true, units: "metric" });
    await Promise.all([loadDemo("plugins"), loadDemo("extensionLocales")]);
  });

  it("lists every extension's settings in the words their panel shows", async () => {
    const { result } = renderHook(() => useNodeSettingsIndex("alpha-1"), { wrapper });
    await waitFor(() => expect(result.current.length).toBeGreaterThan(0));
    expect(result.current).toContainEqual(
      expect.objectContaining({ pluginId: FOLLOW, key: "follow_distance_m", label: "Follow distance", section: "Position" }),
    );
    expect(result.current.filter((e) => /\.(label|title)$/.test(e.label + e.section))).toEqual([]);
  });

  it("opens the folded section of a picked setting and focuses its control", async () => {
    render(<DronePluginParametersSection agentId="alpha-1" />, { wrapper });
    const folded = await screen.findByRole("button", { name: /^LiDAR/, expanded: false });
    act(() => focusPluginSetting("com.altnautica.navigation", "navigation.lidar.rplidar.device"));
    await waitFor(() => expect(folded.getAttribute("aria-expanded")).toBe("true"));
    await waitFor(() =>
      expect(document.activeElement?.closest("[data-param]")?.getAttribute("data-param")).toBe("navigation.lidar.rplidar.device"),
    );
  });
});

describe("narrowSettings", () => {
  const param = (key: string, group: string) => ({ key, schema: { type: "boolean", default: false }, ui: { group } });
  const settings = parsePluginSettings({
    settings: [
      { id: "air", profile: ["drone"], page: "setup" },
      { id: "ground", profile: ["ground-station"], page: "relay" },
      { id: "both" },
    ],
    parameters: [param("a", "air"), param("g", "ground"), param("b", "both"), param("loose", "")],
  });
  const keys = (at: Parameters<typeof narrowSettings>[1]) => narrowSettings(settings, at).parameters.map((p) => p.key);

  it("leaves out sections for another kind of node", () => {
    expect(keys({ profile: "drone" })).toEqual(["a", "b", "loose"]);
    expect(keys({ profile: undefined })).toEqual(["a", "g", "b", "loose"]);
  });

  it("keeps only the sections a page asks for", () => {
    expect(narrowSettings(settings, { page: "relay" }).sections.map((s) => s.id)).toEqual(["ground"]);
  });
});
