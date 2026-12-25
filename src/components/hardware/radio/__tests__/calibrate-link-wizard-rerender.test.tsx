/**
 * @license GPL-3.0-only
 *
 * A calibration run puts the transmitter back where it found it. It reads the
 * saved setting at Start and refuses to run without it, survives parent
 * re-renders (the radio panel re-renders on every poll tick), and says so when
 * the transmitter did not take the setting back.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { act, fireEvent, render, screen } from "@testing-library/react";

import messages from "../../../../../locales/en.json";
import { CalibrateLinkWizard } from "../CalibrateLinkWizard";
import type { CalMeasurement, CalSavedSetting, CalTrio } from "@/lib/api/ground-station/calibration";

const measure = (): CalMeasurement => ({
  sampledAtMs: null,
  lossPercent: null,
  fecFailed: null,
  validRxPacketsPerS: null,
  bitrateKbps: null,
  rssiDbm: null,
});

const SAVED: CalSavedSetting = { trio: { mcs: 4, fecK: 7, fecN: 13 }, adaptive: true };

function link(saved: CalSavedSetting = SAVED) {
  return {
    readSaved: vi.fn(async () => saved),
    sweep: vi.fn(async (_trio: CalTrio) => {}),
    restore: vi.fn(async (_saved: CalSavedSetting) => {}),
  };
}

function wizard(callbacks: ReturnType<typeof link>) {
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      <CalibrateLinkWizard
        open
        onClose={() => {}}
        {...callbacks}
        measure={measure}
        receiverName="ground-1"
      />
    </NextIntlClientProvider>
  );
}

async function press(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
}

describe("CalibrateLinkWizard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not revert or abort a running sweep when the parent re-renders", async () => {
    const first = link();
    const { rerender } = render(wizard(first));
    await press("Start sweep");
    expect(first.sweep).toHaveBeenCalledTimes(1);

    const next = link();
    await act(async () => {
      rerender(wizard(next));
    });

    expect(first.restore).not.toHaveBeenCalled();
    expect(next.restore).not.toHaveBeenCalled();
    // Still running: the cancel control is shown, not Start.
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("restores the setting read at Start when the dialog unmounts mid-run", async () => {
    const callbacks = link();
    const { unmount } = render(wizard(callbacks));
    await press("Start sweep");
    // The transmitter now reports the setting under test; the run keeps the
    // one it read before it changed anything.
    callbacks.readSaved.mockResolvedValue({ trio: { mcs: 1, fecK: 8, fecN: 16 }, adaptive: false });
    unmount();
    expect(callbacks.restore).toHaveBeenCalledExactlyOnceWith(SAVED);
  });

  it("changes nothing when the saved setting cannot be read", async () => {
    const callbacks = link();
    callbacks.readSaved.mockRejectedValue(new Error("offline"));
    render(wizard(callbacks));
    await press("Start sweep");

    expect(callbacks.sweep).not.toHaveBeenCalled();
    expect(screen.getByText(/Calibration did not start/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start sweep" })).toBeEnabled();
  });

  it("does not start a sweep once the dialog closed while the setting was read", async () => {
    const callbacks = link();
    const read = Promise.withResolvers<CalSavedSetting>();
    callbacks.readSaved.mockReturnValue(read.promise);
    const { unmount } = render(wizard(callbacks));
    await press("Start sweep");
    unmount();
    await act(async () => read.resolve(SAVED));
    expect(callbacks.sweep).not.toHaveBeenCalled();
  });

  it("reports a restore the transmitter did not take, and never calls it restored", async () => {
    const callbacks = link();
    callbacks.restore.mockRejectedValue(new Error("offline"));
    render(wizard(callbacks));
    await press("Start sweep");
    await press("Cancel");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });

    expect(screen.getByRole("alert")).toHaveTextContent("MCS 4, FEC 7/13");
    expect(screen.queryByText("Restored previous settings.")).toBeNull();
  });
});
