/**
 * What the settings walk looks for on a page, and how it edits one: every
 * control the way an operator would, by its accessible name and the page's own
 * Save.
 *
 * @license GPL-3.0-only
 */
import { expect, type Locator, type Page } from "@playwright/test";

export type ControlKind = "number" | "toggle" | "select" | "bits";

/** Connects the flight controller behind a WebSocket, through the dialog an operator uses. */
export async function connect(page: Page, url: string): Promise<void> {
  await page.getByRole("button", { name: /^(Connect flight controller|Add a node)$/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^WebSocket/ }).click();
  await dialog.getByRole("textbox", { name: "WebSocket URL" }).fill(url);
  await dialog.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByRole("option").first()).toBeVisible();
}

/** What is still being read after a while, by its markup; empty once the page is ready. A read may follow another, so it has to stay quiet. */
export async function settled(page: Page, timeout = 20_000): Promise<string[]> {
  const busy = page.locator("main :is(.animate-pulse, .animate-spin):visible");
  const end = Date.now() + timeout;
  let quiet = 0;
  while (Date.now() < end) {
    quiet = (await busy.count()) === 0 ? quiet + 1 : 0;
    if (quiet === 3) return [];
    await page.waitForTimeout(100);
  }
  return busy.evaluateAll((els) => els.slice(0, 3).map((el) => (el.parentElement ?? el).outerHTML.slice(0, 160)));
}

/** Text an operator can see that is a lookup key instead of words. */
export function rawKeys(page: Page): Promise<string[]> {
  return page.evaluate((fileName) => {
    const FILE_NAME = new RegExp(fileName);
    const found = new Set<string>();
    const walker = document.createTreeWalker(document.querySelector("main") ?? document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? "";
      if (!/^[a-z_]+(\.[A-Za-z_]+)+$/.test(text) || FILE_NAME.test(text)) continue;
      // Names of settings are shown as such, in monospace.
      if (node.parentElement?.closest(".font-mono, code, pre, [role=log]")) continue;
      if (node.parentElement?.checkVisibility({ visibilityProperty: true })) found.add(text);
    }
    return [...found];
  }, "\\.(lua|params?|parm|bin|log|txt|json|ya?ml|csv|zip)$");
}

/** Controls a screen reader would announce without a name. */
export function namelessControls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const named = (el: Element): boolean => {
      if (el.getAttribute("aria-label")?.trim()) return true;
      const by = el.getAttribute("aria-labelledby");
      if (by && by.split(/\s+/).some((id) => document.getElementById(id)?.textContent?.trim())) return true;
      if ("labels" in el && [...((el as HTMLInputElement).labels ?? [])].some((l) => l.textContent?.trim())) return true;
      const isInput = el.matches("input, select, textarea");
      return (!isInput && !!el.textContent?.trim()) || !!el.getAttribute("title")?.trim();
    };
    return [...document.querySelectorAll("main :is(button, input, select, textarea, [role=switch], [role=combobox], [role=slider], [role=checkbox], [role=tab])")]
      .filter((el) => el.checkVisibility({ visibilityProperty: true }) && (el as HTMLInputElement).type !== "hidden" && !named(el))
      .map((el) => el.outerHTML.slice(0, 160));
  });
}

/** Areas that hide their overflow and were scrolled anyway: the operator cannot scroll them back. */
export function shiftedAreas(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("body, body *")]
      .filter((el) => el.scrollTop > 0 && /hidden|clip/.test(getComputedStyle(el).overflowY))
      .map((el) => `${el.tagName.toLowerCase()}.${el.className.toString().slice(0, 60)} by ${el.scrollTop}px`),
  );
}

/**
 * Controls and text an operator cannot bring into view: they lie under the
 * edge of an area that hides its overflow, with nothing between that scrolls.
 */
export function outOfReach(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    /** Text rendered 1 px small for a screen reader, and lines cut on purpose. */
    const onPurpose = (style: CSSStyleDeclaration, height: number) => height < 8 || style.webkitLineClamp !== "none" || style.textOverflow === "ellipsis";
    const cutBy = (el: Element): Element | null => {
      let { top, bottom } = el.getBoundingClientRect();
      for (let box = el.parentElement; box; box = box.parentElement) {
        const style = getComputedStyle(box);
        if (style.position === "fixed") return null;
        if (style.overflowY === "visible" && box !== document.documentElement) continue;
        const edge = box === document.documentElement ? { top: 0, bottom: innerHeight } : box.getBoundingClientRect();
        if (onPurpose(style, edge.bottom - edge.top)) return null;
        const scrolls = /auto|scroll/.test(style.overflowY) || box === document.scrollingElement;
        // Scrolled to, it lies inside this area; what holds the area decides the rest.
        if (scrolls) ({ top, bottom } = edge);
        else if (bottom > edge.bottom + 4 && top > edge.top) return box;
      }
      return null;
    };
    return [...document.querySelectorAll("main :is(button, input, select, textarea, a, h1, h2, h3, p, li, td)")]
      .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().height > 4 && !el.closest("svg, .leaflet-container, [aria-hidden=true]"))
      .flatMap((el) => {
        const box = cutBy(el);
        return box ? [`"${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 50)}" under the edge of ${box.tagName.toLowerCase()}.${box.className.toString().slice(0, 60)}`] : [];
      })
      .slice(0, 3);
  });
}

/**
 * Controls and words that run out of the side of the card around them, or that
 * an area which hides its overflow cuts off. What scrolls sideways is fine, and
 * so is text that ends in an ellipsis.
 */
export function outsideBox(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const TOLERANCE = 4;
    const styles = new Map<Element, CSSStyleDeclaration>();
    const styleOf = (el: Element) => styles.get(el) ?? styles.set(el, getComputedStyle(el)).get(el)!;
    const lifted = (style: CSSStyleDeclaration) => style.position === "absolute" || style.position === "fixed";
    const isCard = (style: CSSStyleDeclaration) => parseFloat(style.borderRightWidth) > 0 || !/^(transparent|rgba?\(.*, 0\)|.*\/ 0\))$/.test(style.backgroundColor);
    /** The box `left` to `right` leaves, going up from `from`; null when it stays inside or can be scrolled to. */
    const leaves = (from: Element | null, left: number, right: number): { box: Element; by: number } | null => {
      let floats = false;
      for (let box = from; box && box.tagName !== "BODY"; box = box.parentElement) {
        const style = styleOf(box);
        if (/auto|scroll/.test(style.overflowX)) return null;
        const edge = box.getBoundingClientRect();
        const hides = /hidden|clip/.test(style.overflowX);
        // Cut on purpose, or rendered 1 px small for a screen reader.
        if (hides && (style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none" || edge.width < 8 || edge.height < 8)) return null;
        const by = Math.max(right - edge.right, edge.left - left);
        if (by > TOLERANCE && style.display !== "inline" && (hides || (!floats && isCard(style)))) return { box, by };
        floats ||= lifted(style);
      }
      return null;
    };
    const found: string[] = [];
    for (const el of document.querySelectorAll("main *")) {
      const control = el.matches("button, input, select, textarea, [role=switch], [role=combobox], [role=slider]");
      const text = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
      if (!control && text.length === 0) continue;
      if (el.closest("svg, canvas, .leaflet-container, .cesium-widget, [aria-hidden=true]") || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const range = document.createRange();
      const rects = text.flatMap((node) => {
        range.selectNodeContents(node);
        return [...range.getClientRects()].filter((rect) => rect.width > 1);
      });
      const own = el.getBoundingClientRect();
      // Something laid over a card on purpose, such as a badge on its corner.
      const out =
        (rects.length > 0 && !lifted(styleOf(el)) && leaves(el, Math.min(...rects.map((r) => r.left)), Math.max(...rects.map((r) => r.right)))) ||
        (control && own.width > 1 && !lifted(styleOf(el)) && leaves(el.parentElement, own.left, own.right));
      if (!out) continue;
      const name = (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 50) || el.tagName.toLowerCase();
      found.push(`"${name}" ${Math.round(out.by)} px out of ${out.box.tagName.toLowerCase()}.${out.box.className.toString().slice(0, 60)}`);
    }
    return [...new Set(found)].slice(0, 5);
  });
}

export async function pressTab(page: Page, times: number): Promise<void> {
  for (let i = 0; i < times; i++) await page.keyboard.press("Tab");
  // Focus on a fleet row opens its card, which would lie over the menu.
  await page.keyboard.press("Escape");
}

const CONTROLS: Record<ControlKind, string> = {
  number: "input[type=number]:enabled",
  toggle: "[role=switch]:enabled",
  select: "[role=combobox]:enabled",
  bits: "button[data-bitmask]:enabled",
};

/** The first control of a kind among a page's settings rows, leaving out the parameters `except` names; null when there is none. */
export async function firstControl(area: Locator, kind: ControlKind, except?: RegExp): Promise<Locator | null> {
  const names = await area.locator(`[data-param]:has(${CONTROLS[kind]})`).evaluateAll((rows) => rows.map((row) => row.getAttribute("data-param")!));
  const name = names.find((param) => !except?.test(param));
  return name === undefined ? null : area.locator(`[data-param="${name}"] ${CONTROLS[kind]}`).first();
}

/** What a control holds, as text that can be compared. */
export async function reading(control: Locator, kind: ControlKind): Promise<string> {
  if (kind === "number") return control.inputValue();
  if (kind === "toggle") return (await control.getAttribute("aria-checked")) ?? "";
  return (await control.innerText()).trim();
}

/** The options of an open dropdown; the fleet list is a listbox too. */
async function optionsOf(page: Page, control: Locator): Promise<Locator> {
  return page.locator(`[id="${await control.getAttribute("aria-controls")}"]`).getByRole("option");
}

/** Gives a control another value it accepts; null when it offers only one. */
export async function change(page: Page, control: Locator, kind: ControlKind): Promise<string | null> {
  if (kind === "toggle") {
    await control.click();
    return reading(control, kind);
  }
  if (kind === "number") {
    const next = await control.evaluate((el: HTMLInputElement) => {
      const now = Number(el.value);
      const min = el.min === "" ? -Infinity : Number(el.min);
      const max = el.max === "" ? Infinity : Number(el.max);
      const step = el.step === "" || el.step === "any" ? (Number.isInteger(now) ? 1 : Math.abs(now) / 10 || 0.1) : Number(el.step);
      const next = [now + step, now - step, now + step / 10].find((v) => v >= min && v <= max && v !== now);
      return next === undefined ? null : String(Number(next.toPrecision(6)));
    });
    if (next === null) return null;
    await control.fill(next);
    await control.blur();
    return reading(control, kind);
  }
  const before = await reading(control, kind);
  await control.click();
  if (kind === "select") {
    const other = (await optionsOf(page, control)).filter({ hasNotText: before }).first();
    if ((await other.count()) === 0) {
      await page.keyboard.press("Escape");
      return null;
    }
    await other.click();
  } else {
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("checkbox").first().click();
    await dialog.getByRole("button", { name: /apply/i }).click();
  }
  return reading(control, kind);
}

/** Sets a control to a value it held before. False when it no longer offers that value: one the documentation does not list goes once another is stored. */
export async function put(page: Page, control: Locator, kind: ControlKind, value: string): Promise<boolean> {
  if (kind === "number") {
    await control.fill(value);
    await control.blur();
  } else if (kind === "toggle") {
    await control.click();
  } else if (kind === "select") {
    await control.click();
    const option = (await optionsOf(page, control)).filter({ hasText: value }).first();
    if ((await option.count()) === 0) {
      await page.keyboard.press("Escape");
      return false;
    }
    await option.click();
  } else {
    await control.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("checkbox").first().click();
    await dialog.getByRole("button", { name: /apply/i }).click();
  }
  return true;
}

/** Presses the page's Save and answers what it asks, until no edit is left. */
export async function save(page: Page): Promise<void> {
  const main = page.locator("main");
  const dialog = page.locator("[role=dialog], [role=alertdialog]");
  // A change may ask something of its own first, as a new rate model does.
  if (await dialog.count()) await dialog.last().getByRole("button").last().click();
  await main.getByRole("button", { name: "Save", exact: true }).click();
  const discard = main.getByRole("button", { name: "Discard", exact: true });
  await expect(async () => {
    if (await dialog.count()) await dialog.last().getByRole("button", { name: /save|write|continue|confirm|anyway/i }).last().click({ timeout: 1_000 });
    await expect(discard).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 20_000, intervals: [100, 250, 500] });
}

export async function refresh(page: Page): Promise<void> {
  const button = page.locator("[data-fc-page]").getByRole("button", { name: "Refresh", exact: true });
  if (await button.count()) await button.click();
  await settled(page);
}
