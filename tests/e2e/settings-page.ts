/**
 * What the settings walk looks for on a page, and how it edits one: every
 * control the way an operator would, by its accessible name and the page's own
 * Save.
 *
 * @license GPL-3.0-only
 */
import { expect, type Locator, type Page } from "@playwright/test";

export type ControlKind = "number" | "toggle" | "select" | "bits";

/** What is still being read after a while, by its markup; empty once the page is ready. */
export async function settled(page: Page, timeout = 20_000): Promise<string[]> {
  const busy = page.locator("main :is(.animate-pulse, .animate-spin):visible");
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if ((await busy.count()) === 0) return [];
    await page.waitForTimeout(100);
  }
  return busy.evaluateAll((els) => els.slice(0, 3).map((el) => (el.parentElement ?? el).outerHTML.slice(0, 160)));
}

/** Text an operator can see that is a lookup key instead of words. */
export function rawKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found = new Set<string>();
    const walker = document.createTreeWalker(document.querySelector("main") ?? document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? "";
      if (!/^[a-z_]+(\.[A-Za-z_]+)+$/.test(text)) continue;
      // Names of settings are shown as such, in monospace.
      if (node.parentElement?.closest(".font-mono, code, pre, [role=log]")) continue;
      if (node.parentElement?.checkVisibility({ visibilityProperty: true })) found.add(text);
    }
    return [...found];
  });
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

export async function pressTab(page: Page, times: number): Promise<void> {
  for (let i = 0; i < times; i++) await page.keyboard.press("Tab");
}

const CONTROLS: Record<ControlKind, string> = {
  number: "input[type=number]:enabled",
  toggle: "[role=switch]:enabled",
  select: "[role=combobox]:enabled",
  bits: "button[data-bitmask]:enabled",
};

/** The first control of a kind among a page's settings rows. */
export function firstControl(area: Locator, kind: ControlKind): Locator {
  return area.locator(`[data-param] ${CONTROLS[kind]}`).first();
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

/** Sets a control to a value it held before. */
export async function put(page: Page, control: Locator, kind: ControlKind, value: string): Promise<void> {
  if (kind === "number") {
    await control.fill(value);
    await control.blur();
  } else if (kind === "toggle") {
    await control.click();
  } else if (kind === "select") {
    await control.click();
    await (await optionsOf(page, control)).filter({ hasText: value }).first().click();
  } else {
    await control.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("checkbox").first().click();
    await dialog.getByRole("button", { name: /apply/i }).click();
  }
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
