/**
 * @license GPL-3.0-only
 *
 * The plugin detail page reads and changes the plugin on its node's agent
 * only: a node out of reach, a failed read and a plugin that is not there are
 * told apart, a removal goes to the agent, and the node's stop reason is shown
 * when it has one.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { render, screen, fireEvent, act } from "@testing-library/react";

import messages from "../../../../../locales/en.json";
import { PluginAgentError } from "@/lib/agent/plugin-client";
import type { PluginAgentManifestDetail } from "@/lib/agent/plugin-client-types";
import PluginDetailPage from "../[id]/page";

const toast = vi.fn();
const push = vi.fn();
const agentRemove = vi.fn(async (_id: string) => undefined);
const node = { attached: true };
const agentGet = vi.fn();
const detail: { current: PluginAgentManifestDetail } = { current: makeDetail(null) };

function makeDetail(failureReason: string | null): PluginAgentManifestDetail {
  return {
    install: {
      plugin_id: "com.example.thermal",
      version: "1.0.0",
      source: "registry",
      source_uri: null,
      signer_id: null,
      manifest_hash: "abcdef0123456789abcdef",
      status: "enabled",
      revocation_pending: false,
      failure_reason: failureReason,
      installed_at: 0,
      enabled_at: null,
      permissions: {},
    },
    manifest: {
      id: "com.example.thermal",
      version: "1.0.0",
      name: "Thermal",
      risk: "low",
      halves: ["agent"],
      permissions: [],
    },
  } as unknown as PluginAgentManifestDetail;
}

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "com.example.thermal" }),
  useSearchParams: () => new URLSearchParams("device=dev-1"),
  useRouter: () => ({ push }),
}));
vi.mock("@/lib/plugins/node-agent-reach", () => ({
  resolveNodeAgentReach: () =>
    node.attached ? { hostUrl: "http://192.168.1.50:8080", apiKey: "k", peerDeviceId: null } : null,
  pluginClientForReach: () => ({ get: agentGet, remove: agentRemove }),
}));
vi.mock("@/components/plugins/PluginSettingsSections", () => ({
  PluginSettingsSections: () => null,
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

async function renderPage() {
  await act(async () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PluginDetailPage />
      </NextIntlClientProvider>,
    );
  });
}

beforeEach(() => {
  toast.mockReset();
  push.mockReset();
  agentRemove.mockClear();
  node.attached = true;
  detail.current = makeDetail(null);
  agentGet.mockReset().mockImplementation(async () => detail.current);
});

describe("PluginDetailPage", () => {
  it("says the node is out of reach, not that the extension is missing", async () => {
    node.attached = false;
    await renderPage();
    expect(screen.getByText(messages.plugins.detail.unreachable)).toBeTruthy();
    expect(screen.queryByText(messages.plugins.detail.notFound)).toBeNull();
  });

  it("gives the reason a read failed, and reads again on Retry", async () => {
    agentGet.mockRejectedValueOnce(new PluginAgentError(1, "host_io", "the plugin host is restarting"));
    await renderPage();
    expect(screen.getByRole("status").textContent).toContain("the plugin host is restarting");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: messages.common.retry }));
    });
    expect(screen.getByText("Thermal")).toBeTruthy();
  });

  it("says not installed only when the node says so", async () => {
    agentGet.mockRejectedValueOnce(new PluginAgentError(14, "not_found", "plugin com.example.thermal not installed"));
    await renderPage();
    expect(screen.getByText(messages.plugins.detail.notFound)).toBeTruthy();
    agentGet.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  });

  it("removes the plugin on the node's agent", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    const buttons = screen.getAllByRole("button", { name: "Remove" });
    await act(async () => {
      fireEvent.click(buttons[buttons.length - 1]);
    });
    expect(agentRemove).toHaveBeenCalledWith("com.example.thermal");
    expect(push).toHaveBeenCalledWith("/config/plugins");
  });

  it("shows the reason the node stopped the plugin", async () => {
    detail.current = makeDetail("tampered: agent/x.py digest mismatch");
    await renderPage();
    expect(screen.getByText(messages.plugins.detail.field.failureReason)).toBeTruthy();
    expect(screen.getByText("tampered: agent/x.py digest mismatch")).toBeTruthy();
  });

  it("shows no reason row for a plugin that has not failed", async () => {
    await renderPage();
    expect(screen.getByText("Thermal")).toBeTruthy();
    expect(screen.queryByText(messages.plugins.detail.field.failureReason)).toBeNull();
  });
});
