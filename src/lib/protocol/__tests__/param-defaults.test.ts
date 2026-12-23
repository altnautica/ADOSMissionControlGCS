/**
 * The defaults read from a vehicle's packed parameter file: a partial or
 * foreign file must read as "unknown", never as a set of defaults.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it, vi } from "vitest";
import type { DroneProtocol } from "@/lib/protocol/types";
import { differsFromDefault, loadParamDefaults, PARAM_PACK_DEFAULTS_PATH, parsePackedParams } from "../param-defaults";

const HEADER = (total: number) => [0x1c, 0x67, total, 0, total, 0];

/** Hand-packed: ACRO_BAL (float 1.5, default 1), ACRO_BALX (int8 2), padding, WP (int16 -5, default 300). */
const FILE = new Uint8Array([
  ...HEADER(3),
  0x14, 0x70, ...ascii("ACRO_BAL"), 0, 0, 0xc0, 0x3f, 0, 0, 0x80, 0x3f,
  0x01, 0x08, ...ascii("X"), 2,
  0, 0, 0,
  0x12, 0x10, ...ascii("WP"), 0xfb, 0xff, 0x2c, 0x01,
]);

function ascii(text: string): number[] {
  return [...text].map((c) => c.charCodeAt(0));
}

const vehicle = (downloadFileViaFtp: (path: string) => Promise<Uint8Array>) =>
  ({ facets: { ftp: { downloadFileViaFtp } } }) as unknown as DroneProtocol;

describe("parsePackedParams", () => {
  it("decodes shared name prefixes, each value type, defaults and padding", () => {
    expect([...parsePackedParams(FILE)!]).toEqual([
      ["ACRO_BAL", { value: 1.5, defaultValue: 1 }],
      ["ACRO_BALX", { value: 2, defaultValue: 2 }],
      ["WP", { value: -5, defaultValue: 300 }],
    ]);
  });

  it("refuses a file that ends early or holds fewer parameters than it announces", () => {
    expect(parsePackedParams(FILE.subarray(0, FILE.length - 2))).toBeNull();
    const short = FILE.slice();
    short[4] = 4;
    expect(parsePackedParams(short)).toBeNull();
  });

  it("refuses a file without defaults", () => {
    const plain = FILE.slice();
    plain[0] = 0x1b;
    expect(parsePackedParams(plain)).toBeNull();
  });
});

describe("loadParamDefaults", () => {
  it("reads an ArduPilot vehicle's own file once per connection", async () => {
    const download = vi.fn(async () => FILE);
    const protocol = vehicle(download);
    const defaults = await loadParamDefaults(protocol, "ardupilot-copter", new Map());
    expect(defaults?.get("WP")).toBe(300);
    await loadParamDefaults(protocol, "ardupilot-copter", new Map());
    expect(download.mock.calls).toEqual([[PARAM_PACK_DEFAULTS_PATH]]);
  });

  it("is unknown when the vehicle has no such file", async () => {
    const download = vi.fn(async () => { throw new Error("FTP NAK"); });
    const protocol = vehicle(download);
    // Every info tip asks; the vehicle is asked once.
    const all = await Promise.all(Array.from({ length: 5 }, () => loadParamDefaults(protocol, "ardupilot-copter", new Map())));
    expect(all).toEqual([null, null, null, null, null]);
    await loadParamDefaults(protocol, "ardupilot-copter", new Map());
    expect(download).toHaveBeenCalledTimes(1);
  });
});

describe("differsFromDefault", () => {
  it("compares as the 32-bit float the vehicle stores", () => {
    expect(differsFromDefault(Math.fround(0.135), 0.135)).toBe(false);
    expect(differsFromDefault(0.136, 0.135)).toBe(true);
  });
});
