/**
 * Bringing a row into view scrolls the list that holds it and leaves every
 * clipped box around that list where it was.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it } from "vitest";
import { revealInScroller } from "@/lib/reveal";

function box(overflowY: string, height: number, content: number, top = 0): HTMLElement {
  const el = document.createElement("div");
  el.style.overflowY = overflowY;
  Object.defineProperty(el, "clientHeight", { value: height });
  Object.defineProperty(el, "scrollHeight", { value: content });
  el.getBoundingClientRect = () => new DOMRect(0, top - (el.parentElement?.scrollTop ?? 0), 100, height);
  return el;
}

afterEach(() => document.body.replaceChildren());

function shell() {
  const app = box("hidden", 800, 1100);
  const list = box("auto", 400, 1000);
  // A sideways-scrolling table reads as `auto` here too, and cannot scroll down.
  const table = box("auto", 40, 40, 600);
  const row = box("visible", 40, 40, 600);
  table.getBoundingClientRect = () => new DOMRect(0, 600 - list.scrollTop, 100, 40);
  row.getBoundingClientRect = table.getBoundingClientRect;
  app.append(list);
  list.append(table);
  table.append(row);
  document.body.append(app);
  return { app, list, table, row };
}

describe("revealInScroller", () => {
  it("centres the row in its list and moves nothing else", () => {
    const { app, list, table, row } = shell();
    revealInScroller(row);
    expect(list.scrollTop).toBe(420);
    expect(table.scrollTop).toBe(0);
    expect(app.scrollTop).toBe(0);
  });

  it("stops at the top margin the row asks for", () => {
    const { list, row } = shell();
    row.style.scrollMarginTop = "8px";
    revealInScroller(row, { block: "start" });
    expect(list.scrollTop).toBe(592);
  });

  it("leaves a list alone when the row already shows", () => {
    const { list, row } = shell();
    list.scrollTop = 420;
    revealInScroller(row, { block: "nearest" });
    expect(list.scrollTop).toBe(420);
  });
});
