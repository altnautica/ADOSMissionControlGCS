/**
 * An installed extension's panel against a node: what it reads, how it says a
 * value is not the drone's, and that a write goes to that node's agent.
 * @license GPL-3.0-only
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";

const agent = vi.hoisted(() => ({
  reach: vi.fn<() => unknown>(),
  getConfig: vi.fn<() => Promise<Record<string, unknown>>>(),
  setConfig: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getLocale: vi.fn<(pluginId: string, lang: string) => Promise<Record<string, string> | null>>(),
}));

vi.mock("@/lib/plugins/node-agent-reach", () => ({
  resolveNodeAgentReach: agent.reach,
  pluginClientForReach: () => agent,
}));
vi.mock("@/components/vision/ModelPicker", () => ({ ModelPicker: () => null }));

import { ToastProvider } from "@/components/ui/toast";
import { usePluginConfigCache } from "@/lib/plugins/config-cache";
import type { PluginParameter } from "@/lib/plugins/parameters/schema";
import { resetPluginLocaleCache } from "@/lib/plugins/plugin-locale";
import { useSettingsStore } from "@/stores/settings-store";
import enMessages from "../../../../../locales/en.json";
import { PluginParametersPanel } from "../PluginParametersPanel";

const PLUGIN = "com.example.followme";
const UNREAD = enMessages.plugins.parameters.unreadNote;
const DISTANCE: PluginParameter = {
  key: "follow_distance_m",
  schema: { type: "number", minimum: 1, maximum: 30, default: 8 },
  binding: "plugin.config",
  ui: { label: "Follow distance", group: "settings.title" },
};

function renderPanel(parameters: PluginParameter[] = [DISTANCE], locale = "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={enMessages}>
      <ToastProvider>
        <PluginParametersPanel droneId="drone-1" pluginId={PLUGIN} parameters={parameters} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

const field = () => screen.getByRole("spinbutton") as HTMLInputElement;
function type(value: string) {
  fireEvent.change(field(), { target: { value } });
  fireEvent.blur(field());
}

beforeEach(() => {
  resetPluginLocaleCache();
  usePluginConfigCache.setState({ values: {} });
  useSettingsStore.setState({ units: "metric" });
  agent.reach.mockReset().mockReturnValue({ hostUrl: "http://node.example.com:8080", apiKey: "k", peerDeviceId: null });
  agent.getConfig.mockReset().mockResolvedValue({});
  agent.setConfig.mockReset().mockResolvedValue({ set: true, scope: "drone" });
  agent.getLocale.mockReset().mockResolvedValue({});
});

describe("reading", () => {
  it("shows what the drone holds", async () => {
    agent.getConfig.mockResolvedValue({ follow_distance_m: 12 });
    renderPanel();
    await waitFor(() => expect(field().value).toBe("12"));
    expect(screen.queryByText(UNREAD)).toBeNull();
    expect(screen.queryByText("Default")).toBeNull();
  });

  it("locks the controls until the drone has answered", async () => {
    let answer: (values: Record<string, unknown>) => void = () => {};
    agent.getConfig.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderPanel();
    expect(field().disabled).toBe(true);
    answer({ follow_distance_m: 12 });
    await waitFor(() => expect(field().disabled).toBe(false));
  });

  it("says that nothing could be read, and reads again on Retry", async () => {
    agent.getConfig.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({ follow_distance_m: 12 });
    renderPanel();
    expect(await screen.findByText(UNREAD)).toBeTruthy();
    expect(field().value).toBe("8");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(field().value).toBe("12"));
    expect(screen.queryByText(UNREAD)).toBeNull();
  });

  it("treats a drone without a path as unread, not as one on defaults", async () => {
    agent.reach.mockReturnValue(null);
    renderPanel();
    expect(await screen.findByText(UNREAD)).toBeTruthy();
  });
});

describe("writing", () => {
  it("sends the value to the drone's agent and then holds it", async () => {
    renderPanel();
    await waitFor(() => expect(field().disabled).toBe(false));
    type("15");
    expect(agent.setConfig).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(agent.setConfig).toHaveBeenCalledWith(PLUGIN, "follow_distance_m", 15, "drone"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
    expect(field().value).toBe("15");
    expect(screen.queryByText("Default")).toBeNull();
  });

  it.each([
    ["the agent's own refusal", new Error("value above the limit"), "The drone did not take this change: value above the limit"],
    ["no answer at all", new TypeError("Failed to fetch"), enMessages.plugins.parameters.agentUnreachable],
  ])("names %s", async (_case, error, text) => {
    agent.setConfig.mockRejectedValue(error);
    renderPanel();
    await waitFor(() => expect(field().disabled).toBe(false));
    type("15");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("shows a setting the agent owns without letting it change", async () => {
    renderPanel([{ ...DISTANCE, binding: "agent.config" }]);
    expect(await screen.findByText(enMessages.plugins.parameters.agentManaged)).toBeTruthy();
    expect(field().disabled).toBe(true);
  });
});

describe("the plugin's words", () => {
  it("come from the node, in the app's language, else in English", async () => {
    agent.getLocale.mockImplementation(async (_id, lang) => (lang === "en" ? { "settings.title": "Flying" } : null));
    renderPanel([DISTANCE], "de");
    expect(await screen.findByText("Flying")).toBeTruthy();
    expect(agent.getLocale.mock.calls.map((c) => c[1])).toEqual(["de", "en"]);
  });

  it("are readable when the node cannot serve them", async () => {
    agent.getLocale.mockRejectedValue(new Error("offline"));
    renderPanel();
    await waitFor(() => expect(agent.getLocale).toHaveBeenCalled());
    expect(screen.getByText("Settings")).toBeTruthy();
    expect(screen.queryByText("settings.title")).toBeNull();
  });
});

describe("the remaining controls", () => {
  it("names the set bits and stages an integer", async () => {
    agent.getConfig.mockResolvedValue({ flags: 5 });
    const flags: PluginParameter = {
      key: "flags",
      schema: { type: "integer" },
      ui: { label: "Flags", widget: "bitmask", bits: [{ bit: 0, label: "Alpha" }, { bit: 1, label: "Bravo" }, { bit: 2, label: "Charlie" }] },
    };
    renderPanel([flags]);
    fireEvent.click(await screen.findByText("Alpha, Charlie (5)"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getAllByRole("checkbox")[1]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(agent.setConfig).toHaveBeenCalledWith(PLUGIN, "flags", 7, "drone"));
  });

  it("keeps the detector to one row until Change", async () => {
    renderPanel([{ key: "detector", schema: { type: "string", default: "" }, binding: "engine.detector", ui: { label: "Detector", widget: "model" } }]);
    expect(await screen.findByText("Detector")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change" }).getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("button", { name: "Close" }).getAttribute("aria-expanded")).toBe("true");
  });
});
