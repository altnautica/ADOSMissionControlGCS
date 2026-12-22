/**
 * @license GPL-3.0-only
 */
import { describe, expect, it } from "vitest";
import { inPreferredOrder, placeViews } from "../profiles";
import { resolveQuick } from "../metrics";

const v = (...ids: string[]) => ids.map((id) => ({ id }));
const layout = { small: ["a"], large: ["b", "a"] };

describe("placing home views", () => {
  it("never shows one view twice, whatever was stored", () => {
    const { small, large } = placeViews(v("a", "b"), layout, { small: "a", large: "a" });
    expect([small?.id, large?.id]).toEqual(["b", "a"]);
  });

  it("falls back when the stored view is gone from the node", () => {
    const { small, large } = placeViews(v("a", "b"), layout, { small: "gone", large: "gone" });
    expect([small?.id, large?.id]).toEqual(["a", "b"]);
  });

  it("gives a node with one view the large pane", () => {
    expect(placeViews(v("a"), layout, {})).toEqual({ small: null, large: { id: "a" } });
    expect(placeViews([], layout, {})).toEqual({ small: null, large: null });
  });

  it("keeps a module no profile names, after the named ones", () => {
    expect(inPreferredOrder(v("new", "b", "a"), ["a", "b"]).map((m) => m.id)).toEqual(["a", "b", "new"]);
  });
});

describe("quick values", () => {
  it("drops values whose source the node lacks, and falls back when none are left", () => {
    const agent = new Set(["agent"] as const);
    expect(resolveQuick(["altitude", "cpu"], ["disk"], agent).map((m) => m.id)).toEqual(["cpu"]);
    expect(resolveQuick(["altitude"], ["disk"], agent).map((m) => m.id)).toEqual(["disk"]);
  });
});
