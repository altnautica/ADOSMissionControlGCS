/**
 * @license GPL-3.0-only
 *
 * The Video Link panel when the agent cannot load its config file: the agent
 * omits the radio and encoder blocks and names the fault in `configError`, and
 * the panel shows that text where the values would be.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../locales/en.json";
import { ToastProvider } from "@/components/ui/toast";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import type { AgentClient } from "@/lib/agent/client";
import { VideoLinkPanel } from "../VideoLinkPanel";

const config = vi.hoisted(() => ({ value: null as unknown }));

const client = {
  getVideoConfig: async () => config.value,
  getVideoLatency: async () => null,
  setVideoConfig: vi.fn(),
};

vi.mock("@/lib/utils", async (orig) => ({
  ...(await orig<typeof import("@/lib/utils")>()),
  isDemoMode: () => true,
}));

const agent = { agentUrl: "mock://demo", apiKey: null, client: client as unknown as AgentClient };

afterEach(() => {
  cleanup();
  config.value = null;
});

describe("VideoLinkPanel config error", () => {
  it("shows the agent's configError instead of radio and encoder values", async () => {
    config.value = {
      configError: 'config slice "/video/wfb" field "channel": invalid type',
      adaptive: {},
      hopping: null,
      link: { channel: null },
    };
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <VideoLinkPanel agent={agent} />
      </NextIntlClientProvider>,
    );
    await screen.findByText("Config file error");
    expect(
      screen.getByText('config slice "/video/wfb" field "channel": invalid type'),
    ).toBeTruthy();
    expect(screen.queryByText("Radio FEC")).toBeNull();
    expect(screen.queryByText("Encoder")).toBeNull();
  });
});

describe("VideoLinkPanel refused change", () => {
  it("says so when the radio did not take a change the agent answered 200 to", async () => {
    client.setVideoConfig.mockResolvedValue({ adaptive: {}, warnings: ["radio_unavailable"] });
    config.value = {
      adaptive: { available: true, auto: true, tier_idx: 0, tiers: [{ name: "low" }] },
      hopping: null,
    };
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <ToastProvider>
          <VideoLinkPanel agent={agent} />
        </ToastProvider>
      </NextIntlClientProvider>,
    );
    fireEvent.click(await screen.findByRole("switch"));
    await screen.findByText("Not applied: the radio did not answer.");
  });

  it("tells the operator the agent refused it", async () => {
    client.setVideoConfig.mockRejectedValue(new AgentHttpError(422, JSON.stringify({ detail: "unknown tier" })));
    config.value = {
      adaptive: { available: true, auto: true, tier_idx: 0, tiers: [{ name: "low" }] },
      hopping: null,
    };
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <ToastProvider>
          <VideoLinkPanel agent={agent} />
        </ToastProvider>
      </NextIntlClientProvider>,
    );
    fireEvent.click(await screen.findByRole("switch"));
    await screen.findByText("unknown tier");
  });
});
