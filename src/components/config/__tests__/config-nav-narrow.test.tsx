/**
 * @license GPL-3.0-only
 *
 * Below md the config nav is a full-width tab strip above the content rather
 * than a fixed 200 px column, and marks the current page.
 */

import { describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { IntlWrapper } from "../../../../tests/helpers/intl-wrapper";
import { ConfigNav } from "../ConfigNav";
import ConfigLayout from "@/app/config/layout";

vi.mock("next/navigation", () => ({ usePathname: () => "/config/theme" }));

describe("ConfigNav at narrow widths", () => {
  it("is a full-width strip below md and the side column from md", () => {
    render(<ConfigNav />, { wrapper: IntlWrapper });
    const nav = screen.getByRole("navigation");
    expect(nav.className).toMatch(/(^| )w-full( |$)/);
    expect(nav.className).toContain("md:w-[200px]");
    expect(nav.className).not.toMatch(/(^| )w-\[200px\]/);
    expect(screen.getByRole("link", { current: "page" }).getAttribute("href")).toBe("/config/theme");
  });

  it("stacks the nav above the content below md", () => {
    const { container } = render(<ConfigLayout><p>body</p></ConfigLayout>, { wrapper: IntlWrapper });
    expect((container.firstChild as HTMLElement).className).toContain("flex-col md:flex-row");
  });
});

describe("ConfigNav search", () => {
  const find = (text: string) =>
    fireEvent.change(screen.getByRole("searchbox", { name: "Search settings" }), { target: { value: text } });

  it("finds a page by a setting on it and names the setting", () => {
    render(<ConfigNav />, { wrapper: IntlWrapper });
    find("units");
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/config"]);
    expect(links[0].textContent).toContain("Units");
  });

  it.each([
    ["expo", "/config/input"],
    ["on-screen", "/config/input"],
    ["spoken", "/config/notifications"],
    ["node parameters", "/config/can"],
    ["flash firmware", "/config/firmware"],
    ["setup steps", "/config/aircraft-setup"],
  ])("finds %s", (query, href) => {
    render(<ConfigNav />, { wrapper: IntlWrapper });
    find(query);
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toContain(href);
  });

  it("offers the update check only where its row is shown", () => {
    render(<ConfigNav />, { wrapper: IntlWrapper });
    find("check for updates");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    cleanup();
    vi.stubGlobal("electronAPI", { isElectron: true, platform: "darwin" });
    render(<ConfigNav />, { wrapper: IntlWrapper });
    find("check for updates");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/config");
    vi.unstubAllGlobals();
  });

  it("says when nothing matches", () => {
    render(<ConfigNav />, { wrapper: IntlWrapper });
    find("zzzz");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByRole("status").textContent).toBe("No matching setting");
  });
});
