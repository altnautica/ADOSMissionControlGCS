import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const toastSpy = vi.fn();

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ toast: toastSpy }),
}));

import { useParamPanelActions, type ParamActionSource } from "@/hooks/use-param-panel-actions";
import type { FlashCommitOutcome } from "@/hooks/use-flash-commit-toast";
import { IntlWrapper } from "../helpers/intl-wrapper";
import messages from "../../locales/en.json";

const m = messages.panelCommit;

function setup(overrides: Partial<ParamActionSource> = {}) {
  const source = {
    saveAllToRam: vi.fn(async () => true),
    commitToFlash: vi.fn(async () => ({ sent: true, acknowledged: true })),
    revertAll: vi.fn(),
    ...overrides,
  };
  const hook = renderHook(() => useParamPanelActions(source), { wrapper: IntlWrapper });
  return { source, hook };
}

describe("useParamPanelActions", () => {
  beforeEach(() => toastSpy.mockClear());

  it("reports a full save as saved and clears the saving flag", async () => {
    const { hook } = setup();
    let ok = false;
    await act(async () => {
      ok = await hook.result.current.save();
    });
    expect(ok).toBe(true);
    expect(toastSpy).toHaveBeenCalledWith(m.saved, "success");
    expect(hook.result.current.saving).toBe(false);
  });

  it("reports a partial save as a warning, never as saved", async () => {
    const { hook } = setup({ saveAllToRam: vi.fn(async () => false) });
    await act(async () => {
      await hook.result.current.save();
    });
    expect(toastSpy).toHaveBeenCalledWith(m.partialSave, "warning");
    expect(toastSpy).not.toHaveBeenCalledWith(m.saved, "success");
  });

  it("holds the saving flag while the write is in flight", async () => {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    const { hook } = setup({ saveAllToRam: vi.fn(() => promise) });
    let pending: Promise<boolean> = Promise.resolve(false);
    act(() => {
      pending = hook.result.current.save();
    });
    expect(hook.result.current.saving).toBe(true);
    await act(async () => {
      resolve(true);
      await pending;
    });
    expect(hook.result.current.saving).toBe(false);
  });

  it("never claims persistence for an unacknowledged flash commit", async () => {
    const { hook } = setup({
      commitToFlash: vi.fn(async () => ({ sent: true, acknowledged: false })),
    });
    await act(async () => {
      await hook.result.current.flash();
    });
    expect(toastSpy).toHaveBeenCalledWith(m.flashUnacknowledged, "warning");
  });

  it("reverts to the FC values and says so", () => {
    const { hook, source } = setup();
    act(() => hook.result.current.revert());
    expect(source.revertAll).toHaveBeenCalledTimes(1);
    expect(toastSpy).toHaveBeenCalledWith(m.reverted, "info");
  });

  it("holds the flashing flag during a commit and ignores a second press", async () => {
    const { promise, resolve } = Promise.withResolvers<{ sent: boolean; acknowledged: boolean }>();
    const commitToFlash = vi.fn(() => promise);
    const { hook } = setup({ commitToFlash } as unknown as Partial<ParamActionSource>);
    let first: Promise<FlashCommitOutcome> | undefined;
    act(() => {
      first = hook.result.current.flash();
    });
    expect(hook.result.current.flashing).toBe(true);
    let second: Promise<FlashCommitOutcome> | undefined;
    act(() => {
      second = hook.result.current.flash();
    });
    expect(commitToFlash).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve({ sent: true, acknowledged: true });
      expect(await second).toEqual(await first);
    });
    expect(hook.result.current.flashing).toBe(false);
  });
});
