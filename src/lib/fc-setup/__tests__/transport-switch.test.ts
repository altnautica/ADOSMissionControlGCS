/**
 * @license GPL-3.0-only
 *
 * The setup status belongs to one aircraft. When the shown drone changes, the
 * old status goes at once and a late answer from the old drone is dropped, so
 * a setup action never acts on another aircraft's step.
 */

import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const fetchStatus = vi.hoisted(() => vi.fn());
vi.mock("../client", async (orig) => ({ ...(await orig<object>()), fetchSetupStatus: fetchStatus }));

import { useFcSetup } from "../use-fc-setup";

type Transport = NonNullable<Parameters<typeof useFcSetup>[0]>;

const transport = () => ({ openStream: () => () => {} }) as unknown as Transport;
const status = (uid: string) => ({ uid, wizards: [], firmware: null });

describe("useFcSetup on a drone switch", () => {
  it("clears the old aircraft's status and drops its late answer", async () => {
    const a = transport();
    const b = transport();
    const late = Promise.withResolvers<unknown>();
    const fromB = Promise.withResolvers<unknown>();
    let readsOfA = 0;
    fetchStatus.mockImplementation((t: Transport) => {
      if (t === b) return fromB.promise;
      readsOfA += 1;
      return readsOfA === 1 ? Promise.resolve(status("fc-a")) : late.promise;
    });

    const { result, rerender } = renderHook(({ t }) => useFcSetup(t), { initialProps: { t: a } });
    await waitFor(() => expect(result.current.status?.uid).toBe("fc-a"));
    act(() => void result.current.refresh());
    rerender({ t: b });
    expect(result.current.status).toBeNull();

    await act(async () => late.resolve(status("fc-a")));
    expect(result.current.status).toBeNull();
    await act(async () => fromB.resolve(status("fc-b")));
    expect(result.current.status?.uid).toBe("fc-b");
  });
});
