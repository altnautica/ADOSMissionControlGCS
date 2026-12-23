/**
 * Betaflight and iNav pages over the real adapter and a board that answers MSP.
 *
 * @license GPL-3.0-only
 */

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { connectBoard, settingInfo, settingReplies, statusEx, u16 } from "../../../../../tests/helpers/fake-msp-board";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { ToastProvider } from "@/components/ui/toast";
import { FcWorkbenchPage } from "@/components/fc/workbench/FcWorkbenchPage";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import type { MSPAdapter } from "@/lib/protocol/msp-adapter";
import { MSP } from "@/lib/protocol/msp/msp-constants";
import { INAV_MSP } from "@/lib/protocol/msp/msp-decoders-inav";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { invalidateParamList } from "@/stores/param-list-cache";
import { bfFailsafePage } from "../bf-failsafe";
import { bfFiltersPage } from "../bf-filters";
import { bfMotorsPage } from "../bf-motors";
import { bfPidPage } from "../bf-pid";
import { inavFailsafePage } from "../inav-failsafe";

let adapter: MSPAdapter | null = null;
beforeEach(() => {
  usePanelCacheStore.getState().clear();
  invalidateParamList();
});
afterEach(() => adapter?.disconnect());

async function open(spec: FcPageSpec, ...board: Parameters<typeof connectBoard>) {
  const link = await connectBoard(...board);
  adapter = link.adapter;
  renderWithIntl(<ToastProvider><FcWorkbenchPage spec={spec} /></ToastProvider>);
  return link.board;
}
const type = (name: string, value: string) => {
  const input = screen.getByRole("spinbutton", { name });
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const saveButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" });

describe("Betaflight failsafe", () => {
  /** Landing procedure, with 60 in the field that times the landing. */
  const config = [15, 60, ...u16(1000), 0, ...u16(100), 0];

  it.each([[46, "6"], [47, "60"]])("on API 1.%i reads the landing time as %s s", async (api, shown) => {
    await open(bfFailsafePage, "BTFL", { api, replies: [[MSP.MSP_FAILSAFE_CONFIG, config]] });
    expect((await screen.findByRole<HTMLInputElement>("spinbutton", { name: "Motors off after" })).value).toBe(shown);
  });
});

describe("Betaflight motors", () => {
  it.each([[46, false], [42, true]])("on API 1.%i offers the gyro divider: %s", async (api, offered) => {
    await open(bfMotorsPage, "BTFL", { api, replies: [[MSP.MSP_ADVANCED_CONFIG, new Array(20).fill(1)]] });
    await screen.findByRole("spinbutton", { name: "PID divider" });
    expect(screen.queryByRole("spinbutton", { name: "Gyro divider" }) !== null).toBe(offered);
  });
});

describe("Betaflight filters", () => {
  it("does not save a dynamic low-pass whose limits are crossed", async () => {
    const filters = new Array(49).fill(0);
    filters.splice(29, 4, ...u16(100), ...u16(200));
    const board = await open(bfFiltersPage, "BTFL", { replies: [[MSP.MSP_FILTER_CONFIG, filters]] });
    // The gyro's and the D term's share the name; the gyro's comes first.
    const [idle] = await screen.findAllByRole("spinbutton", { name: "Cutoff at idle" });
    fireEvent.change(idle, { target: { value: "500" } });
    fireEvent.blur(idle);
    expect((await screen.findAllByText(/These two are crossed/)).length).toBeGreaterThan(1);
    expect(saveButton().disabled).toBe(true);
    expect(board.payloads(MSP.MSP_SET_FILTER_CONFIG)).toEqual([]);
  });
});

describe("a value the board changes when it stores the settings", () => {
  it("is shown as the board has it", async () => {
    // The board corrects its settings on the EEPROM write, after it acknowledged them.
    const failsafe = [15, 60, ...u16(1000), 0, ...u16(100), 0];
    const board = await open(bfFailsafePage, "BTFL", {
      replies: [
        [MSP.MSP_FAILSAFE_CONFIG, () => failsafe],
        [MSP.MSP_SET_FAILSAFE_CONFIG, (p) => { failsafe.splice(0, p.length, ...p); return []; }],
        [MSP.MSP_EEPROM_WRITE, () => { failsafe.splice(2, 2, ...u16(1100)); return []; }],
      ],
    });
    await screen.findByRole("spinbutton", { name: "Landing throttle" });
    type("Landing throttle", "1300");
    fireEvent.click(saveButton());
    expect(await screen.findByText(/The flight controller set this to 1100/)).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("spinbutton", { name: "Landing throttle" }).value).toBe("1100");
    expect(board.payloads(MSP.MSP_EEPROM_WRITE)).toHaveLength(1);
  });
});

describe("a page read under another profile", () => {
  it("is not written on Betaflight", async () => {
    let profile = 0;
    const board = await open(bfPidPage, "BTFL", {
      replies: [[MSP.MSP_PID, new Array(30).fill(40)], [MSP.MSP_SET_PID, []], [MSP.MSP_STATUS_EX, () => statusEx(profile)]],
    });
    await screen.findAllByRole("spinbutton", { name: "P" });
    const input = screen.getAllByRole("spinbutton", { name: "P" })[0];
    fireEvent.change(input, { target: { value: "50" } });
    fireEvent.blur(input);
    profile = 2;
    fireEvent.click(saveButton());
    await screen.findAllByText(/The vehicle is now on profile 3\. Refresh to edit it\./);
    expect(board.payloads(MSP.MSP_SET_PID)).toEqual([]);
  });

  it("is not written on iNav, whose page names the battery profile it edits", async () => {
    let profile = 0;
    const board = await open(inavFailsafePage, "INAV", {
      replies: [
        [INAV_MSP.MSP2_COMMON_SETTING_INFO, settingReplies(() => ({ failsafe_throttle: settingInfo("failsafe_throttle", 100, { profile }) }))],
        [INAV_MSP.MSP2_COMMON_SET_SETTING, []],
        [INAV_MSP.MSP2_INAV_STATUS, () => [...new Array(8).fill(0), profile << 4, ...new Array(16).fill(0)]],
      ],
    });
    expect(await screen.findByRole("combobox", { name: "Battery profile" })).toBeTruthy();
    await screen.findByRole("spinbutton", { name: "Landing throttle" });
    type("Landing throttle", "120");
    profile = 1;
    fireEvent.click(saveButton());
    await screen.findAllByText(/The vehicle is now on profile 2\. Refresh to edit it\./);
    await waitFor(() => expect(board.payloads(INAV_MSP.MSP2_COMMON_SET_SETTING)).toEqual([]));
  });
});
