/**
 * @license GPL-3.0-only
 *
 * A model download whose status never moves ends as failed instead of being
 * polled forever, and a page that closed stops asking.
 */

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IntlWrapper } from "../../../../tests/helpers/intl-wrapper";

const modelStatus = vi.fn(async () => ({ installed: false, download: { state: "downloading", percent: 40 } }));
const client = {
  listModels: async () => ({ models: [], active: null }),
  download: async () => ({ status: "ok" }),
  modelStatus,
};
vi.mock("@/lib/vision/resolve-vision-client", () => ({ resolveVisionClient: () => client }));
vi.mock("@/lib/vision/model-filter", async (orig) => ({ ...(await orig<object>()), filterModelsForBoard: () => [] }));
const toast = vi.fn();
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

import { useModelPicker } from "../use-model-picker";
import { DOWNLOAD_STALL_MS, POLL_INTERVAL_MS } from "../model-picker-labels";

beforeEach(() => {
  vi.useFakeTimers();
  modelStatus.mockClear();
  toast.mockClear();
});
afterEach(() => vi.useRealTimers());

const start = async () => {
  const hook = renderHook(() => useModelPicker("node:d1", undefined), { wrapper: IntlWrapper });
  await act(async () => { await hook.result.current.startDownload("m1"); });
  return hook;
};

describe("model download polling", () => {
  it("gives up on a download that makes no progress", async () => {
    const { result } = await start();
    await act(async () => { await vi.advanceTimersByTimeAsync(DOWNLOAD_STALL_MS + 3 * POLL_INTERVAL_MS); });
    expect(result.current.downloads.m1.state).toBe("error");
    expect(toast).toHaveBeenCalledWith("The download of m1 stopped making progress.", "error");
    const asked = modelStatus.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(10 * POLL_INTERVAL_MS); });
    expect(modelStatus).toHaveBeenCalledTimes(asked);
  });

  it("stops asking once the page is closed", async () => {
    const { unmount } = await start();
    unmount();
    await vi.advanceTimersByTimeAsync(10 * POLL_INTERVAL_MS);
    expect(modelStatus).not.toHaveBeenCalled();
  });
});
