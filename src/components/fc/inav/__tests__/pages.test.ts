import { describe, expect, it } from "vitest";
import { withText } from "../CustomOsdPage";
import { approachLine } from "../FwApproachPage";
import { inavEzTunePage } from "../../pages/inav-ez-tune";

const part = (type: number, value = 0) => ({ type, value });
const element = (parts: ReturnType<typeof part>[]) => ({ index: 0, parts, visibility: { type: 2, value: 7 }, text: "" });

describe("custom OSD text", () => {
  it("takes the first free part and leaves the rest of the element alone", () => {
    expect(withText(element([part(5, 3), part(0), part(0)]), "ALT")).toEqual({
      index: 0, parts: [part(5, 3), part(1), part(0)], visibility: { type: 2, value: 7 }, text: "ALT",
    });
  });
  it("adds no second text part", () => {
    expect(withText(element([part(1), part(0), part(0)]), "ALT").parts).toEqual([part(1), part(0), part(0)]);
  });
});

describe("landing approach line", () => {
  it("comes in from the south for a landing to the north", () => {
    const [from, home] = approachLine([10, 20], -360);
    expect(from[0]).toBeLessThan(10);
    expect(home).toEqual([10, 20]);
  });
  it("runs through home when either end may be used", () => {
    expect(approachLine([10, 20], 90)).toHaveLength(3);
    expect(approachLine([10, 20], -90)).toHaveLength(2);
  });
});

describe("EZ tune", () => {
  it("asks before it replaces the tune, not for a change to one already on", () => {
    const ask = (on: number, ...changed: string[]) => inavEzTunePage.confirm!(new Map([["ez_enabled", on]]), new Set(changed), null);
    expect(ask(1, "ez_enabled")).toMatchObject({ key: "ezTuneReplaces" });
    expect(ask(1, "ez_response")).toBeNull();
    expect(ask(0, "ez_enabled")).toBeNull();
  });
});
