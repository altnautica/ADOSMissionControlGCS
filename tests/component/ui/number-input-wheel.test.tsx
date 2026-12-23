/**
 * Turning the wheel over a focused number field lets go of the field, so the
 * browser scrolls the page instead of stepping the value.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Input } from "@/components/ui/input";

afterEach(cleanup);

describe("Input under the wheel", () => {
  it("drops focus on a number field and still tells the caller", () => {
    const onWheel = vi.fn();
    render(<Input label="Speed" type="number" defaultValue={975} onWheel={onWheel} />);
    const field = screen.getByLabelText("Speed");
    field.focus();
    fireEvent.wheel(field);
    expect(document.activeElement).not.toBe(field);
    expect(onWheel).toHaveBeenCalledTimes(1);
  });

  it("keeps focus on a text field", () => {
    render(<Input label="Name" defaultValue="Alpha" />);
    const field = screen.getByLabelText("Name");
    field.focus();
    fireEvent.wheel(field);
    expect(document.activeElement).toBe(field);
  });
});
