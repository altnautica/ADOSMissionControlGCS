/**
 * @license GPL-3.0-only
 *
 * DroneCAN settings with no drone selected: the page offers the connected
 * drones it can work with instead of sending the operator elsewhere.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import messages from "../../../../../locales/en.json";
import { useDroneManager } from "@/stores/drone-manager";
import { CanConfigPage } from "../CanConfigPage";

const before = useDroneManager.getState();
const forwardsCan = { enableCanForward: vi.fn() };

function open(drones: { id: string; name: string; protocol: object }[], selectDrone = vi.fn()) {
  useDroneManager.setState({ drones: new Map(drones.map((d) => [d.id, d])) as never, selectedDroneId: null, selectDrone });
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CanConfigPage />
    </NextIntlClientProvider>,
  );
  return selectDrone;
}

afterEach(() => {
  cleanup();
  useDroneManager.setState(before, true);
});

describe("CanConfigPage · no drone selected", () => {
  it("lists the drones that forward CAN and opens the one chosen", () => {
    const selectDrone = open([
      { id: "a", name: "Alpha", protocol: forwardsCan },
      { id: "b", name: "Bravo", protocol: {} },
    ]);
    expect(screen.queryByRole("button", { name: "Bravo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Alpha" }));
    expect(selectDrone).toHaveBeenCalledWith("a");
  });

  it("says to connect one when there is none", () => {
    open([]);
    expect(screen.getByText(messages.canConfig.noDrone)).toBeInTheDocument();
  });
});
