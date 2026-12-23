/**
 * An operator whose settings could not be read is told so and can try again;
 * the notice goes once a read works.
 *
 * @license GPL-3.0-only
 */

import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../helpers/intl-wrapper";
import messages from "../../locales/en.json";
import { SettingsReadBanner } from "@/components/layout/SettingsReadBanner";
import { useSettingsStore } from "@/stores/settings-store";

const text = messages.common.settingsReadBanner;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("stays through a failed retry and goes after a good one", async () => {
  useSettingsStore.setState({ _readFailed: true });
  const rehydrate = vi.spyOn(useSettingsStore.persist, "rehydrate").mockResolvedValueOnce(undefined);
  renderWithIntl(<SettingsReadBanner />);
  const retry = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: text.tryAgain })); });

  await retry();
  expect(rehydrate).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("alert")).toHaveTextContent(text.message);

  await retry();
  expect(screen.queryByRole("alert")).toBeNull();
});
