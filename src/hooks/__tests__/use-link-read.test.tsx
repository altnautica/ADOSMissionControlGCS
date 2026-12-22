/**
 * Pages that read a block of their own over one link: the page opened next
 * waits for the one before, and a page closed while waiting never reads.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { selectTestProtocol } from "../../../tests/helpers/selected-drone";
import { useLinkRead } from "../use-link-read";

function Page({ id, log, step }: { id: string; log: string[]; step: () => Promise<void> }) {
  useLinkRead(async () => {
    log.push(`${id} start`);
    await step();
    log.push(`${id} end`);
  });
  return null;
}

afterEach(() => {
  cleanup();
  selectTestProtocol(null);
});

describe("useLinkRead across a page switch", () => {
  it("never interleaves two pages' reads", async () => {
    selectTestProtocol({ isConnected: true });
    const log: string[] = [];
    const servos = Promise.withResolvers<void>();
    const { rerender } = render(<Page key="servos" id="servos" log={log} step={() => servos.promise} />);
    await act(async () => {});
    rerender(<Page key="mixer" id="mixer" log={log} step={async () => {}} />);
    await act(async () => {});
    expect(log).toEqual(["servos start"]);

    await act(async () => { servos.resolve(); });
    expect(log).toEqual(["servos start", "servos end", "mixer start", "mixer end"]);
  });

  it("skips a page that closed before its turn", async () => {
    selectTestProtocol({ isConnected: true });
    const log: string[] = [];
    const first = Promise.withResolvers<void>();
    const { rerender } = render(<Page key="a" id="a" log={log} step={() => first.promise} />);
    await act(async () => {});
    rerender(<Page key="b" id="b" log={log} step={async () => {}} />);
    rerender(<Page key="c" id="c" log={log} step={async () => {}} />);
    await act(async () => { first.resolve(); });
    expect(log).toEqual(["a start", "a end", "c start", "c end"]);
  });
});
