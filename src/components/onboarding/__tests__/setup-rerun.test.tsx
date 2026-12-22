/**
 * Running setup again starts from the saved choices, so finishing it without a
 * change keeps them, and cancelling puts back what the steps applied at once.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../steps/DisclaimerBody", () => ({ DisclaimerBody: () => <div /> }));

import { useSettingsStore } from "@/stores/settings-store";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { WelcomeModal } from "../WelcomeModal";

const SAVED = {
  units: "imperial",
  demoMode: false,
  audioEnabled: true,
  operatorRegion: "FR",
  locale: "en",
} as const;

beforeEach(() => {
  useSettingsStore.setState({ _hasHydrated: true, onboarded: false, disclaimerAccepted: true, ...SAVED });
});
afterEach(cleanup);

describe("setup run again", () => {
  it("keeps every saved choice when nothing is changed", () => {
    renderWithIntl(<WelcomeModal />);
    // The last step's button finishes the wizard; off-screen steps are inert.
    const finish = screen.getAllByRole("button", { hidden: true }).at(-1);
    act(() => fireEvent.click(finish!));
    expect(useSettingsStore.getState()).toMatchObject({ ...SAVED, onboarded: true });
  });

  it("restores the language it changed when cancelled", () => {
    renderWithIntl(<WelcomeModal />);
    act(() => fireEvent.click(screen.getByRole("button", { name: /Deutsch/ })));
    expect(useSettingsStore.getState().locale).toBe("de");
    act(() => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
    expect(useSettingsStore.getState()).toMatchObject({ ...SAVED, onboarded: true });
  });

  it("offers no cancel on a first run", () => {
    useSettingsStore.setState({ disclaimerAccepted: false });
    renderWithIntl(<WelcomeModal />);
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });
});
