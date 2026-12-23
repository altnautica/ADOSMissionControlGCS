/**
 * @description Frame geometry is locked while the vehicle may be armed: its
 * card says so once, however many fields it has, and only where one is locked.
 * @license GPL-3.0-only
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ArmedFields, useLockReasonId } from "../ArmedFields";
import type { PageField } from "../use-page-fields";

vi.mock("@/hooks/use-armed-lock", () => ({ useArmedLock: () => ({ isHardBlocked: true, hardBlockMessage: "Disarm first" }) }));

const fields = (...params: string[]) => params.map((param) => ({ param }) as PageField);
const Control = () => <input aria-describedby={useLockReasonId()} />;

afterEach(cleanup);

describe("ArmedFields", () => {
  it("says once why the fields are locked, and links them to it", () => {
    render(<ArmedFields fields={fields("CA_AIRFRAME", "CA_ROTOR_COUNT")}><Control /><Control /></ArmedFields>);
    expect(screen.getAllByText("Disarm first")).toHaveLength(1);
    for (const input of screen.getAllByRole("textbox")) expect(input).toHaveAccessibleDescription("Disarm first");
  });

  it("stays silent on a card with nothing locked", () => {
    render(<ArmedFields fields={fields("MPC_XY_VEL_MAX")}><Control /></ArmedFields>);
    expect(screen.queryByText("Disarm first")).toBeNull();
  });
});
