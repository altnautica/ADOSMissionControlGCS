/**
 * @module hardware/relay-card-fragments.test
 * @description A relay whose forwarded-fragment count was not measured
 * renders "—", never a fabricated 0.
 * @license GPL-3.0-only
 */

import { afterEach, describe, it, expect } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl as render } from "../../../../tests/helpers/intl-wrapper";

import { RelayCard } from "../RelayCard";

afterEach(cleanup);

describe("RelayCard fragments", () => {
  it("renders — when fragments is null", () => {
    render(<RelayCard relay={{ mac: "aa:bb:cc:00:11:04", last_seen_ms: 0, fragments: null }} />);
    expect(screen.getByText(/— fragments/)).toBeDefined();
  });

  it("renders the measured count", () => {
    render(<RelayCard relay={{ mac: "aa:bb:cc:00:11:02", last_seen_ms: 0, fragments: 42 }} />);
    expect(screen.getByText(/42 fragments/)).toBeDefined();
  });
});
