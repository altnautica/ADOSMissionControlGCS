/**
 * @module LcdThemeToggle.test
 * @description Verifies the LCD dark / light toggle: store-bound
 * active state, agent client invocation, sync button enable
 * behavior.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../helpers/intl-wrapper";

vi.mock("idb-keyval", () => {
  const store = new Map<string, unknown>();
  return {
    get: vi.fn(async (key: string) => store.get(key)),
    set: vi.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    }),
    del: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    clear: vi.fn(async () => {
      store.clear();
    }),
    keys: vi.fn(async () => Array.from(store.keys())),
    entries: vi.fn(async () => Array.from(store.entries())),
  };
});

const mockClient = {
  applySetup: vi.fn().mockResolvedValue({ overall: true, sections: {}, rolled_back: [], rollback_failed: {} }),
};

vi.mock("@/stores/agent-connection", () => ({
  useAgentConnectionStore: (sel: (s: unknown) => unknown) =>
    sel({ nodeDeviceId: "node-1", agentUrl: "http://gs-node.local:8080", apiKey: null, client: mockClient }),
}));

const toastFn = vi.fn();
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ toast: toastFn }),
}));

import { LcdThemeToggle } from "@/components/hardware/LcdThemeToggle";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useSettingsStore } from "@/stores/settings-store";

const initialCaps = useAgentCapabilitiesStore.getState();
const initialSettings = useSettingsStore.getState();

function setCaps(caps: Record<string, unknown>) {
  const slice = { loaded: true, display: { type: "spi-lcd", hasTouch: true }, ...caps };
  useAgentCapabilitiesStore.setState({ ...initialCaps, byDevice: { "node-1": slice as never } }, true);
}

beforeEach(() => {
  toastFn.mockClear();
  mockClient.applySetup.mockClear();
  setCaps({ uiTheme: "dark" });
  useSettingsStore.setState({ ...initialSettings, themeMode: "dark" });
});

afterEach(() => {
  useAgentCapabilitiesStore.setState(initialCaps, true);
  useSettingsStore.setState(initialSettings, true);
});

describe("LcdThemeToggle", () => {
  it("highlights the agent's current theme", () => {
    const { container } = renderWithIntl(<LcdThemeToggle nodeDeviceId="node-1" />);
    const dark = container.querySelector('[data-mode="dark"]');
    expect(dark?.getAttribute("data-active")).toBe("true");
    const light = container.querySelector('[data-mode="light"]');
    expect(light?.getAttribute("data-active")).toBe("false");
  });

  it("fires applySetup when the operator picks the other theme", async () => {
    renderWithIntl(<LcdThemeToggle nodeDeviceId="node-1" />);
    fireEvent.click(screen.getByText("Light"));
    await waitFor(() => {
      expect(mockClient.applySetup).toHaveBeenCalledWith({
        ui: { theme: "light" },
      });
    });
  });

  it("disables the sync button when GCS and agent themes already match", () => {
    renderWithIntl(<LcdThemeToggle nodeDeviceId="node-1" />);
    const btn = screen.getByText("Already in sync").closest("button");
    expect(btn?.hasAttribute("disabled")).toBe(true);
  });

  it("enables and labels the sync button when themes diverge", () => {
    useSettingsStore.setState({ ...initialSettings, themeMode: "light" });
    renderWithIntl(<LcdThemeToggle nodeDeviceId="node-1" />);
    const btn = screen.getByText("Sync from my GCS").closest("button");
    expect(btn).not.toBeNull();
    expect(btn!.hasAttribute("disabled")).toBe(false);
  });

  it("marks no theme active while the node has not reported one", () => {
    setCaps({});
    const { container } = renderWithIntl(<LcdThemeToggle nodeDeviceId="node-1" />);
    expect(container.querySelectorAll('[data-active="true"]')).toHaveLength(0);
  });

  it("goes back to the reported theme when the node never takes the new one", async () => {
    vi.useFakeTimers();
    try {
      const { container } = renderWithIntl(<LcdThemeToggle nodeDeviceId="node-1" />);
      fireEvent.click(screen.getByText("Light"));
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(container.querySelector('[data-mode="light"]')?.getAttribute("data-active")).toBe("true");
      await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
      expect(container.querySelector('[data-mode="dark"]')?.getAttribute("data-active")).toBe("true");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not keep a theme the node answered it could not apply", async () => {
    mockClient.applySetup.mockResolvedValueOnce({
      overall: false,
      sections: { ui: { ok: false, message: "UI settings not saved: disk full" } },
      rolled_back: [],
      rollback_failed: {},
    });
    const { container } = renderWithIntl(<LcdThemeToggle nodeDeviceId="node-1" />);
    fireEvent.click(screen.getByText("Light"));
    await waitFor(() => expect(toastFn).toHaveBeenCalledWith("UI settings not saved: disk full", "error"));
    expect(container.querySelector('[data-mode="dark"]')?.getAttribute("data-active")).toBe("true");
  });

  it("rolls back the optimistic theme when applySetup rejects", async () => {
    mockClient.applySetup.mockRejectedValueOnce(new Error("boom"));
    const { container } = renderWithIntl(<LcdThemeToggle nodeDeviceId="node-1" />);
    fireEvent.click(screen.getByText("Light"));
    await waitFor(() => {
      expect(toastFn).toHaveBeenCalledWith("Could not apply theme", "error");
    });
    const dark = container.querySelector('[data-mode="dark"]');
    expect(dark?.getAttribute("data-active")).toBe("true");
  });
});
