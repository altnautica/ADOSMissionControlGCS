/**
 * @license GPL-3.0-only
 *
 * The agent projects AR items into the camera's own image (0..1 of its frame);
 * the overlay only has to lay that image where the video is drawn. A point the
 * agent placed in a 16:9 frame must land on the same picture pixel whatever
 * the shape of the pane.
 */
import { describe, expect, it } from "vitest";

import { layoutAr } from "../ar-layout";
import { parseArFrame } from "../cockpit-ar";
import { DrawOpBuffer, containRect } from "../layer-layout";

// Where the agent puts the point seen by a yawed, stabilised gimbal.
const IMAGE = { x: 0.542049, y: 0.554251 };

const frame = parseArFrame({
  v: 1,
  ts_ms: 1,
  approx: false,
  reason: null,
  mission: null,
  cameras: {
    main: { frame_w: 1280, frame_h: 720, reason: null, items: [{ t: "fgoal", k: "fgoal", ...IMAGE }] },
  },
})!;

function drawnAt(paneW: number, paneH: number): { x: number; y: number } {
  const cam = frame.cameras.main;
  const rect = containRect(paneW, paneH, cam.frameW, cam.frameH);
  const buf = new DrawOpBuffer();
  layoutAr(
    cam,
    rect,
    { level: "full", groups: { route: false, motion: true }, mission: null, avoid: null, showLoaded: true },
    buf,
  );
  const goal = buf.ops.slice(0, buf.n).find((o) => o.k === "fgoal")!;
  return { x: goal.x, y: goal.y };
}

describe("a known point of a 16:9 camera", () => {
  it("lands on its picture pixel in a pane of the same shape", () => {
    const p = drawnAt(1920, 1080);
    expect(p.x).toBeCloseTo(IMAGE.x * 1920, 3);
    expect(p.y).toBeCloseTo(IMAGE.y * 1080, 3);
  });

  it("moves with the letterbox in a taller pane, unstretched", () => {
    // 1600x1200 shows the frame 1600x900, 150 px down.
    const p = drawnAt(1600, 1200);
    expect(p.x).toBeCloseTo(IMAGE.x * 1600, 3);
    expect(p.y).toBeCloseTo(150 + IMAGE.y * 900, 3);
  });
});
