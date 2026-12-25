/**
 * @license GPL-3.0-only
 *
 * The calibration's writes: the restore turns automatic tuning back on last,
 * because a manual setting turns it off, and a write the agent answered with a
 * warning counts as failed.
 */

import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { renderHook } from "@testing-library/react";

import messages from "../../../../../locales/en.json";
import type { PickedStatusRadio } from "../status-radio";

const api = vi.hoisted(() => ({
  getVideoConfig: vi.fn(),
  setFec: vi.fn(),
  setMcs: vi.fn(),
  setAdaptive: vi.fn(),
}));
vi.mock("@/lib/api/ground-station-api", () => ({ groundStationApiFromAgent: () => api }));

import { useRadioCalibration } from "../use-radio-calibration";

const receiver = { current: { radio: null, hostname: null, updatedAt: null } as PickedStatusRadio };

function callbacks() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <NextIntlClientProvider locale="en" messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
  return renderHook(() => useRadioCalibration("http://drone.local:8080", "k", receiver), { wrapper }).result.current;
}

const radio = { mcs_index: 3, fec_k: 8, fec_n: 12 };

beforeEach(() => {
  vi.clearAllMocks();
  for (const write of [api.setFec, api.setMcs, api.setAdaptive]) write.mockResolvedValue({});
});

describe("useRadioCalibration", () => {
  it("reads the saved setting, with the live controller state before the saved one", async () => {
    api.getVideoConfig.mockResolvedValue({ radio, adaptive: { available: true, adaptive_bitrate_enabled: false } });
    await expect(callbacks().calibrationReadSaved()).resolves.toEqual({
      trio: { mcs: 3, fecK: 8, fecN: 12 },
      adaptive: false,
    });
    api.getVideoConfig.mockResolvedValue({ radio, adaptive: { available: true } });
    await expect(callbacks().calibrationReadSaved()).resolves.toMatchObject({ adaptive: true });
  });

  it("refuses when the agent could not read its own config", async () => {
    api.getVideoConfig.mockResolvedValue({ configError: "bad yaml", adaptive: {} });
    await expect(callbacks().calibrationReadSaved()).rejects.toThrow();
  });

  it("turns automatic tuning back on after the manual setting", async () => {
    await callbacks().calibrationRestore({ trio: { mcs: 3, fecK: 8, fecN: 12 }, adaptive: true });
    expect(api.setAdaptive).toHaveBeenCalledExactlyOnceWith(true);
    expect(api.setAdaptive.mock.invocationCallOrder[0]).toBeGreaterThan(api.setMcs.mock.invocationCallOrder[0]);
  });

  it("leaves automatic tuning off when it was off", async () => {
    await callbacks().calibrationRestore({ trio: { mcs: 3, fecK: 8, fecN: 12 }, adaptive: false });
    expect(api.setAdaptive).not.toHaveBeenCalled();
  });

  it("fails a write the radio did not take", async () => {
    api.setMcs.mockResolvedValue({ warnings: ["radio_unavailable"] });
    await expect(
      callbacks().calibrationRestore({ trio: { mcs: 3, fecK: 8, fecN: 12 }, adaptive: true }),
    ).rejects.toThrow();
    expect(api.setAdaptive).not.toHaveBeenCalled();
  });
});
