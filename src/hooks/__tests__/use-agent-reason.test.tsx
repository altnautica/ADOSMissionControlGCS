/**
 * The agent answers a refused Wi-Fi join with one bare word; the operator reads
 * a sentence. A reason that already is text stays as the node wrote it.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithIntl } from "../../../tests/helpers/intl-wrapper";
import { useAgentReason } from "../use-describe-agent-error";

function Reasons({ of }: { of: string[] }) {
  const reason = useAgentReason();
  return of.map((word) => <p key={word} data-testid="reason">{reason(word)}</p>);
}

describe("useAgentReason", () => {
  it("puts a known word into words and leaves the rest alone", () => {
    renderWithIntl(<Reasons of={["no_station_interface", "Error: Secrets were required.", "some_new_word"]} />);
    expect(screen.getAllByTestId("reason").map((p) => p.textContent)).toEqual([
      "this node has no Wi-Fi adapter to join with.",
      "Error: Secrets were required.",
      "some_new_word",
    ]);
  });
});
