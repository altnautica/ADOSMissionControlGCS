/**
 * Leaving a page with unsaved edits asks once: Stay keeps the edit and the
 * page, Discard leaves without writing, Save writes first and stays when the
 * write fails.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../helpers/intl-wrapper";
import messages from "../../../locales/en.json";
import { UnsavedChangesDialog } from "@/components/fc/shared/UnsavedChangesDialog";
import { guardLeave, useDirtyPanelsStore, type PanelSaveResult } from "@/stores/dirty-panels-store";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const text = messages.panelCommit.unsavedDialog;
const save = vi.fn<() => Promise<PanelSaveResult>>();
const discard = vi.fn();
const leave = vi.fn();

const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });

beforeEach(() => {
  vi.clearAllMocks();
  useDirtyPanelsStore.setState(useDirtyPanelsStore.getInitialState(), true);
  renderWithIntl(<UnsavedChangesDialog />);
});
afterEach(cleanup);

function leaveWithEdits() {
  act(() => {
    useDirtyPanelsStore.getState().register("power", 2, { save, discard });
    guardLeave(leave);
  });
}

describe("unsaved changes", () => {
  it("leaves at once when nothing is unsaved", () => {
    act(() => guardLeave(leave));
    expect(leave).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Stay keeps the page and its edits", async () => {
    leaveWithEdits();
    await press(text.stay);
    expect(leave).not.toHaveBeenCalled();
    expect(discard).not.toHaveBeenCalled();
    expect(useDirtyPanelsStore.getState().panels.get("power")?.count).toBe(2);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Discard drops the edits and leaves without writing", async () => {
    leaveWithEdits();
    await press(text.discard);
    expect(discard).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("Save writes, then leaves", async () => {
    save.mockResolvedValue({ ok: true });
    leaveWithEdits();
    await press(text.save);
    expect(save).toHaveBeenCalledTimes(1);
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("a failed Save stays on the page and says why", async () => {
    save.mockResolvedValue({ ok: false, message: "BATT_LOW_VOLT refused" });
    leaveWithEdits();
    await press(text.save);
    expect(leave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("BATT_LOW_VOLT refused");
    expect(useDirtyPanelsStore.getState().panels.has("power")).toBe(true);
  });
});
