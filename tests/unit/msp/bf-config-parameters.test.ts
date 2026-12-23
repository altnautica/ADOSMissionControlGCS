/**
 * Betaflight settings whose message is a list, or changes meaning between
 * releases, over the real adapter and a board that answers MSP.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it } from "vitest";
import { connectBoard, u16, u32 } from "../../helpers/fake-msp-board";
import type { MSPAdapter } from "@/lib/protocol/msp-adapter";
import { MSP } from "@/lib/protocol/msp/msp-constants";

type Reply = NonNullable<NonNullable<Parameters<typeof connectBoard>[1]>["replies"]> extends Iterable<readonly [number, infer R]> ? R : never;

let adapter: MSPAdapter | null = null;
afterEach(() => adapter?.disconnect());
async function board(replies: [number, Reply][], api = 46) {
  const link = await connectBoard("BTFL", { api, replies });
  adapter = link.adapter;
  return link;
}
const write = async (link: Awaited<ReturnType<typeof board>>, values: Record<string, number>) => {
  const results = await link.adapter.setParameters(new Map(Object.entries(values)));
  expect([...results.values()].filter((r) => !r.success)).toEqual([]);
};

describe("a channel without a signal", () => {
  it("is written alone, by its number", async () => {
    const table = [0, 1, 2, 3, 4, 5].flatMap(() => [1, ...u16(1500)]);
    const link = await board([
      [MSP.MSP_RXFAIL_CONFIG, () => table],
      [MSP.MSP_SET_RXFAIL_CONFIG, (p) => { table.splice(3 * p[0], 3, ...p.slice(1)); return []; }],
    ]);
    await write(link, { BF_RXFAIL6_MODE: 2, BF_RXFAIL6_PULSE: 1800 });
    expect(link.board.payloads(MSP.MSP_SET_RXFAIL_CONFIG)).toEqual([[5, 2, ...u16(1800)]]);
    // Beyond the channels the receiver has.
    await expect(link.adapter.getParameter("BF_RXFAIL7_MODE")).rejects.toMatchObject({ code: "param_absent" });
  });
});

describe("battery sensors", () => {
  it("are written by the sensor's id, the unchanged one not at all", async () => {
    const meters = [2, 6, 10, 1, ...u16(400), ...u16(0), 6, 80, 0, ...u16(0), ...u16(0)];
    const link = await board([
      [MSP.MSP_CURRENT_METER_CONFIG, () => meters],
      [MSP.MSP_SET_CURRENT_METER_CONFIG, (p) => { meters.splice(p[0] === 10 ? 4 : 11, 4, ...p.slice(1)); return []; }],
    ]);
    await write(link, { BF_CURRENT_SCALE: -250, BF_CURRENT_OFFSET: 30 });
    expect(link.board.payloads(MSP.MSP_SET_CURRENT_METER_CONFIG)).toEqual([[10, ...u16(-250 & 0xffff), ...u16(30)]]);
    expect((await link.adapter.getParameter("BF_CURRENT_SCALE")).value).toBe(-250);
  });
});

describe("compass orientation", () => {
  it("goes back without the byte that lists the gyros", async () => {
    let sent: number[] = [];
    const link = await board([
      [MSP.MSP_SENSOR_ALIGNMENT, () => [1, 1, sent[2] ?? 0, 3, 1, ...(sent.length ? sent.slice(4) : [...u16(0), ...u16(0), ...u16(0)])]],
      [MSP.MSP_SET_SENSOR_ALIGNMENT, (p) => { sent = [...p]; return []; }],
    ], 47);
    await write(link, { BF_ALIGN_MAG: 9, BF_ALIGN_MAG_YAW: -900 });
    expect(sent).toEqual([1, 1, 9, 1, ...u16(0), ...u16(0), ...u16(-900 & 0xffff)]);
  });
});

/** MSP_OSD_CONFIG with two elements, three statistics and two timers. */
const osd = () => [
  0x11, 1, 1, 20, ...u16(2200), 0, 2, ...u16(100), ...u16(0x0821), ...u16(0x0842),
  3, 1, 0, 1, 2, ...u16(0x0a00), ...u16(0x0a01), ...u16(0xffff), 20, ...u32(0x0001ffff), 3, 1, 2, 24, 11, ...u16(80), ...u16(-60 & 0xffff),
];

describe("display options", () => {
  const connect = async () => {
    const link = await board([[MSP.MSP_OSD_CONFIG, osd()], [MSP.MSP_SET_OSD_CONFIG, []]], 47);
    return { ...link, sent: () => link.board.payloads(MSP.MSP_SET_OSD_CONFIG) };
  };

  it("are found behind lists of any length", async () => {
    const { adapter: link } = await connect();
    const read = async (name: string) => (await link.getParameter(name)).value;
    expect(await read("BF_OSD_STATS")).toBe(0b101);
    expect(await read("BF_OSD_TIMER2_ALARM")).toBe(10);
    expect(await read("BF_OSD_TIMER2_SOURCE")).toBe(1);
    expect(await read("BF_OSD_WARNINGS")).toBe(0x1ffff);
    expect(await read("BF_OSD_LINK_QUALITY_ALARM")).toBe(80);
    expect(await read("BF_OSD_RSSI_DBM_ALARM")).toBe(-60);
  });

  it("send the general settings whole, with everything unchanged as it was", async () => {
    const { adapter: link, sent } = await connect();
    await link.setParameter("BF_OSD_CAPACITY_ALARM", 1500);
    expect(sent()).toEqual([[
      0xff, 1, 1, 20, ...u16(1500), 0, 0, ...u16(100), ...u16(0xffff), ...u32(0x0001ffff), 1, 2, 24, 11, ...u16(80), ...u16(-60 & 0xffff),
    ]]);
  });

  it("send one timer or one statistic by its number", async () => {
    const { adapter: link, sent } = await connect();
    await link.setParameters(new Map([["BF_OSD_TIMER2_PRECISION", 2], ["BF_OSD_STATS", 0b111]]));
    expect(sent()).toEqual([[0xfe, 1, 0x21, 0x0a], [1, 1, 0, 0]]);
  });

  it("are absent on a board without a display", async () => {
    const { adapter: link } = await board([[MSP.MSP_OSD_CONFIG, [0, 0]]]);
    await expect(link.getParameter("BF_OSD_UNITS")).rejects.toMatchObject({ code: "param_absent" });
    await expect(link.getParameter("BF_OSD_STATS")).rejects.toMatchObject({ code: "param_absent" });
  });
});

describe("self-levelling gains", () => {
  it("are the fourth of the five sets the board sends", async () => {
    const { adapter: link } = await board([[MSP.MSP_PID, Array.from({ length: 15 }, (_, i) => i)]]);
    const values = await Promise.all(["P", "I", "D"].map(async (term) => (await link.getParameter(`BF_PID_LEVEL_${term}`)).value));
    expect(values).toEqual([9, 10, 11]);
  });
});

describe("throttle attenuation", () => {
  const rates = new Array(23).fill(0).map((_, i) => (i === 5 ? 65 : 0));
  const advanced = new Array(61).fill(0).map((_, i) => (i === 58 ? 70 : 0));
  const connect = (api: number) => board([[MSP.MSP_RC_TUNING, rates], [MSP.MSP_PID_ADVANCED, advanced]], api);

  it.each([[44, "BF_RATES_TPA_RATE", 65, "BF_TPA_RATE"], [45, "BF_TPA_RATE", 70, "BF_RATES_TPA_RATE"]])(
    "with MSP API 1.%i is %s", async (api, name, value, other) => {
      const { adapter: link } = await connect(api);
      expect((await link.getParameter(name)).value).toBe(value);
      await expect(link.getParameter(other)).rejects.toMatchObject({ code: "param_absent" });
    },
  );
});

describe("tuning sliders", () => {
  it("are sent before a gain typed in the same save, which they would replace", async () => {
    const pid = new Array(15).fill(40);
    const sliders = new Array(53).fill(100);
    const { adapter: link, board: fc } = await board([
      [MSP.MSP_PID, () => pid], [MSP.MSP_SET_PID, (p) => { pid.splice(0, 15, ...p); return []; }],
      [MSP.MSP_SIMPLIFIED_TUNING, () => sliders],
      // The board works the gains out as the sliders arrive.
      [MSP.MSP_SET_SIMPLIFIED_TUNING, (p) => { sliders.splice(0, 53, ...p); pid.fill(48); return []; }],
    ]);
    const results = await link.setParameters(new Map([["BF_PID_ROLL_P", 71], ["BF_SIMPLIFIED_MASTER", 120]]));
    expect([...results.values()].every((r) => r.success)).toBe(true);
    expect(pid.slice(0, 2)).toEqual([71, 48]);
    expect(fc.sent.map((s) => s.command).filter((c) => c === MSP.MSP_SET_PID || c === MSP.MSP_SET_SIMPLIFIED_TUNING)).toEqual([MSP.MSP_SET_SIMPLIFIED_TUNING, MSP.MSP_SET_PID]);
  });
});
