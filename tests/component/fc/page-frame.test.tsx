/**
 * The frame every configuration page sits in: when it warns about an armed
 * vehicle, how its cards are packed, and which fields it folds away.
 *
 * @license GPL-3.0-only
 */

import { renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IntlWrapper, renderWithIntl } from "../../helpers/intl-wrapper";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { usePageFields } from "@/components/fc/workbench/use-page-fields";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { useDroneStore } from "@/stores/drone-store";

const ARMED = /vehicle is armed/i;

describe("the armed notice", () => {
  const before = useDroneStore.getState();
  beforeEach(() => useDroneStore.setState({ armState: "armed", connectionState: "connected" }));
  afterEach(() => useDroneStore.setState({ armState: before.armState, connectionState: before.connectionState }));

  it("stands on a page that writes, not on one that only shows", () => {
    const { unmount } = renderWithIntl(<FcPage id="frame" title="Frame">x</FcPage>);
    expect(screen.getByText(ARMED)).toBeInTheDocument();
    unmount();
    renderWithIntl(<FcPage id="health" title="Health" readsOnly>x</FcPage>);
    expect(screen.queryByText(ARMED)).toBeNull();
  });
});

describe("cards", () => {
  it("leave no gap for one that is not there", () => {
    const { container } = renderWithIntl(<FcGroups count={2}>{false}<p>one</p>{null}<p>two</p></FcGroups>);
    expect([...container.firstElementChild!.children].map((c) => c.textContent)).toEqual(["one", "two"]);
  });
});

describe("folding", () => {
  it("follows the metadata unless the page says otherwise", () => {
    const meta = { name: "FFT_ENABLE", humanName: "Enable", description: "", advanced: true } as ParamMetadata;
    const { result } = renderHook(() => usePageFields(new Map([["FFT_ENABLE", meta]])), { wrapper: IntlWrapper });
    expect(result.current({ param: "FFT_ENABLE" }, 1).advanced).toBe(true);
    expect(result.current({ param: "FFT_ENABLE", advanced: false }, 1).advanced).toBe(false);
  });
});
