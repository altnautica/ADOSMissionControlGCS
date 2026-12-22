/**
 * Strings load in groups: the shell's come with the app, a screen's own come
 * before it renders, a screen that did not ask for its group still gets it,
 * and a language change carries every group in use along.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { useTranslations } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../../locales/en.json";
import de from "../../../../locales/de.json";
import type * as SettingsStore from "@/stores/settings-store";

function Text({ ns, k }: { ns: string; k: string }) {
  const t = useTranslations(ns);
  return <p>{t(k)}</p>;
}

/** The provider keeps what it loaded at module level, so each test starts over. */
async function fresh() {
  vi.resetModules();
  const [{ LocaleProvider }, { LocaleGroup, withLocale }, messages, settings] = await Promise.all([
    import("../LocaleProvider"),
    import("../LocaleGroup"),
    import("@/lib/i18n/messages"),
    import("@/stores/settings-store") as Promise<typeof SettingsStore>,
  ]);
  return { LocaleProvider, LocaleGroup, withLocale, messages, settings: settings.useSettingsStore };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("message groups", () => {
  it("start with the shell and load a screen's group before it renders", async () => {
    const { LocaleProvider, withLocale, messages } = await fresh();
    expect(messages.hasLocaleGroups(["shell"])).toBe(true);
    expect(messages.hasLocaleGroups(["logs"])).toBe(false);

    const Screen = await withLocale(["logs"], async () => Text)();
    render(
      <LocaleProvider>
        <Screen ns="history" k="title" />
      </LocaleProvider>,
    );
    expect(screen.getByText(en.history.title)).toBeTruthy();
  });

  it("hold a route back until its group is there", async () => {
    const { LocaleProvider, LocaleGroup } = await fresh();
    await act(async () => {
      render(
        <LocaleProvider>
          <LocaleGroup groups={["logs"]}>
            <Text ns="history" k="title" />
          </LocaleGroup>
        </LocaleProvider>,
      );
    });
    await waitFor(() => expect(screen.getByText(en.history.title)).toBeTruthy());
  });

  it("load for a screen that did not ask, which shows no raw key meanwhile", async () => {
    const { LocaleProvider } = await fresh();
    const view = render(
      <LocaleProvider>
        <Text ns="history" k="title" />
      </LocaleProvider>,
    );
    expect(view.container.textContent).toBe("");
    await waitFor(() => expect(screen.getByText(en.history.title)).toBeTruthy());
  });

  it("follow a language change, and fall back to English for an unknown one", async () => {
    const { LocaleProvider, messages, settings } = await fresh();
    await messages.loadLocaleGroups(["logs"]);
    render(
      <LocaleProvider>
        <Text ns="history" k="title" />
      </LocaleProvider>,
    );
    act(() => settings.setState({ locale: "de" }));
    await waitFor(() => expect(screen.getByText(de.history.title)).toBeTruthy());

    vi.spyOn(console, "warn").mockImplementation(() => {});
    await act(() => messages.setMessagesLocale("xx"));
    expect(screen.getByText(en.history.title)).toBeTruthy();
  });
});
