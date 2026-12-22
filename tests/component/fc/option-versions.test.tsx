/**
 * A failsafe or arming option that the vehicle's release would ignore is not
 * offered: a PX4 1.16 told to use low-battery action 5 only warns. The release
 * is the one the vehicle reports, which arrives after the connection is up.
 *
 * @license GPL-3.0-only
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../helpers/intl-wrapper";
import { selectTestProtocol, TEST_DRONE_ID } from "../../helpers/selected-drone";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";

const bundle = vi.hoisted(() => ({ map: new Map<string, unknown>() }));
vi.mock("@/lib/protocol/param-metadata", async (original) => ({
  ...(await original<typeof import("@/lib/protocol/param-metadata")>()),
  loadParamMetadata: async () => bundle.map,
}));

import { FieldControl } from "@/components/fc/workbench/FieldRow";
import type { PageModel } from "@/components/fc/workbench/page-model";
import { usePageFields } from "@/components/fc/workbench/use-page-fields";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { offeredOptions } from "@/lib/fc/option-versions";
import { deserializeMetaMap, type SerializedMeta } from "@/lib/protocol/param-metadata/types";
import { createFirmwareHandler } from "@/lib/protocol/firmware/ardupilot";
import { useDroneManager } from "@/stores/drone-manager";

const px4 = JSON.parse(
  gunzipSync(readFileSync(path.join(process.cwd(), "public/param-metadata/px4.json.gz"))).toString("utf8"),
) as { params: SerializedMeta[] };
const PX4_METADATA = deserializeMetaMap(px4.params);

const set = vi.fn();
function LowBatteryAction({ held }: { held: number }) {
  const metadata = useParamMetadataMap();
  const field = usePageFields(metadata)({ param: "COM_LOW_BAT_ACT" }, held);
  const model = {
    values: { get: () => held, has: () => true }, metadata, dirty: new Set(), set, isInteger: () => true,
  } as unknown as PageModel;
  return <FieldControl field={field} model={model} locked={false} />;
}

async function open(versionString: string, held = 0) {
  const handler = createFirmwareHandler(12, 2);
  selectTestProtocol(
    { isConnected: true, getFirmwareHandler: () => handler },
    { vehicleInfo: { firmwareType: "px4", vehicleClass: "copter", firmwareVersionString: versionString } },
  );
  renderWithIntl(<LowBatteryAction held={held} />);
  await act(async () => {});
}
const NEW_OPTION = /^Critical level return/;
function openList(): string[] {
  fireEvent.click(screen.getByRole("combobox"));
  return screen.getAllByRole("option").map((o) => o.textContent ?? "");
}

beforeEach(() => {
  bundle.map = PX4_METADATA;
  set.mockClear();
});
afterEach(() => {
  cleanup();
  selectTestProtocol(null);
});

describe("low-battery action on a PX4 page", () => {
  it.each(["1.18.0", "PX4 v1.18.1", "2.0.0"])("offers the new action to %s", async (version) => {
    await open(version);
    expect(openList().some((o) => NEW_OPTION.test(o))).toBe(true);
  });

  it.each(["1.16.2", "1.17.0", "PX4 v1.15.0", "0.0.0", "PX4", ""])("hides it from %j", async (version) => {
    await open(version);
    const options = openList();
    expect(options).toHaveLength(3);
    expect(options.some((o) => NEW_OPTION.test(o))).toBe(false);
  });

  it("hides it also while only the built-in table is known", async () => {
    bundle.map = new Map();
    await open("1.16.2");
    expect(openList()).toHaveLength(3);
  });

  it("shows a held 5 on 1.16 as not listed, and lets the operator change it", async () => {
    await open("1.16.2", 5);
    expect(screen.getByRole("combobox").textContent).toContain("5 (not listed)");
    openList();
    fireEvent.click(screen.getByRole("option", { name: /Land mode/ }));
    expect(set).toHaveBeenCalledWith("COM_LOW_BAT_ACT", 2);
  });

  it("offers it once the vehicle reports 1.18 after connecting", async () => {
    await open("PX4");
    act(() => useDroneManager.getState().updateVehicleIdentity(TEST_DRONE_ID, { firmwareVersionString: "1.18.0" }));
    await act(async () => {});
    expect(openList().some((o) => NEW_OPTION.test(o))).toBe(true);
  });
});

describe("options per release", () => {
  const codes = (param: string, kind: "values" | "bitmask", versionString: string) => {
    const options = (PX4_METADATA.get(param) as ParamMetadata)[kind]!;
    return [...offeredOptions(param, options, { firmwareType: "px4", versionString }).keys()];
  };

  // The options each release documents for itself.
  it.each([
    ["COM_ARM_ODID", "values", "1.17.0", [0, 1, 2]],
    ["COM_PARACHUTE", "values", "1.17.0", [0, 1]],
    ["NAV_RCL_ACT", "values", "1.17.0", [1, 2, 3, 5, 6]],
    ["RTL_TYPE", "values", "1.17.0", [0, 1, 2, 3, 4]],
    ["COM_RC_IN_MODE", "values", "1.16.2", [0, 1, 2, 3, 4]],
    ["COM_RC_IN_MODE", "values", "1.17.0", [0, 1, 2, 3, 4, 5, 6, 7, 8]],
    ["COM_RCL_EXCEPT", "bitmask", "1.16.2", [0, 1, 2]],
    ["COM_RCL_EXCEPT", "bitmask", "1.17.0", [0, 1, 2, 3, 4]],
    ["COM_DLL_EXCEPT", "bitmask", "1.17.0", [0, 1, 2]],
    ["EKF2_GPS_CHECK", "bitmask", "1.16.2", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]],
    ["EKF2_GPS_CHECK", "bitmask", "1.17.0", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]],
  ] as const)("%s %s on %s", (param, kind, version, expected) => {
    expect(codes(param, kind, version).sort((a, b) => a - b)).toEqual([...expected]);
  });

  it("leaves every option to 1.18 and to other firmware", () => {
    const options = PX4_METADATA.get("COM_PARACHUTE")!.values!;
    expect(offeredOptions("COM_PARACHUTE", options, { firmwareType: "px4", versionString: "1.18.0" }).size).toBe(5);
    expect(offeredOptions("COM_PARACHUTE", options, { firmwareType: "ardupilot-copter", versionString: "4.6.0" })).toBe(options);
  });
});
