/**
 * Spoken prompts follow the alert sounds: silent while those are off, and at
 * their volume while they are on.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { IntlWrapper } from "../../../../../tests/helpers/intl-wrapper";
import { FlightFlowOverlays } from "../FlightFlowOverlays";
import { parsePilotState } from "@/lib/hud/cockpit-frames";
import { demoPilotWire } from "@/mock/mock-pilot";
import { useSettingsStore } from "@/stores/settings-store";

const speak = vi.fn<(u: { text: string; volume: number }) => void>();

beforeEach(() => {
  speak.mockClear();
  vi.stubGlobal("speechSynthesis", { speak });
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    lang = "";
    volume = 1;
    constructor(readonly text: string) {}
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The low-battery return countdown starts, which has a prompt. */
function startReturn() {
  const pilot = (over: Record<string, unknown>) => parsePilotState(demoPilotWire(over));
  const { rerender } = render(<FlightFlowOverlays droneId="voice-test" pilot={pilot({ rth_countdown_s: null })} />, { wrapper: IntlWrapper });
  rerender(<FlightFlowOverlays droneId="voice-test" pilot={pilot({ rth_countdown_s: 9 })} />);
}

it("says nothing while alert sounds are off", () => {
  useSettingsStore.setState({ audioEnabled: false });
  startReturn();
  expect(speak).not.toHaveBeenCalled();
});

it("speaks at the alert volume while they are on", () => {
  useSettingsStore.setState({ audioEnabled: true, audioVolume: 0.35 });
  startReturn();
  expect(speak).toHaveBeenCalledTimes(1);
  expect(speak.mock.calls[0][0].volume).toBe(0.35);
});
