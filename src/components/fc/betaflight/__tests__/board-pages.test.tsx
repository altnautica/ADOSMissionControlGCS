/**
 * Betaflight pages over the real adapter and a board that answers MSP.
 *
 * @license GPL-3.0-only
 */

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ascii, connectBoard, u16, u32 } from "../../../../../tests/helpers/fake-msp-board";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { ToastProvider } from "@/components/ui/toast";
import { BlackboxStorage } from "@/components/fc/comms/BlackboxStorage";
import { VtxVisual } from "@/components/fc/visuals/VtxVisual";
import type { MSPAdapter } from "@/lib/protocol/msp-adapter";
import { MSP } from "@/lib/protocol/msp/msp-constants";
import { OsdPage } from "../OsdPage";
import { RateModelDefaults } from "../RateModelDefaults";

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
