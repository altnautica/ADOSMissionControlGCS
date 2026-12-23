/**
 * @description The hardware address is one field, written as people write it,
 * and stages the six numbers the vehicle keeps it in.
 * @license GPL-3.0-only
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { HardwareAddress, parseHardwareAddress } from "../NetworkFields";

afterEach(cleanup);

describe("hardware address", () => {
  it("reads colons and dashes, and nothing that is not six bytes", () => {
    expect(parseHardwareAddress("c2:AF:51:03:cf:2e")).toEqual([0xc2, 0xaf, 0x51, 3, 0xcf, 0x2e]);
    expect(parseHardwareAddress("c2-af-51-3-cf-2e")).toEqual([0xc2, 0xaf, 0x51, 3, 0xcf, 0x2e]);
    for (const text of ["c2:af:51:03:cf", "c2:af:51:03:cf:zz", "c2:af:51:03:cf:100", ""]) expect(parseHardwareAddress(text)).toBeNull();
  });

  it("shows the six numbers as one address and stages them all", () => {
    const held = new Map([0xc2, 0xaf, 0x51, 3, 0xcf, 0x2e].map((byte, i) => [`NET_MACADDR${i}`, byte]));
    const set = vi.fn();
    renderWithIntl(<HardwareAddress values={held} dirty={new Set()} set={set} />);
    const field = screen.getByRole("textbox", { name: "MAC address" });
    expect(field).toHaveValue("c2:af:51:03:cf:2e");
    fireEvent.change(field, { target: { value: "02:00:00:00:00:0a" } });
    fireEvent.blur(field);
    expect(set.mock.calls).toEqual([2, 0, 0, 0, 0, 10].map((byte, i) => [`NET_MACADDR${i}`, byte]));
  });

  it("says why it did not take a text that is no address", () => {
    const held = new Map(Array.from({ length: 6 }, (_, i) => [`NET_MACADDR${i}`, i]));
    const set = vi.fn();
    renderWithIntl(<HardwareAddress values={held} dirty={new Set()} set={set} />);
    const field = screen.getByRole("textbox", { name: "MAC address" });
    fireEvent.change(field, { target: { value: "nonsense" } });
    fireEvent.blur(field);
    expect(set).not.toHaveBeenCalled();
    expect(field).toHaveValue("nonsense");
    expect(field).toHaveAccessibleDescription(/not an address/i);
  });
});
