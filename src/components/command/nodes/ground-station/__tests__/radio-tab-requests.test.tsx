/**
 * The Radio tab asks a ground station for its live signal once a second and for
 * everything else only as often as it changes: a slow box on a radio link
 * answers each of these requests on the same processor that moves the video.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../locales/en.json";
import { ToastProvider } from "@/components/ui/toast";
import { RadioTab } from "../RadioTab";

const URL_BASE = "http://192.168.1.60:8080";
vi.mock("@/components/command/settings/use-node-direct-agent", () => {
  const agent = { agentUrl: "http://192.168.1.60:8080", apiKey: null, client: null };
  return { useNodeDirectAgent: () => agent };
});

const ANSWERS: Record<string, unknown> = {
  "/api/v1/ground-station/status": { profile: "ground_station", link_health: { rssi_dbm: -58 } },
  "/api/v1/radio/adapters": { present: true, adapters: [], diversity: null },
  "/api/v1/ground-station/wfb/invite": { pending: [] },
  "/api/video/config": { radio: null, encoder: null, adaptive: { available: false } },
  "/api/video/latency": { latency_ms: null, source: "unavailable" },
};
const SECONDS = 20;
/** What an answer takes. */
const REPLY_MS = 120;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps the live signal at 1 Hz within four requests a second", async () => {
  const asked = new Map<string, number>();
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input).replace(URL_BASE, "");
    asked.set(path, (asked.get(path) ?? 0) + 1);
    await new Promise((resolve) => setTimeout(resolve, REPLY_MS));
    return Response.json(ANSWERS[path] ?? {});
  }));
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ToastProvider><RadioTab nodeDeviceId="gs-1" /></ToastProvider>
    </NextIntlClientProvider>,
  );
  await act(async () => { await vi.advanceTimersByTimeAsync(SECONDS * 1000); });

  expect(asked.get("/api/v1/ground-station/status")).toBeGreaterThanOrEqual(SECONDS);
  const total = [...asked.values()].reduce((sum, count) => sum + count, 0);
  expect(total / SECONDS, JSON.stringify([...asked])).toBeLessThanOrEqual(4.2);
});
