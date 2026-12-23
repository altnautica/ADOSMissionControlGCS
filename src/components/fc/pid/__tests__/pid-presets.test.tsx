/**
 * @license GPL-3.0-only
 *
 * The ready-made gains are a multicopter's: every value is one the vehicle's
 * documentation allows, and a helicopter, which runs the same firmware with far
 * smaller gains, is not offered them.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import type { ParamSnapshot } from "@/lib/protocol/param-metadata";
import { deserializeMetaMap } from "@/lib/protocol/param-metadata/types";
import type { MockFirmware } from "@/mock/mock-firmware";
import { MockProtocol } from "@/mock/mock-protocol";

vi.mock("../PidAnalysisSection", () => ({ PidAnalysisSection: () => null }));

import { COPTER_PRESETS } from "../pid-presets";
import { PidTools } from "../PidTools";

const snapshot = JSON.parse(
  gunzipSync(readFileSync(path.join(process.cwd(), "public/param-metadata/ardupilot-copter.json.gz"))).toString("utf8"),
) as ParamSnapshot;
const METADATA = deserializeMetaMap(snapshot.params);

describe("preset values", () => {
  it.each(COPTER_PRESETS)("$id stays inside every documented range", ({ values }) => {
    const outside = Object.entries(values).filter(([name, value]) => {
      const range = METADATA.get(name)?.range;
      return !range || value < range.min || value > range.max;
    });
    expect(outside).toEqual([]);
  });
});

describe("presets on the PID page", () => {
  afterEach(() => {
    cleanup();
    selectTestProtocol(null);
  });
  const offered = async (firmware: MockFirmware, vehicleType?: number) => {
    const protocol = new MockProtocol(firmware);
    const info = protocol.getVehicleInfo();
    selectTestProtocol(protocol, { vehicleInfo: { ...info, vehicleType: vehicleType ?? info.vehicleType } });
    renderWithIntl(<PidTools values={new Map()} dirty={new Set()} set={() => {}} />);
    await act(async () => {});
    return screen.queryAllByRole("button", { name: /^use/i }).length;
  };

  it("are offered on a multicopter", async () => {
    expect(await offered("ardupilot-copter")).toBe(COPTER_PRESETS.length);
  });

  it("are not offered on a helicopter, by its type or by its frame alone", async () => {
    expect(await offered("ardupilot-heli")).toBe(0);
    cleanup();
    expect(await offered("ardupilot-heli", 2)).toBe(0);
  });
});
