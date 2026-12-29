/**
 * Opens every settings page there is: the app's own, each demo node's, and
 * every configuration page of each demo vehicle. On each it checks what an
 * operator would notice (an error, a lookup key in place of words, a control
 * without a name, a layout that slid away) and saves one change of each kind
 * of control.
 *
 * Runs against a production build in demo mode, as `demo-smoke` does. With
 * `MC_E2E_LINK=ws://host:port` it walks the vehicle behind that link instead.
 *
 * @license GPL-3.0-only
 */
import { expect, test, type Page } from "@playwright/test";
import { seedSettings } from "./seed-settings";
import {
  change, connect, firstControl, namelessControls, outOfReach, outsideBox, pressTab, put, rawKeys, reading, refresh, save, settled, shiftedAreas, type ControlKind,
} from "./settings-page";

declare global {
  interface Window {
    __reportPolicyViolation: (text: string) => void;
  }
}

const LINK = process.env.MC_E2E_LINK;
/** Walk only the pages whose name matches, while looking into one. */
const ONLY = process.env.MC_E2E_PAGE && new RegExp(process.env.MC_E2E_PAGE, "i");
/** Settings changed, saved and read back so far. */
let edits = 0;
/** The demo's vehicles and what decides which pages they have. */
const VEHICLES: Record<string, string> = {
  "Alpha-01": "copter", "Bravo-02": "copter", "Lima-12": "heli", "Echo-05": "plane", "Hotel-08": "plane", "Golf-07": "plane",
  "India-09": "rover", "Juliet-10": "rover", "Mike-13": "sub", "Charlie-03": "px4 copter", "Delta-04": "px4 vtol",
  "Kilo-11": "betaflight", "November-14": "inav",
};
const NODES = [...Object.keys(VEHICLES), "Visor Alpha", "Forge Workstation", "Ground Station Alpha", "Ground Station Bravo"];
/** Pages already edited on a vehicle of the same kind; another one only opens them. */
const edited = new Set<string>();
const KINDS: readonly ControlKind[] = ["number", "toggle", "select", "bits"];

/** Policy violations, uncaught errors and missing build files since the page opened. */
const problems: string[] = [];

test.beforeEach(async ({ page }) => {
  problems.length = 0;
  edits = 0;
  page.on("pageerror", (err) => problems.push(`uncaught: ${err.message}`));
  page.on("response", (res) => {
    if (res.status() >= 400 && res.url().includes("/_next/static/")) problems.push(`missing: ${res.url()} (${res.status()})`);
  });
  await page.exposeFunction("__reportPolicyViolation", (text: string) => problems.push(`policy: ${text}`));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__reportPolicyViolation(`${e.violatedDirective} blocked ${e.blockedURI} (${e.sourceFile}:${e.lineNumber})`);
    });
  });
  await seedSettings(page, { demoMode: !LINK });
});

test.setTimeout(900_000);
test.use({ actionTimeout: 10_000 });

/** Everything wrong with the open page, so one run lists every fault. */
async function inspect(page: Page, where: string): Promise<string[]> {
  const busy = await settled(page);
  return [...busy.map((html) => `${where}: still loading: ${html}`), ...(await faultsOn(page, where))];
}

/** The faults of a page as it is now, for one that never comes to rest. */
async function faultsOn(page: Page, where: string): Promise<string[]> {
  const found = problems.splice(0);
  if (await page.getByText("Something went wrong").count()) found.push("the page crashed");
  found.push(...(await rawKeys(page)).map((key) => `raw key ${key}`));
  found.push(...(await namelessControls(page)).map((html) => `no name: ${html}`));
  found.push(...(await shiftedAreas(page)).map((area) => `shifted: ${area}`));
  found.push(...(await outOfReach(page)).map((what) => `cannot be scrolled to: ${what}`));
  found.push(...(await outsideBox(page)).map((what) => `outside its box: ${what}`));
  return found.map((fault) => `${where}: ${fault}`);
}

/** On a real link: its own ports, and the ids the vehicle answers to. Changing one would end the walk. */
const OF_THE_LINK = /^(SERIAL[01]_|MAV_\d_|MAV_(SYS|GCS_SYS|COMP_)|SYSID_|MAV_OPTIONS$)/;

/** Changes the first control of each kind, saves, reads it again and puts it back. */
async function editPage(page: Page, where: string): Promise<string[]> {
  const faults: string[] = [];
  const area = page.locator("[data-fc-page]");
  for (const kind of KINDS) {
    const control = await firstControl(area, kind, LINK ? OF_THE_LINK : undefined);
    if (!control) continue;
    const name = await control.getAttribute("aria-label");
    try {
      const before = await reading(control, kind);
      const wanted = await change(page, control, kind);
      if (wanted === null || wanted === before) continue;
      await save(page);
      await refresh(page);
      const after = await reading(control, kind);
      edits++;
      if (after !== wanted) faults.push(`${where}: ${name} was saved as ${wanted} and reads ${after}`);
      if (await put(page, control, kind, before)) await save(page);
    } catch (err) {
      faults.push(`${where}: ${name}: ${(err as Error).message.split("\n")[0]}`);
      await page.keyboard.press("Escape");
      const discard = page.locator("main").getByRole("button", { name: "Discard", exact: true });
      if (await discard.count()) await discard.click();
    }
  }
  return faults;
}

/** With `MC_E2E_VERBOSE` set, each page's time and faults as the walk goes. */
function log(where: string, since: number, faults: readonly string[]): void {
  if (process.env.MC_E2E_VERBOSE) console.log(`${where} ${Date.now() - since} ms, ${edits} edits${faults.map((fault) => `\n    ${fault}`).join("")}`);
}

async function openApp(page: Page): Promise<void> {
  await page.goto(LINK ? "/" : "/?demo=true", { waitUntil: "domcontentloaded" });
  await expect(page.locator("main")).toBeVisible();
}

async function openNode(page: Page, name: string | null, tab: string): Promise<boolean> {
  const row = name ? page.getByRole("option", { name }) : page.getByRole("option").first();
  await row.click();
  const strip = page.getByRole("tab", { name: tab, exact: true }).first();
  await expect(page.getByRole("tab", { name: "Overview", exact: true }).first()).toBeVisible();
  if ((await strip.count()) === 0) return false;
  await strip.click();
  return true;
}

async function walkVehicle(page: Page, name: string | null): Promise<string[]> {
  const faults: string[] = [];
  const nav = page.getByRole("navigation", { name: "Flight controller" });
  await expect(nav).toBeVisible();
  const items = nav.locator("button:not([aria-expanded]):enabled");
  await expect(items.first()).toBeVisible();
  // Pages that depend on the parameter list join the menu once it is in.
  await page.waitForTimeout(3_000);
  const pages = await items.allInnerTexts();
  for (let i = 0; i < pages.length; i++) {
    const where = `${name ?? "vehicle"} / ${pages[i].trim()}`;
    if (ONLY && !ONLY.test(pages[i])) continue;
    const since = Date.now();
    await items.nth(i).click();
    await expect(nav.locator("[aria-current=page]")).toHaveText(pages[i].trim());
    await page.waitForTimeout(250);
    const found = await inspect(page, where);
    const kindOfPage = `${name && VEHICLES[name]} ${pages[i]}`;
    if (!edited.has(kindOfPage)) {
      edited.add(kindOfPage);
      found.push(...(await editPage(page, where)));
    }
    await pressTab(page, 40);
    found.push(...(await shiftedAreas(page)).map((area) => `${where}: Tab shifted ${area}`));
    log(where, since, found);
    faults.push(...found);
  }
  return faults;
}

/** Plays the guided setup to its end, as an operator who agrees with every step, and looks at each. */
async function playGuidedSetup(page: Page, name: string): Promise<{ steps: string[]; faults: string[] }> {
  await page.getByRole("navigation", { name: "Flight controller" }).getByRole("button", { name: "Aircraft setup", exact: true }).click();
  await page.getByTestId("setup-start").click();
  const card = page.getByTestId("setup-step-card");
  await expect(card).toBeVisible();
  const steps: string[] = [];
  const faults: string[] = [];
  const looked = new Set<string>();
  // The demo answers within a second; the compass turns for five.
  const end = Date.now() + 240_000;
  while (Date.now() < end && (await page.getByTestId("setup-guided").count())) {
    const [step, state] = await card.evaluate((el: HTMLElement) => [el.dataset.step!, el.dataset.state!]).catch(() => ["", ""]);
    if (step && steps.at(-1) !== step) steps.push(step);
    if (step && !looked.has(`${step} ${state}`)) {
      looked.add(`${step} ${state}`);
      const where = `${name} / Aircraft setup / ${step} ${state}`;
      const found = await (state === "waiting_user" ? inspect : faultsOn)(page, where);
      log(where, Date.now(), found);
      faults.push(...found);
    }
    const answer = card.locator("[data-testid^=setup-action-]:enabled").first();
    if (state !== "waiting_user" || (await answer.count()) === 0) {
      await page.waitForTimeout(200);
      continue;
    }
    const held = /hold/i.test((await answer.getAttribute("title")) ?? "");
    // The step may end on its own between reading it and pressing.
    await answer.click({ delay: held ? 1_800 : 0, timeout: 5_000 }).catch(() => {});
    await page.waitForTimeout(150);
  }
  return { steps, faults };
}

test("the app's settings", async ({ page }) => {
  await page.goto(LINK ? "/config" : "/config?demo=true", { waitUntil: "domcontentloaded" });
  const links = page.locator('main a[href^="/config"]');
  await expect(links.first()).toBeVisible();
  const hrefs = [...new Set(await links.evaluateAll((els) => els.map((el) => el.getAttribute("href")!)))];
  expect(hrefs.length).toBeGreaterThan(5);
  const faults: string[] = [];
  for (const href of hrefs) {
    await links.and(page.locator(`[href="${href}"]`)).first().click();
    await page.waitForURL((url) => url.pathname === href.split("?")[0]);
    faults.push(...(await inspect(page, href)));
    await pressTab(page, 40);
    faults.push(...(await shiftedAreas(page)).map((area) => `${href}: Tab shifted ${area}`));
  }
  expect(faults).toEqual([]);
});

if (LINK) {
  test("the connected vehicle", async ({ page }) => {
    await openApp(page);
    await connect(page, LINK);
    expect(await openNode(page, null, "Setup")).toBe(true);
    expect(await walkVehicle(page, null)).toEqual([]);
  });
} else {
  for (const name of Object.keys(VEHICLES)) {
    test(`${name}: configuration`, async ({ page }) => {
      await openApp(page);
      expect(await openNode(page, name, "Setup")).toBe(true);
      expect(await walkVehicle(page, name)).toEqual([]);
    });
  }

  for (const viewport of [{ width: 1512, height: 982 }, { width: 1280, height: 800 }]) {
    test(`Echo-05: guided setup at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openApp(page);
      expect(await openNode(page, "Echo-05", "Setup")).toBe(true);
      const { steps, faults } = await playGuidedSetup(page, "Echo-05");
      expect(faults).toEqual([]);
      expect(steps.at(-1)).toBe("ados_intro");
      await expect(page.getByTestId("setup-guided")).toHaveCount(0);
    });
  }

  for (const name of NODES) {
    test(`${name}: node settings`, async ({ page }) => {
      await openApp(page);
      if (!(await openNode(page, name, "Agent"))) return;
      const nav = page.locator("main nav").filter({ has: page.getByRole("heading", { name: "Agent", exact: true }) });
      const items = nav.locator("button:enabled");
      await settled(page);
      if ((await nav.count()) === 0) {
        // A vehicle without an agent has one page here and no menu.
        expect(await inspect(page, `${name} / Agent`)).toEqual([]);
        return;
      }
      await expect(items.first()).toBeVisible();
      const pages = await items.allInnerTexts();
      const faults: string[] = [];
      for (let i = 0; i < pages.length; i++) {
        const where = `${name} / Agent / ${pages[i].trim()}`;
        const since = Date.now();
        await items.nth(i).click();
        await page.waitForTimeout(250);
        const found = await inspect(page, where);
        await pressTab(page, 40);
        found.push(...(await shiftedAreas(page)).map((area) => `${where}: Tab shifted ${area}`));
        log(where, since, found);
        faults.push(...found);
        // Some rows open another tab of the node instead of a page here.
        if ((await nav.count()) === 0) await openNode(page, name, "Agent");
      }
      expect(faults).toEqual([]);
    });
  }

  test("a settings search opens its page without moving the app", async ({ page }) => {
    await openApp(page);
    await openNode(page, "Alpha-01", "Setup");
    await page.getByRole("combobox", { name: "Search settings" }).fill("crash");
    await expect(page.getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await settled(page);
    await page.waitForTimeout(500);
    expect(await shiftedAreas(page)).toEqual([]);
    await expect(page.getByRole("tab", { name: "Overview", exact: true }).first()).toBeInViewport();
  });
}
