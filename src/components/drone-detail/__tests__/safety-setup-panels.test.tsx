/**
 * @license GPL-3.0-only
 *
 * Betaflight has a failsafe page and PX4 a failure and return page, both under
 * Safety.
 */

import { describe, expect, it } from "vitest";
import { FC_PAGES } from "@/components/fc/pages";

describe("safety pages", () => {
  it.each(["bf-failsafe", "px4-safety"])("%s is under Safety", (id) => {
    expect(FC_PAGES.find((p) => p.id === id)?.section).toBe("safety");
  });
});
