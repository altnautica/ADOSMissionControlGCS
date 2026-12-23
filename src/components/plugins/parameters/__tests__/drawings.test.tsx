/**
 * The drawings: a handle and its row hold one staged value, dragging and arrow
 * keys both move it, nothing is written before Save, and a live mark goes when
 * its reading does.
 * @license GPL-3.0-only
 */

import { act, fireEvent, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { agentStateOrigin, publishPluginEvent } from "@/lib/plugins/event-bus";
import type { SettingsSection } from "@/lib/plugins/parameters/plugin-settings";
import { useSettingsStore } from "@/stores/settings-store";

import { orbitUnits } from "../drawings/position-drawings";
import { LIVE_READING_MS, useLiveReadings } from "../use-live-readings";
import { renderPanel, sizeDrawings, type PanelHarnessOptions } from "./panel-harness";

vi.mock("@/components/vision/ModelPicker", () => ({ ModelPicker: () => null }));

beforeEach(() => {
  useSettingsStore.setState({ units: "metric" });
  sizeDrawings();
});
afterEach(() => vi.restoreAllMocks());

const number = (key: string, minimum: number, maximum: number, fallback: number, step = 1, group = "s") => ({
  key,
  schema: { type: "number", minimum, maximum, step, default: fallback },
  ui: { label: key, group, unit: "m" },
});

const draw = (visual: unknown, parameters: unknown[], options?: PanelHarnessOptions) =>
  renderPanel({ parameters, settings: [{ id: "s", title: "Section", visual }] }, options);

/** The handle whose name is `label` (the row's own controls are inputs). */
const handle = (label: string) => screen.getAllByRole("slider", { name: label }).find((el) => el.tagName === "g") as unknown as SVGGElement;
const field = (row: HTMLElement) => (row.querySelector('input[type="number"]') as HTMLInputElement).value;

function drag(el: Element, x: number, y: number) {
  fireEvent.pointerDown(el, { pointerId: 1, buttons: 1 });
  fireEvent.pointerMove(el, { pointerId: 1, buttons: 1, clientX: x, clientY: y });
  fireEvent.pointerUp(el, { pointerId: 1 });
}

const ORBIT = { kind: "orbit", bind: { distance: "distance", angle: "angle" } };
const PLACE = [number("distance", 3, 30, 6, 0.5), { ...number("angle", 0, 355, 180, 5), ui: { label: "angle", group: "s", unit: "deg" } }];

describe("orbit", () => {
  it("stages 10 m in the row when the vehicle is dragged from 6 m, and writes nothing", () => {
    const { row, written } = draw(ORBIT, PLACE, { stored: { distance: 6, angle: 180 } });
    // Straight behind the subject at (200, 130).
    drag(handle("distance"), 200, 130 + orbitUnits(10, 30));
    expect(field(row("distance"))).toBe("10");
    expect(field(row("angle"))).toBe("180");
    expect(screen.getByText("1 change")).toBeTruthy();
    expect(written).toEqual([]);

    fireEvent.keyDown(handle("distance"), { key: "ArrowUp" });
    expect(field(row("distance"))).toBe("10.5");
    expect(handle("distance").getAttribute("aria-valuetext")).toBe("10.5 m, 180°");
    fireEvent.keyDown(handle("distance"), { key: "ArrowRight" });
    expect(field(row("angle"))).toBe("185");
    expect(written).toEqual([]);
  });

  it("moves with the row", () => {
    const { row } = draw(ORBIT, PLACE);
    const before = handle("distance").getAttribute("transform");
    const input = row("distance").querySelector('input[type="number"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "30" } });
    fireEvent.blur(input);
    expect(handle("distance").getAttribute("transform")).toBe("translate(200.0 242.0)");
    expect(before).not.toBe("translate(200.0 242.0)");
  });

  it("writes on release in the cockpit drawer", async () => {
    const { written } = draw(ORBIT, PLACE, { variant: "drawer" });
    drag(handle("distance"), 200, 130 + orbitUnits(10, 30));
    await act(async () => {});
    expect(written).toEqual([["distance", 10]]);
  });
});

describe("the other drawings move their settings", () => {
  it.each([
    ["side-view", { height: "a", distance: "b" }, [number("a", 2, 20, 4), number("b", 3, 30, 6)], "a, b", { x: 340 - 22.5 * 10, y: 246 - 22.5 * 5 }, { a: "5", b: "10" }],
    ["camera-cone", { fov: "a" }, [number("a", 30, 160, 60)], "a", { x: 300, y: 72 }, { a: "90" }],
    ["camera-cone", { pitch: "a" }, [number("a", 0, 90, 20)], "a", { x: 130, y: 170 }, { a: "90" }],
    // An elevation counts up from level, so straight down is negative.
    ["camera-cone", { elevation: "a" }, [number("a", -90, 90, -20)], "a", { x: 130, y: 170 }, { a: "-90" }],
    ["travel-limits", { pitch_min: "a", pitch_max: "b" }, [number("a", -90, 0, -45), number("b", 0, 90, 30)], "a", { x: 200, y: 170 }, { a: "-90", b: "30" }],
    ["band", { lower: "a", upper: "b" }, [number("a", 0, 100, 20), number("b", 0, 100, 60)], "b", { x: 36 + 328 * 0.8, y: 86 }, { a: "20", b: "80" }],
    ["frame-point", { x: "a", y: "b" }, [number("a", 0, 160, 80), number("b", 0, 120, 60)], "a, b", { x: 200 - 144 + 288 / 4, y: 16 + 216 / 2 }, { a: "40", b: "60" }],
    ["gauge", { value: "a" }, [number("a", 0, 100, 20)], "a", { x: 200, y: 20 }, { a: "50" }],
  ])("%s", (kind, bind, parameters, name, to, expected) => {
    const { row, written } = draw({ kind, bind }, parameters);
    drag(handle(name), to.x, to.y);
    for (const [key, value] of Object.entries(expected)) expect(field(row(key)), key).toBe(value);
    expect(written).toEqual([]);
  });

  it("palette names the ramp it paints with", () => {
    const palette = { key: "a", schema: { type: "string", enum: ["ironbow", "white_hot"], default: "ironbow" }, ui: { group: "s", widget: "palette" } };
    draw({ kind: "palette", bind: { palette: "a" } }, [palette]);
    expect(screen.getByRole("img", { name: "Sample picture in Ironbow" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "White hot" }));
    expect(screen.getByRole("img", { name: "Sample picture in White hot" })).toBeTruthy();
  });

  it("steps lists what happens, with how long and how far", () => {
    const { container } = draw(
      {
        kind: "steps",
        steps: [
          { label: "Predict", duration: "a" },
          { label: "Search", distance: "b", visible_if: { key: "b", min: 5 } },
          { label: "Hold" },
        ],
      },
      [number("a", 0, 30, 3), number("b", 0, 30, 2)],
    );
    const text = [...container.querySelectorAll("svg text")].map((t) => t.textContent);
    expect(text).toEqual(["Predict", "3 m", "Hold"]);
  });
});

describe("diagram", () => {
  const ARM = number("arm", 0, 50, 25);
  const visual = {
    kind: "diagram",
    label: "Arm",
    shapes: [
      { shape: "line", x1: 40, y1: 140, x2: { param: "arm", in: [0, 50], out: [40, 360] }, y2: 140, drag: "arm" },
      { shape: "text", x: 200, y: 40, text: "<b onclick=x>Arm</b>", value: "arm" },
    ],
  };

  it("turns a shape into a handle by running its map backwards", () => {
    const { row } = draw(visual, [ARM]);
    expect(handle("arm").getAttribute("transform")).toBe("translate(200.0 140.0)");
    drag(handle("arm"), 296, 140);
    expect(field(row("arm"))).toBe("40");
  });

  it("draws the manifest's text as text", () => {
    const { container } = draw(visual, [ARM]);
    expect(container.querySelector("svg b")).toBeNull();
    expect(container.querySelector("svg text")?.textContent).toBe("<b onclick=x>Arm</b> 25 m");
  });
});

describe("live marks", () => {
  const live = { distance: { topic: "follow.state", field: "range.metres" } };

  it("marks the reported value on the drawing", () => {
    const { container } = draw({ ...ORBIT, live }, PLACE, { live: { "s.distance": 8 } });
    expect(container.querySelector("[data-live-mark]")?.textContent).toBe("8 m");
  });

  it("drops a reading three seconds after it arrived", () => {
    vi.useFakeTimers();
    try {
      const sections: SettingsSection[] = [{ id: "s", visual: { kind: "orbit", bind: { distance: "distance" }, live } }];
      const origin = agentStateOrigin("com.example.follow", "drone-1");
      const { result } = renderHook(() => useLiveReadings("drone-1", "com.example.follow", sections));
      act(() => publishPluginEvent("follow.state", { range: { metres: 8 } }, origin));
      expect(result.current).toEqual({ "s.distance": 8 });
      // Another plugin's report under the same topic is not this one's.
      act(() => publishPluginEvent("follow.state", { range: { metres: 99 } }, agentStateOrigin("com.example.other", "drone-1")));
      expect(result.current).toEqual({ "s.distance": 8 });
      act(() => vi.advanceTimersByTime(LIVE_READING_MS));
      expect(result.current).toEqual({});
    } finally {
      vi.useRealTimers();
    }
  });
});
