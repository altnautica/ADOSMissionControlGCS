/**
 * @license GPL-3.0-only
 *
 * The setting being edited stays beside the list while the list is read again
 * and after a save, and gives way once it is gone or searched away.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { IntlWrapper } from "../../../../../tests/helpers/intl-wrapper";
import { SettingsBrowser, type BrowsedSetting } from "../SettingsBrowser";

const setting = (name: string, changed = false): BrowsedSetting => ({ name, value: "1", changed });
const LIST = [setting("alpha"), setting("beta"), setting("gamma")];
const browser = (settings: readonly BrowsedSetting[]) => (
  <IntlWrapper><SettingsBrowser settings={settings} loading={settings.length === 0} detail={(name) => <input aria-label={`edit ${name}`} />} /></IntlWrapper>
);
const editing = () => screen.queryByRole("textbox", { name: /^edit / })?.getAttribute("aria-label");

/** Beta is found by a search and edited; the search is cleared again. */
function editBeta() {
  const view = render(browser(LIST));
  const search = screen.getByRole("textbox", { name: "Search settings" });
  fireEvent.change(search, { target: { value: "beta" } });
  fireEvent.focus(screen.getByRole("textbox", { name: "edit beta" }));
  fireEvent.change(search, { target: { value: "" } });
  return { ...view, search };
}

afterEach(cleanup);

describe("the setting being edited", () => {
  it("stays while the list is read again", () => {
    const { rerender } = editBeta();
    rerender(browser([]));
    expect(editing()).toBe("edit beta");
    rerender(browser(LIST));
    expect(editing()).toBe("edit beta");
  });

  it("stays when a save leaves nothing changed", () => {
    const { rerender } = editBeta();
    fireEvent.click(screen.getByRole("switch"));
    rerender(browser([setting("alpha"), setting("beta", true), setting("gamma")]));
    rerender(browser(LIST));
    expect(editing()).toBe("edit beta");
  });

  it("gives way when the vehicle no longer has it, or a search leaves it out", () => {
    const { rerender, search } = editBeta();
    fireEvent.change(search, { target: { value: "gam" } });
    expect(editing()).toBe("edit gamma");
    fireEvent.change(search, { target: { value: "" } });
    rerender(browser([setting("alpha"), setting("gamma")]));
    expect(editing()).toBe("edit alpha");
  });
});
