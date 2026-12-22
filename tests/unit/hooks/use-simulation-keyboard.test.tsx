/**
 * Simulate's single-key shortcuts leave a focused control, a text field, a
 * browser chord and an open dialog alone.
 *
 * @license GPL-3.0-only
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSimulationKeyboard } from "@/hooks/use-simulation-keyboard";
import { useSimulationStore } from "@/stores/simulation-store";

function Page({ dialog = false }: { dialog?: boolean }) {
  useSimulationKeyboard(true);
  return (
    <>
      <button type="button">Edit plan</button>
      <input aria-label="Search" />
      {dialog && <div role="dialog" aria-modal="true">Confirm</div>}
    </>
  );
}

// Playback itself needs the 3D clock; only the request to play matters here.
const play = vi.fn();

beforeEach(() => {
  play.mockReset();
  useSimulationStore.getState().reset();
  useSimulationStore.setState({ totalDuration: 60, cameraMode: "free", play });
});
afterEach(cleanup);

describe("simulate shortcuts", () => {
  it("play on Space from the page, not from a focused button or field", () => {
    render(<Page />);
    fireEvent.keyDown(screen.getByRole("button"), { key: " " });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: " " });
    expect(play).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: " " });
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("ignore browser chords", () => {
    render(<Page />);
    fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });
    expect(useSimulationStore.getState().cameraMode).toBe("free");
    fireEvent.keyDown(document.body, { key: "f" });
    expect(useSimulationStore.getState().cameraMode).toBe("follow");
  });

  it("do nothing behind a dialog", () => {
    render(<Page dialog />);
    fireEvent.keyDown(document.body, { key: " " });
    expect(play).not.toHaveBeenCalled();
  });
});
