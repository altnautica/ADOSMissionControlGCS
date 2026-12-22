/** @license GPL-3.0-only */

import { describe, expect, it } from "vitest";
import { wpaPassphraseProblem } from "@/lib/agent/wifi-passphrase";

describe("wpaPassphraseProblem", () => {
  it("accepts the WPA2 length range of printable text", () => {
    expect(wpaPassphraseProblem("a".repeat(8))).toBeNull();
    expect(wpaPassphraseProblem("a".repeat(63))).toBeNull();
  });

  it("refuses what an access point cannot start with", () => {
    expect(wpaPassphraseProblem("a".repeat(7))).not.toBeNull();
    expect(wpaPassphraseProblem("a".repeat(64))).not.toBeNull();
    expect(wpaPassphraseProblem("pässwort1")).not.toBeNull();
  });
});
