/**
 * @license GPL-3.0-only
 *
 * While it is unknown which key the flight controller holds, no control may
 * replace the key: the browser keeps the only copies that can settle it.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { IntlWrapper } from "../../../../../../tests/helpers/intl-wrapper";
import type { DroneSigningState } from "@/stores/signing-store";
import { SigningEnabledSection } from "../SigningEnabledSection";

const noop = () => {};

function mount(enrollmentState: DroneSigningState["enrollmentState"]) {
  const state: DroneSigningState = {
    droneId: "d1",
    capability: null,
    capabilityPolledAt: null,
    keyId: "aaaa",
    enrolledAt: new Date(Date.now() - 400 * 86_400_000).toISOString(),
    previousKeyId: "bbbb",
    hasBrowserKey: true,
    enrollmentState,
  };
  render(
    <IntlWrapper>
      <SigningEnabledSection
        droneId="d1"
        state={state}
        busy={false}
        error={null}
        onRotate={noop}
        onDisable={noop}
        onSettleNewKey={noop}
        onSettleDisable={noop}
        onExport={noop}
        nodeHoldsKey={null}
      />
    </IntlWrapper>,
  );
}

const disabled = (name: string) => screen.getByRole("button", { name }).hasAttribute("disabled");

afterEach(cleanup);

describe("an old signing key", () => {
  it("offers a new key once the flight controller's key is known", () => {
    mount("enrolled");
    expect(disabled("Rotate now")).toBe(false);
    expect(disabled("Export key")).toBe(false);
  });

  it.each(["unconfirmed", "disable_unconfirmed"] as const)("offers no replacement while %s", (state) => {
    mount(state);
    expect(disabled("Rotate now")).toBe(true);
    expect(disabled("Rotate key")).toBe(true);
    expect(disabled("Export key")).toBe(true);
  });
});
