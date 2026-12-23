/**
 * Betaflight pages over the real adapter and a board that answers MSP.
 *
 * @license GPL-3.0-only
 */

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ascii, connectBoard, statusEx, u16, u32 } from "../../../../../tests/helpers/fake-msp-board";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { ToastProvider } from "@/components/ui/toast";
import { BlackboxStorage } from "@/components/fc/comms/BlackboxStorage";
import { VtxVisual } from "@/components/fc/visuals/VtxVisual";
import type { MSPAdapter } from "@/lib/protocol/msp-adapter";
import { MSP, MSP2 } from "@/lib/protocol/msp/msp-constants";
import { osdWarnings } from "../OsdSwitches";
import { OsdPage } from "../OsdPage";
import { ProfilesPage } from "../ProfilesPage";
import { RateModelDefaults } from "../RateModelDefaults";
import { ReceiverPage } from "../ReceiverPage";
import { VtxTablePage } from "../VtxTablePage";

let adapter: MSPAdapter | null = null;
afterEach(() => adapter?.disconnect());

async function open(page: React.ReactElement, replies: NonNullable<Parameters<typeof connectBoard>[1]>["replies"]) {
  const link = await connectBoard("BTFL", { replies });
  adapter = link.adapter;
  renderWithIntl(<ToastProvider>{page}</ToastProvider>);
  return link.board;
}
const valuesOf = (values: Record<string, number>) => ({ get: (p: string) => values[p], has: (p: string) => p in values });
const NOTHING = new Set<string>();

describe("video channels", () => {
  const RACE = [5658, 5695, 5732, 5769, 5806, 5843, 5880, 5917];
  const band = (n: number, name: string, letter: string, mhz: number[]) => [n, 8, ...ascii(name.padEnd(8, " ")), ...ascii(letter), 1, mhz.length, ...mhz.flatMap(u16)];
  const config = (bands: number) => [3, 1, 1, 0, 0, ...u16(5658), 1, 0, ...u16(0), 1, bands, 8, 0];

  it("are those of the board's own table, whatever its order", async () => {
    await open(<VtxVisual values={valuesOf({ BF_VTX_BAND: 1, BF_VTX_CHANNEL: 1 })} dirty={NOTHING} set={() => undefined} />, [
      [MSP.MSP_VTX_CONFIG, config(2)],
      [MSP.MSP_VTXTABLE_BAND, (p) => (p[0] === 1 ? band(1, "RACEBAND", "R", RACE) : band(2, "BOSCAM_E", "E", [5705, 5685, 5665, 0, 5885, 5905, 0, 0]))],
    ]);
    expect((await screen.findByRole("button", { name: "R1, 5658 MHz" })).getAttribute("aria-pressed")).toBe("true");
    // A channel the table leaves out cannot be picked.
    expect(screen.getAllByRole("button", { name: /^E/ })).toHaveLength(5);
  });
});

describe("log storage", () => {
  const card = (flags: number, state: number, freeKb: number, totalKb: number) => [flags, state, 0, ...u32(freeKb), ...u32(totalKb)];

  it("on an SD card is read from the card, not from the flash chip", async () => {
    const board = await open(<BlackboxStorage device={2} />, [[MSP.MSP_SDCARD_SUMMARY, card(1, 4, 8 * 1024 ** 2, 32 * 1024 ** 2)]]);
    expect(await screen.findByText("Used: 24.0 GB / 32.0 GB")).toBeTruthy();
    expect(board.payloads(MSP.MSP_DATAFLASH_SUMMARY)).toEqual([]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([[card(1, 0, 0, 0), /No SD card in the slot/], [card(1, 1, 0, 0), /cannot be used/], [card(0, 0, 0, 0), /has no SD card slot/]])("says what is wrong with the card (%#)", async (reply, text) => {
    await open(<BlackboxStorage device={2} />, [[MSP.MSP_SDCARD_SUMMARY, reply]]);
    expect(await screen.findByText(text)).toBeTruthy();
  });
});

describe("display canvas", () => {
  /** MSP_OSD_CONFIG with an automatic video system and one element. */
  const config = [1, 0, 0, 20, ...u16(1000), 0, 1, ...u16(100), ...u16(0x0821)];

  it("is the size the board reports", async () => {
    await open(<OsdPage />, [[MSP.MSP_OSD_CONFIG, config], [MSP.MSP_OSD_CANVAS, [60, 22]]]);
    expect(await screen.findByRole("group", { name: "Element layout, 60 columns by 22 rows" })).toBeTruthy();
  });
});

describe("another rate model", () => {
  const set = vi.fn();
  beforeEach(() => set.mockReset());
  const RATES = { BF_RATES_TYPE: 3, BF_RC_RATE: 100, BF_ROLL_RATE: 70, BF_RC_EXPO: 0 };
  const ask = async (dirty: ReadonlySet<string>) => {
    renderWithIntl(<RateModelDefaults values={valuesOf(RATES)} dirty={dirty} set={set} />);
    return within(await screen.findByRole("dialog", { name: "Start from the usual ACTUAL values?" }));
  };

  it("offers its usual values, which are staged and not written", async () => {
    fireEvent.click((await ask(new Set(["BF_RATES_TYPE"]))).getByRole("button", { name: "Use the usual values" }));
    expect(set.mock.calls).toEqual([["BF_RC_RATE", 7], ["BF_ROLL_RATE", 67], ["BF_RC_EXPO", 0]]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("leaves the numbers alone when the operator keeps them", async () => {
    fireEvent.click((await ask(new Set(["BF_RATES_TYPE"]))).getByRole("button", { name: "Keep my numbers" }));
    expect(set).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("is not asked about while the model is the vehicle's own", () => {
    renderWithIntl(<RateModelDefaults values={valuesOf(RATES)} dirty={NOTHING} set={set} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("display warnings", () => {
  const at = (minor: number) => osdWarnings({ mspApiVersion: { major: 1, minor } } as Parameters<typeof osdWarnings>[0]);
  it.each([[44, "Stick smoothing failed", 17], [46, "Stick smoothing failed", 19], [47, "Failsafe", 19], [49, "Failsafe", 20]])(
    "of MSP API 1.%i have %s at bit 8, and %i in all", (api, name, count) => {
      expect(at(api)[8]).toBe(name);
      expect(Object.keys(at(api))).toHaveLength(count);
    },
  );
});

describe("receiver page", () => {
  it("saves a dead band with the receiver's own settings, in one go", async () => {
    let deadband = [0, 0, 0, ...u16(50)];
    const board = await open(<ReceiverPage />, [
      [MSP.MSP_RX_CONFIG, new Array(30).fill(0)], [MSP.MSP_SET_RX_CONFIG, []], [MSP.MSP_RX_MAP, [0, 1, 2, 3, 4, 5, 6, 7]],
      [MSP.MSP_RC_DEADBAND, () => deadband], [MSP.MSP_SET_RC_DEADBAND, (p) => { deadband = [...p]; return []; }],
    ]);
    const field = await screen.findByRole("spinbutton", { name: "Roll and pitch deadband" }, { timeout: 4000 });
    // Not in this release, and no signal strength channel on this board.
    expect(screen.queryByRole("spinbutton", { name: "Position hold" })).toBeNull();
    expect(screen.queryByText("Signal strength")).toBeNull();
    fireEvent.change(field, { target: { value: "5" } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));
    expect(board.payloads(MSP.MSP_SET_RC_DEADBAND)).toEqual([[5, 0, 0, ...u16(50)]]);
    expect(board.payloads(MSP.MSP_SET_RX_CONFIG)).toEqual([]);
  });
});

describe("profiles page", () => {
  const connect = async (names: Record<number, string> | null) => {
    let pid = 1;
    const board = await open(<ProfilesPage />, [
      [MSP.MSP_STATUS_EX, () => statusEx(pid, 2)], [MSP.MSP_COPY_PROFILE, []],
      ...(names ? [
        [MSP2.MSP2_GET_TEXT, (p: Uint8Array) => [p[0], names[p[0]].length, ...ascii(names[p[0]])]] as const,
        [MSP2.MSP2_SET_TEXT, (p: Uint8Array) => { names[p[0]] = new TextDecoder().decode(p.slice(2)); return []; }] as const,
      ] : []),
    ]);
    return { board, switchTo: (n: number) => { pid = n; } };
  };

  it("names the profile in use", async () => {
    const names = { 3: "RACE", 4: "" };
    const { board } = await connect(names);
    fireEvent.change(await screen.findByRole("textbox", { name: "Name of the PID profile" }), { target: { value: "FREE" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));
    expect(names).toEqual({ 3: "FREE", 4: "" });
  });

  it("does not name another profile than the one it read", async () => {
    const names = { 3: "RACE", 4: "" };
    const { board, switchTo } = await connect(names);
    fireEvent.change(await screen.findByRole("textbox", { name: "Name of the PID profile" }), { target: { value: "FREE" } });
    switchTo(0);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findAllByText(/The vehicle is now on profile 1/);
    expect(names[3]).toBe("RACE");
    expect(board.payloads(MSP2.MSP2_SET_TEXT)).toEqual([]);
  });

  it("says which release names profiles on a board that does not", async () => {
    await connect(null);
    expect(await screen.findAllByText("Needs Betaflight 4.4")).toHaveLength(2);
  });

  it("copies after a question, target first, and stores it", async () => {
    const { board } = await connect({ 3: "RACE", 4: "" });
    fireEvent.click(await screen.findByRole("button", { name: "PID profile: copy" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    await waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));
    expect(board.payloads(MSP.MSP_COPY_PROFILE)).toEqual([[0, 2, 1]]);
  });
});

describe("VTX table page", () => {
  const NAME = (name: string) => ascii(name.padEnd(8, " "));
  const connect = () => open(<VtxTablePage />, [
    [MSP.MSP_VTX_CONFIG, [3, 1, 2, 1, 0, ...u16(5705), 1, 0, ...u16(0), 1, 1, 2, 1]],
    [MSP.MSP_VTXTABLE_BAND, [1, 8, ...NAME("BAND"), ...ascii("B"), 0, 2, ...u16(5705), ...u16(5685)]],
    [MSP.MSP_VTXTABLE_POWERLEVEL, [1, ...u16(14), 3, ...ascii("25 ")]],
    [MSP.MSP_SET_VTX_CONFIG, []], [MSP.MSP_SET_VTXTABLE_BAND, []], [MSP.MSP_SET_VTXTABLE_POWERLEVEL, []],
  ]);
  const saved = (board: Awaited<ReturnType<typeof connect>>) => waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));

  it("writes only the band that changed", async () => {
    const board = await connect();
    const field = await screen.findByRole("spinbutton", { name: "Frequency of BAND channel 2" });
    fireEvent.change(field, { target: { value: "5645" } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await saved(board);
    expect(board.payloads(MSP.MSP_SET_VTXTABLE_BAND)).toEqual([[1, 4, ...ascii("BAND"), ...ascii("B"), 0, 2, ...u16(5705), ...u16(5645)]]);
    expect(board.payloads(MSP.MSP_SET_VTX_CONFIG)).toEqual([]);
    expect(board.payloads(MSP.MSP_SET_VTXTABLE_POWERLEVEL)).toEqual([]);
  });

  it("sends the whole table with a new size, which empties the board's", async () => {
    const board = await connect();
    fireEvent.click(await screen.findByRole("button", { name: "Add power step" }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Label 2" }), { target: { value: "200" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await saved(board);
    expect(board.payloads(MSP.MSP_SET_VTX_CONFIG)[0].slice(-4)).toEqual([1, 2, 2, 1]);
    expect(board.payloads(MSP.MSP_SET_VTXTABLE_BAND)).toHaveLength(1);
    expect(board.payloads(MSP.MSP_SET_VTXTABLE_POWERLEVEL)).toEqual([[1, ...u16(14), 2, ...ascii("25")], [2, ...u16(0), 3, ...ascii("200")]]);
  });
});
