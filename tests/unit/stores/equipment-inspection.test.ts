import { beforeEach, describe, expect, it, vi } from "vitest";
import { useEquipmentRegistryStore } from "@/stores/equipment-registry-store";

describe("equipment inspection interval", () => {
  beforeEach(() => {
    useEquipmentRegistryStore.setState({ items: {}, persistToIDB: vi.fn(async () => {}) });
    useEquipmentRegistryStore.getState().upsert({
      id: "props",
      type: "prop_set",
      label: "Props",
      totalFlightHours: 0,
      inspectionIntervalHours: 25,
    });
  });

  it("clears the due state when marked inspected and re-arms after another interval", () => {
    const store = () => useEquipmentRegistryStore.getState();
    const flown = (hours: number) => store().update("props", { totalFlightHours: hours });
    flown(25);
    expect(store().isInspectionDue("props")).toBe(true);

    store().markInspected("props", "2026-01-01");
    expect(store().isInspectionDue("props")).toBe(false);

    flown(49);
    expect(store().isInspectionDue("props")).toBe(false);
    flown(50);
    expect(store().isInspectionDue("props")).toBe(true);
  });
});
