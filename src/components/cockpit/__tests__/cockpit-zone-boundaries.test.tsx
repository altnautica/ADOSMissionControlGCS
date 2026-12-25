/**
 * @license GPL-3.0-only
 *
 * One broken cockpit part never takes the rest with it: a tip or an instrument
 * that throws leaves STOP, the alerts and the flight column; a broken top bar,
 * or a broken flight screen, leaves a STOP that opens the same hold-to-confirm.
 */

import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ broken: "" }));

vi.mock("@/components/cockpit/TipLayer", () => ({
  TipLayer: () => {
    if (h.broken === "tips") throw new Error("tips failed");
    return null;
  },
}));
vi.mock("@/components/cockpit/flight/StatusPill", () => ({
  StatusPill: () => {
    if (h.broken === "top-bar") throw new Error("pill failed");
    return null;
  },
}));
vi.mock("@/hooks/use-rc-dispatcher", () => ({
  useRcDispatcher: () => {
    if (h.broken === "screen") throw new Error("dispatcher failed");
  },
}));

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import layoutSpec from "@/lib/cockpit-spec/layout.json";
import { registerBuiltins } from "@/lib/skills";
import { useSkillConfirmStore } from "@/stores/skill-confirm-store";
import { CockpitView } from "../CockpitView";

async function expectStopWorks() {
  fireEvent.click(screen.getByTestId("cockpit-kill"));
  await waitFor(() => expect(useSkillConfirmStore.getState().pending).not.toBeNull());
  expect(useSkillConfirmStore.getState().pending!.policy.holdMs).toBe(layoutSpec.holds_ms.stop);
}

beforeEach(() => {
  registerBuiltins();
  useSkillConfirmStore.setState({ pending: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  useSkillConfirmStore.getState().resolvePending(false);
  cleanup();
  h.broken = "";
  vi.restoreAllMocks();
});

describe("a cockpit part that throws", () => {
  it("leaves the top bar, the alerts and the flight column when a tip fails", async () => {
    h.broken = "tips";
    renderWithIntl(<CockpitView droneId="zones-drone" />);
    expect(screen.getByTestId("fs-menu-button")).toBeTruthy();
    expect(screen.getByTestId("cockpit-alerts")).toBeTruthy();
    expect(screen.getByTestId("left-column")).toBeTruthy();
    await expectStopWorks();
  });

  it("leaves STOP when the top bar fails", async () => {
    h.broken = "top-bar";
    renderWithIntl(<CockpitView droneId="zones-drone" />);
    expect(screen.queryByTestId("fs-menu-button")).toBeNull();
    expect(screen.getByTestId("cockpit-alerts")).toBeTruthy();
    await expectStopWorks();
  });

  it("leaves STOP when the whole flight screen fails", async () => {
    h.broken = "screen";
    renderWithIntl(<CockpitView droneId="zones-drone" />);
    expect(screen.queryByTestId("flight-screen")).toBeNull();
    await expectStopWorks();
  });
});
