/**
 * iNav pages over the real adapter and a board that answers MSP.
 *
 * @license GPL-3.0-only
 */

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ascii, connectBoard, settingInfo, settingReplies, u16, u32 } from "../../../../../tests/helpers/fake-msp-board";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { TEST_DRONE_ID, selectTestProtocol } from "../../../../../tests/helpers/selected-drone";

const scripts = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/inav/script-store", () => ({
  loadScript: async (id: string) => scripts.get(id) ?? null,
  saveScript: async (id: string, script: unknown) => { scripts.set(id, script); },
}));

import { ToastProvider } from "@/components/ui/toast";
import { useFcNavStore } from "@/components/fc/workbench/nav-store";
import type { MSPAdapter } from "@/lib/protocol/msp-adapter";
import { MSP } from "@/lib/protocol/msp/msp-constants";
import { INAV_MSP } from "@/lib/protocol/msp/msp-decoders-inav";
import { INavMockProtocol } from "@/mock/inav-mock-protocol";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { FeaturesPage } from "../FeaturesPage";
import { GeozonePage } from "../GeozonePage";
import { MixerPage } from "../MixerPage";
import { OsdLayouts } from "../OsdLayouts";
import { SafehomePage } from "../SafehomePage";
import { TempSensorsPage } from "../TempSensorsPage";
import { ScriptPage } from "../programming/ScriptPage";

let adapter: MSPAdapter | null = null;
beforeEach(() => scripts.clear());
afterEach(() => adapter?.disconnect());

async function open(page: React.ReactElement, options: Parameters<typeof connectBoard>[1]) {
  const link = await connectBoard("INAV", options);
  adapter = link.adapter;
  const view = renderWithIntl(<ToastProvider>{page}</ToastProvider>);
  return { ...link, view };
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("features page", () => {
  /** What an iNav 9.1 board answers: bits 1, 2, 11, 22 and 29. */
  const MASK = 0x20400806;

  it("switches one bit, keeps the others and asks for a restart", async () => {
    let mask = MASK;
    const { board } = await open(<FeaturesPage />, {
      replies: [[MSP.MSP_FEATURE_CONFIG, () => u32(mask)], [MSP.MSP_SET_FEATURE_CONFIG, (p) => { mask = new DataView(p.buffer).getUint32(0, true); return []; }]],
    });
    const geozones = await screen.findByRole("switch", { name: "Geozones" });
    expect(geozones.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(geozones);
    press("Save");
    await waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));
    expect(mask).toBe(MASK | (1 << 4));
    expect(useParamSafetyStore.getState().records.get(TEST_DRONE_ID)?.rebootRequired).toEqual(new Set(["Features"]));
  });

  it("does not call the bit geozones before iNav 8", async () => {
    await open(<FeaturesPage />, { version: [7, 1, 2], replies: [[MSP.MSP_FEATURE_CONFIG, u32(MASK)]] });
    await screen.findByRole("switch", { name: "GPS" });
    expect(screen.queryByRole("switch", { name: "Geozones" })).toBeNull();
  });
});

describe("names", () => {
  it("are shown and stored as text", async () => {
    const protocol = new INavMockProtocol({ vehicleClass: "copter" });
    const vehicleInfo = await protocol.connect(null as never);
    selectTestProtocol(protocol, { vehicleInfo });
    renderWithIntl(<ToastProvider><FeaturesPage /></ToastProvider>);
    const craft = await screen.findByRole<HTMLInputElement>("textbox", { name: "Craft" });
    expect(craft.value).toBe("QUAD 1");
    fireEvent.change(craft, { target: { value: "QUAD 2" } });
    press("Save");
    await waitFor(async () => expect(await protocol.settings.getSetting("name")).toMatchObject({ value: "QUAD 2" }));
  });
});

describe("settings beside a table", () => {
  const HOMES = 0x2038, SET_HOME = 0x2039;
  const connect = (settings: Record<string, number[]>) => open(<SafehomePage />, {
    replies: [
      [HOMES, (p) => [p[0], 0, ...u32(0), ...u32(0)]], [SET_HOME, []],
      [INAV_MSP.MSP2_COMMON_SETTING_INFO, settingReplies(() => settings)], [INAV_MSP.MSP2_COMMON_SET_SETTING, []],
    ],
  });

  it("are saved with it, and the untouched table is not sent", async () => {
    const { board } = await connect({
      safehome_usage_mode: settingInfo("safehome_usage_mode", 1, { labels: ["OFF", "RTH", "RTH_FS"] }),
      safehome_max_distance: settingInfo("safehome_max_distance", 100),
    });
    const within = await screen.findByRole("spinbutton", { name: "Within" }, { timeout: 4000 });
    fireEvent.change(within, { target: { value: "2" } });
    fireEvent.blur(within);
    press("Save");
    await waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));
    expect(board.payloads(INAV_MSP.MSP2_COMMON_SET_SETTING)).toEqual([[...ascii("safehome_max_distance"), 0, 200]]);
    expect(board.payloads(SET_HOME)).toEqual([]);
  });

  it("leave the table usable on a release without them", async () => {
    await connect({});
    expect(await screen.findByRole("switch", { name: /safehome 1/i }, { timeout: 4000 })).toBeTruthy();
    expect(screen.queryByRole("spinbutton", { name: "Within" })).toBeNull();
  });
});

describe("mixer page", () => {
  it("asks before the vehicle becomes another type", async () => {
    const protocol = new INavMockProtocol({ vehicleClass: "copter" });
    const vehicleInfo = await protocol.connect(null as never);
    selectTestProtocol(protocol, { vehicleInfo });
    renderWithIntl(<ToastProvider><MixerPage /></ToastProvider>);
    const type = await screen.findByRole("spinbutton", { name: "Type" });
    fireEvent.change(type, { target: { value: "1" } });
    fireEvent.blur(type);
    press("Save");
    expect(await screen.findByText(/Another type of vehicle changes how every output/)).toBeTruthy();
    expect(await protocol.settings.getSetting("platform_type")).toMatchObject({ value: 0 });
  });
});

describe("geozones page", () => {
  it("says that geozones are off, with the way to the switch", async () => {
    await open(<GeozonePage />, { replies: [[MSP.MSP_FEATURE_CONFIG, u32(0)], [INAV_MSP.MSP2_INAV_GEOZONE, (p) => [p[0], ...new Array(13).fill(0)]]] });
    await screen.findByText("Geozones: turned off in Features.");
    press("Open Features");
    expect(useFcNavStore.getState().pendingPage).toBe("inav-config");
  });

  it("names the release it needs on a board without them", async () => {
    await open(<GeozonePage />, { version: [7, 1, 2] });
    expect(await screen.findByText(/They need iNav 8 or newer/, undefined, { timeout: 4000 })).toBeTruthy();
  });
});

describe("display layouts", () => {
  const SHOWN = 0x2000;
  /** Two layouts of three elements: signal strength at 1,1 and two hidden. */
  const connect = () => {
    const layouts = [[SHOWN | 1 | (1 << 6), 0, 0], [0, 0, 0]];
    return open(<OsdLayouts values={{ get: () => undefined, has: () => false }} dirty={new Set()} set={() => undefined} />, {
      replies: [
        [MSP.MSP_FEATURE_CONFIG, u32(1 << 29)],
        [INAV_MSP.MSP2_INAV_OSD_LAYOUTS, (p) => (p.length === 0 ? [2, 3] : layouts[p[0]].flatMap(u16))],
        [INAV_MSP.MSP2_INAV_OSD_SET_LAYOUT_ITEM, (p) => { layouts[p[0]][p[1]] = p[2] | (p[3] << 8); return []; }],
      ],
    });
  };

  it("writes the elements that changed, to the layout they were changed in", async () => {
    const { board } = await connect();
    fireEvent.keyDown(await screen.findByRole("button", { name: "Signal strength, column 1, row 1" }), { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("radio", { name: "Alternative 1" }));
    fireEvent.click(screen.getByRole("switch", { name: "Battery voltage" }));
    press("Save 2 elements");
    await waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));
    expect(board.payloads(INAV_MSP.MSP2_INAV_OSD_SET_LAYOUT_ITEM)).toEqual([[0, 0, ...u16(SHOWN | 2 | (1 << 6))], [1, 1, ...u16(SHOWN)]]);
  });

  it("adds no row above a switch as it takes the focus, which would move it from under the press", async () => {
    await connect();
    const battery = await screen.findByRole("switch", { name: "Battery voltage" });
    const column = battery.closest(".grid")!.parentElement!;
    const rows = column.children.length;
    fireEvent.focus(battery);
    expect(screen.getAllByRole("spinbutton", { name: /Battery voltage/ })).toHaveLength(2);
    expect(column.children).toHaveLength(rows);
  });

  it.each([[2, 0], [0, 3], [-1, 0]])("sends nothing when layout %i or element %i is outside the board's table", async (layout, item) => {
    const { adapter: link, board } = await connect();
    await screen.findByRole("switch", { name: "Battery voltage" });
    const result = await link.setOsdLayoutItems([{ layout: 0, item: 1, position: SHOWN }, { layout, item, position: SHOWN }]);
    expect(result).toMatchObject({ success: false });
    expect(board.payloads(INAV_MSP.MSP2_INAV_OSD_SET_LAYOUT_ITEM)).toEqual([]);
  });
});

describe("temperature sensors", () => {
  it("writes the whole table with the change in its place", async () => {
    const slot = (type: number, label: string) => [type, 0x28, 0, 0, 0, 0, 0, 0, 9, ...u16(-100 & 0xffff), ...u16(900), 3, ...ascii(label.padEnd(4, "\0"))];
    const table = [...slot(0, ""), ...slot(2, "ESC"), ...new Array(6 * 18).fill(0)];
    const { board } = await open(<TempSensorsPage />, { replies: [[INAV_MSP.MSP2_INAV_TEMP_SENSOR_CONFIG, table], [INAV_MSP.MSP2_INAV_SET_TEMP_SENSOR_CONFIG, []]] });
    const above = await screen.findByRole("spinbutton", { name: "Alarm above 2" });
    fireEvent.change(above, { target: { value: "70" } });
    fireEvent.blur(above);
    fireEvent.change(screen.getByRole("textbox", { name: "Name of sensor 2" }), { target: { value: "vtx" } });
    press("Save");
    await waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));
    const expected = [...table];
    expected.splice(18 + 11, 2, ...u16(700));
    expected.splice(18 + 14, 4, ...ascii("VTX"), 0);
    expect(board.payloads(INAV_MSP.MSP2_INAV_SET_TEMP_SENSOR_CONFIG)).toEqual([expected]);
  });
});

describe("script page", () => {
  /** A board that keeps its 64 logic conditions of 14 bytes. */
  const connect = () => {
    const slots = Array.from({ length: 64 }, () => [0, 0xff, ...new Array(12).fill(0)]);
    return open(<ScriptPage />, {
      replies: [
        [INAV_MSP.MSP2_INAV_LOGIC_CONDITIONS_SINGLE, (p) => slots[p[0]] ?? null],
        [INAV_MSP.MSP2_INAV_SET_LOGIC_CONDITIONS, (p) => { slots[p[0]] = [...p.slice(1)]; return []; }],
      ],
    }).then((link) => ({ ...link, used: () => slots.filter((s) => s[0] === 1).length }));
  };
  const program = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Program" });
  const place = async (board: { payloads: (c: number) => number[][] }, source: string, saves: number) => {
    fireEvent.change(program(), { target: { value: source } });
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Place in free slots" }).disabled).toBe(false));
    press("Place in free slots");
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    await waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(saves));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  };

  it("puts an edited program where the old one was, also after leaving the page", async () => {
    const { board, used, view } = await connect();
    await place(board, "gvar[0] = rc[6] > 1600", 1);
    expect(used()).toBe(2);
    view.unmount();
    renderWithIntl(<ToastProvider><ScriptPage /></ToastProvider>);
    await waitFor(() => expect(program().value).toBe("gvar[0] = rc[6] > 1600"));
    await place(board, "gvar[0] = rc[6] > 1700", 2);
    expect(used()).toBe(2);
  });
});

describe("RC override", () => {
  const receiver = (value: number) => settingInfo("receiver_type", value, { labels: ["NONE", "SERIAL", "MSP", "SIM (SITL)"] });
  it.each([[2, null], [1, "string"]])("with receiver type %i is blocked: %s", async (value, blocked) => {
    const link = await connectBoard("INAV", { replies: [[INAV_MSP.MSP2_COMMON_SETTING_INFO, receiver(value)], [MSP.MSP_MODE_RANGES, [0, 0, 32, 48]]] });
    adapter = link.adapter;
    const reason = adapter.getManualControlBlockedReason();
    expect(reason === null ? null : typeof reason).toBe(blocked);
  });
});

describe("a geozone corner whose answer was lost", () => {
  it.each([["stored", 1], ["not stored", 2]])("and was %s is sent %i time(s)", async (state, times) => {
    const held = new Set<number>();
    let lost = true;
    const { adapter: link, board } = await connectBoard("INAV", {
      replies: [
        [INAV_MSP.MSP2_INAV_GEOZONE, (p) => [p[0], ...new Array(13).fill(0)]],
        [INAV_MSP.MSP2_INAV_SET_GEOZONE, []],
        [INAV_MSP.MSP2_INAV_GEOZONE_VERTEX, (p) => (held.has(p[1]) ? [p[0], p[1], ...u32(0), ...u32(0)] : null)],
        [INAV_MSP.MSP2_INAV_SET_GEOZONE_VERTEX, (p) => {
          const silent = lost && p[1] === 1;
          if (!silent || state === "stored") held.add(p[1]);
          if (!silent) return [];
          lost = false;
          return undefined;
        }],
      ],
    });
    adapter = link;
    const corners = [0, 1, 2].map((vertexIdx) => ({ geozoneId: 0, vertexIdx, lat: vertexIdx, lon: 0 }));
    const zone = { number: 0, type: 0, shape: 1, minAlt: 0, maxAlt: 0, isSeaLevelRef: false, fenceAction: 0, vertexCount: 3 };
    expect((await link.uploadGeozones([zone], corners)).success).toBe(true);
    expect(board.payloads(INAV_MSP.MSP2_INAV_SET_GEOZONE_VERTEX).filter((p) => p[1] === 1)).toHaveLength(times);
  });
});
