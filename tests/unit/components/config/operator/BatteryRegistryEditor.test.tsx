/**
 * A pack added in the registry editor reports health projected from its
 * cycle count, until the operator enters an override.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { BatteryRegistryEditor } from "@/components/config/operator/BatteryRegistryEditor";
import { useBatteryRegistryStore } from "@/stores/battery-registry-store";

vi.mock("next-intl", () => ({ useTranslations: () => (k: string) => k }));

describe("BatteryRegistryEditor", () => {
  beforeEach(() => {
    useBatteryRegistryStore.setState({ packs: {}, persistToIDB: vi.fn(async () => {}) });
  });

  it("decays a new pack's health with its entered cycles", () => {
    render(<BatteryRegistryEditor />);
    fireEvent.click(screen.getByText("add"));
    const [pack] = Object.values(useBatteryRegistryStore.getState().packs);
    act(() => {
      useBatteryRegistryStore.getState().update(pack.id, { cycleCount: 300 });
    });
    expect(screen.getByText("85.0%")).toBeDefined();
  });

  it("shows the operator's override instead of the projection", () => {
    render(<BatteryRegistryEditor />);
    fireEvent.click(screen.getByText("add"));
    const [pack] = Object.values(useBatteryRegistryStore.getState().packs);
    act(() => {
      useBatteryRegistryStore.getState().update(pack.id, { cycleCount: 300, healthOverridePercent: 72 });
    });
    expect(screen.getByText("72.0%")).toBeDefined();
  });
});
