/**
 * @description The transition drawing states the vehicle's own time limit, and
 * that there is none where the limit is off.
 * @license GPL-3.0-only
 */
import { afterEach, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { TransitionVisual } from "../TransitionVisual";

afterEach(cleanup);

it.each([
  [{ Q_TRANS_FAIL: 0 }, "Time limit none"],
  [{ Q_TRANS_FAIL: 15 }, "Time limit 15.0 s"],
  [{ VT_TRANS_TIMEOUT: 30 }, "Time limit 30.0 s"],
])("reads %o as %s", (held, text) => {
  renderWithIntl(<TransitionVisual values={new Map(Object.entries(held))} dirty={new Set()} set={() => {}} />);
  expect(screen.getByText(text)).toBeInTheDocument();
});
