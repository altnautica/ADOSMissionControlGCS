/**
 * @license GPL-3.0-only
 *
 * A Setup page that throws stays inside the page area.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FcPanelErrorBoundary } from "../FcPanelErrorBoundary";

function Boom(): never {
  throw new Error("boom");
}

describe("FcPanelErrorBoundary", () => {
  it("shows the fallback in place of the panel and reports the crash", () => {
    const onError = vi.fn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <div>
        <nav>Setup nav</nav>
        <FcPanelErrorBoundary message="Panel failed" retryLabel="Try again" onError={onError}>
          <Boom />
        </FcPanelErrorBoundary>
      </div>,
    );
    expect(screen.getByText("Setup nav")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Panel failed");
    expect(onError).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Try again"));
    expect(screen.getByRole("alert")).toBeTruthy();
    vi.restoreAllMocks();
  });
});
