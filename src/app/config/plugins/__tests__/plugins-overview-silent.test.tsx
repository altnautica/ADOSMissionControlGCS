/**
 * @license GPL-3.0-only
 *
 * Settings › Extensions over nodes that have not answered: one still being
 * read and one out of reach each say so, and the page never claims that no
 * extension is installed until every node has answered.
 */

import { beforeEach, describe, it, expect, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { render, screen } from "@testing-library/react";

import messages from "../../../../../locales/en.json";

const answers = { lists: {} as Record<string, unknown[]>, reading: [] as string[] };

vi.mock("@/hooks/use-node-plugin-list", () => ({ useLanNodePluginLists: () => ({ ...answers }) }));
vi.mock("@/hooks/use-fleet-nodes", () => ({
  useFleetNodes: () => [
    { deviceId: "d1", name: "Hangar" },
    { deviceId: "d2", name: "Field" },
  ],
}));
vi.mock("@/components/dashboard/drone-plugins/RegistryPluginGrid", () => ({ RegistryPluginGrid: () => null }));

import PluginsIndexPage from "../page";

const words = messages.plugins;
const show = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PluginsIndexPage />
    </NextIntlClientProvider>,
  );

describe("Settings › Extensions · nodes that have not answered", () => {
  beforeEach(() => {
    answers.lists = {};
    answers.reading = [];
  });

  it("says which node is being read and which cannot be reached", () => {
    answers.reading = ["d1"];
    show();
    expect(screen.getByRole("heading", { name: "Hangar" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Field" })).toBeTruthy();
    expect(screen.getAllByText(words.listUnreachable)).toHaveLength(1);
    expect(screen.queryByText(words.emptyTitle, { exact: false })).toBeNull();
  });

  it("says none are installed once every node has answered with none", () => {
    answers.lists = { d1: [], d2: [] };
    show();
    expect(screen.getByText(words.emptyTitle, { exact: false })).toBeTruthy();
    expect(screen.queryByText(words.listUnreachable)).toBeNull();
  });
});
