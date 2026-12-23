/**
 * PX4 settings that are not plain numbers: circuit breakers that act only at
 * a number of their own, reversed outputs as bits, a channel direction of two
 * values, and the agent's address packed into one signed number.
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import messages from "../../../../../locales/en.json";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { DdsAgentAddress, packAddress, unpackAddress } from "@/components/fc/px4/DdsAgentAddress";
import { resolveParamBitmask, resolveParamEnum } from "@/components/fc/shared/param-enum-fallbacks";
import { visiblePages } from "../index";
import { px4SafetyPage } from "../px4-safety";
import { receiverPage } from "../receiver";
import { offeredOptions } from "@/lib/fc/option-versions";
import type { VehicleClass } from "@/lib/protocol/types";

afterEach(cleanup);

describe("circuit breakers", () => {
  const breakers = px4SafetyPage.groups.find((g) => g.id === "breakers")!.fields!;
  const ask = (values: Record<string, number>, ...changed: string[]) => px4SafetyPage.confirm!(new Map(Object.entries(values)), new Set(changed), null);

  it("each write their own number", () => {
    expect(Object.fromEntries(breakers.map((f) => [f.param, f.onValue]))).toEqual({
      CBRK_FLIGHTTERM: 121212, CBRK_SUPPLY_CHK: 894281, CBRK_USB_CHK: 197848, CBRK_IO_SAFETY: 22027,
      CBRK_UAVCAN_FW: 5318008, CBRK_VTOLARMING: 159753, CBRK_BUZZER: 782097,
    });
    expect(breakers.every((f) => f.kind === "toggle")).toBe(true);
  });

  it("ask before a check is turned off, naming it, and not when it is turned on again", () => {
    expect(ask({ CBRK_USB_CHK: 197848, CBRK_BUZZER: 0 }, "CBRK_USB_CHK")).toMatchObject({ key: "breakerConfirm", values: { CBRK_USB_CHK: "off", CBRK_BUZZER: "on" } });
    expect(ask({ CBRK_USB_CHK: 0 }, "CBRK_USB_CHK")).toBeNull();
    // Off since before this edit: nothing new to ask.
    expect(ask({ CBRK_USB_CHK: 197848, RTL_TYPE: 1 }, "RTL_TYPE")).toBeNull();
    for (const { param } of breakers) expect(messages.fcPages.breakerConfirm).toContain(param);
  });
});

describe("board parameters", () => {
  it("name the outputs to reverse and what the CAN bus carries", () => {
    for (const param of ["PWM_MAIN_REV", "PWM_AUX_REV", "UAVCAN_EC_REV"]) {
      expect(resolveParamBitmask(param, new Map(), "px4").get(0), param).toBe("Output 1");
    }
    expect([...resolveParamEnum("UAVCAN_ENABLE", new Map(), "px4").keys()]).toEqual([0, 1, 2, 3]);
  });

  it("offer DShot that reads the motor speed only to the release that has it", () => {
    const offered = (versionString: string) => [
      ...offeredOptions("PWM_AUX_TIM0", resolveParamEnum("PWM_AUX_TIM0", new Map(), "px4"), { firmwareType: "px4", versionString }).keys(),
    ];
    expect(offered("1.16.2").filter((v) => v < -5)).toEqual([]);
    expect(offered("1.18.0").filter((v) => v < -5)).toEqual([-8, -7, -6]);
  });
});

it("offers a channel's direction as two choices", () => {
  const direction = receiverPage.groups.flatMap((g) => g.fields ?? []).find((f) => f.param === "RC5_REV")!;
  expect(Object.keys(direction.valueLabels!).map(Number).sort()).toEqual([-1, 1]);
});

it("gives each PX4 vehicle the pages it can use", () => {
  const ids = (vehicleClass: VehicleClass) => visiblePages({
    supports: () => true, hasFacet: () => false, firmwareType: "px4", vehicleClass, vehicleType: 0,
  }).map((p) => p.id);
  const sub = ids("sub");
  expect(sub).toContain("px4-uuv");
  expect(sub).not.toContain("pid");
  expect(sub).not.toContain("rate-profiles");
  expect(ids("copter")).toEqual(expect.arrayContaining(["px4-collision", "px4-mission", "px4-dds", "pid"]));
  expect(ids("copter")).not.toContain("px4-fw-launch");
  expect(ids("plane")).toContain("px4-fw-launch");
});

describe("DDS agent address", () => {
  it("packs an address into the signed number PX4 stores, and back", () => {
    expect(packAddress([127, 0, 0, 1])).toBe(2130706433);
    expect(packAddress([192, 168, 1, 2])).toBe(-1062731518);
    for (const address of ["192.168.1.2", "10.0.0.1", "255.255.255.255"]) {
      expect(unpackAddress(packAddress(address.split(".").map(Number)))).toBe(address);
    }
  });

  it("stages a whole address and says why it did not take one it cannot read", () => {
    const set = vi.fn();
    renderWithIntl(<DdsAgentAddress values={new Map([["UXRCE_DDS_AG_IP", 2130706433]])} dirty={new Set()} set={set} />);
    const field = screen.getByRole<HTMLInputElement>("textbox");
    expect(field.value).toBe("127.0.0.1");
    fireEvent.change(field, { target: { value: "192.168.1.300" } });
    fireEvent.blur(field);
    expect(set).not.toHaveBeenCalled();
    expect(field).toHaveAccessibleDescription(/not an address/i);
    fireEvent.change(field, { target: { value: "192.168.1.2" } });
    fireEvent.blur(field);
    expect(set).toHaveBeenCalledWith("UXRCE_DDS_AG_IP", -1062731518);
  });
});
