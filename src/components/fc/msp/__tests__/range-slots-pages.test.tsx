/**
 * A row of the mode and adjustment tables stays in its own slot. A board names
 * a range whose mode it does not offer as mode 0, which is ARM: written into
 * another slot, it would arm the aircraft from that switch.
 *
 * @license GPL-3.0-only
 */

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { connectBoard, settingInfo } from "../../../../../tests/helpers/fake-msp-board";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { ToastProvider } from "@/components/ui/toast";
import type { MSPAdapter } from "@/lib/protocol/msp-adapter";
import { MSP } from "@/lib/protocol/msp/msp-constants";
import { INAV_MSP } from "@/lib/protocol/msp/msp-decoders-inav";
import { AdjustmentsPage } from "../AdjustmentsPage";
import { AuxModesPage } from "../AuxModesPage";

let adapter: MSPAdapter | null = null;
afterEach(() => adapter?.disconnect());

/** `slots` empty ones after the given rows. */
const table = (rows: number[][], slots: number, bytes: number) => [...rows.flat(), ...new Array((slots - rows.length) * bytes).fill(0)];
const show = (page: React.ReactElement) => renderWithIntl(<ToastProvider>{page}</ToastProvider>);
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

/** A beeper switch in slot 0, a range of a mode this build lacks in slot 1, and ANGLE in slot 2. */
const MODES = [[13, 2, 32, 48], [0, 7, 32, 48], [1, 1, 0, 16]];

describe("modes page", () => {
  const connect = async () => {
    const extra = [20, ...table(MODES.map(([id]) => [id, 0, 0]), 20, 3)];
    const link = await connectBoard("BTFL", {
      replies: [[MSP.MSP_MODE_RANGES, table(MODES, 20, 4)], [MSP.MSP_MODE_RANGES_EXTRA, extra], [MSP.MSP_SET_MODE_RANGE, []]],
    });
    adapter = link.adapter;
    show(<AuxModesPage />);
    return link.board;
  };

  it("clears the slot of a removed row and writes no other", async () => {
    const board = await connect();
    fireEvent.click(await screen.findByRole("button", { name: "Remove a range of BEEPER" }));
    save();
    await waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));
    expect(board.payloads(MSP.MSP_SET_MODE_RANGE)).toEqual([[0, 0, 0, 0, 0, 0, 0]]);
  });

  it("puts a new range in the first empty slot and can make it follow and combine", async () => {
    const board = await connect();
    fireEvent.click(await screen.findByRole("button", { name: "Let ANGLE follow another mode" }));
    fireEvent.click(await screen.findAllByRole("combobox", { name: "How a range of ANGLE counts" }).then((all) => all[1]));
    fireEvent.click(await screen.findByRole("option", { name: "and" }));
    save();
    await waitFor(() => expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));
    expect(board.payloads(MSP.MSP_SET_MODE_RANGE)).toEqual([[3, 1, 0, 0, 0, 1, 13]]);
  });
});

describe("adjustments page", () => {
  it("keeps rows in their slots and gives a new iNav one a number of its own", async () => {
    const rows = [[0, 1, 4, 20, 5, 1], [1, 2, 4, 20, 6, 2]];
    /** The limit of `rssi_channel` is the number of channels. */
    const info = settingInfo("rssi_channel", 0, { max: 34 });
    const link = await connectBoard("INAV", {
      replies: [[MSP.MSP_ADJUSTMENT_RANGES, table(rows, 20, 6)], [MSP.MSP_SET_ADJUSTMENT_RANGE, []], [INAV_MSP.MSP2_COMMON_SETTING_INFO, info]],
    });
    adapter = link.adapter;
    show(<AdjustmentsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Add adjustment" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove adjustment 1" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Channel that turns adjustment 1 on" }));
    expect(screen.getByRole("option", { name: "AUX 30" })).toBeTruthy();
    fireEvent.click(screen.getByRole("option", { name: "AUX 3" }));
    save();
    await waitFor(() => expect(link.board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1));
    expect(link.board.payloads(MSP.MSP_SET_ADJUSTMENT_RANGE)).toEqual([[0, 0, 0, 0, 0, 0, 0], [2, 2, 0, 16, 32, 0, 0]]);
  });
});
