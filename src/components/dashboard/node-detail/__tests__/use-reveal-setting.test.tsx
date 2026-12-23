/**
 * @module node-detail/use-reveal-setting.test
 * @description A search result focuses the setting itself, not the help button
 * its row shows while the page is still loading.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { expect, it } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { useRevealSetting } from "../agent/use-reveal-setting";

const FOCUS = { key: "mavlink.system_id" };

function Page({ loading }: { loading: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useRevealSetting(ref, FOCUS as never);
  return (
    <div ref={ref}>
      <div data-config-key={FOCUS.key}>
        <button type="button">About this</button>
        {loading ? <span>…</span> : <input aria-label="System ID" />}
      </div>
    </div>
  );
}

it("waits for the control of a loading row", async () => {
  const view = render(<Page loading />);
  expect(document.activeElement).toBe(document.body);
  view.rerender(<Page loading={false} />);
  await waitFor(() => expect(document.activeElement).toBe(view.getByLabelText("System ID")));
});
