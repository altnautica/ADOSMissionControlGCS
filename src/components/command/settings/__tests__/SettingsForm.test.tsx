/**
 * @module command/settings/SettingsForm.test
 * @description The save model every node settings page shares: a draft is
 * written only by Save, a confirmation covers the whole save, a failed write
 * keeps its draft, and a
 * write that was not read back is not reported as a plain success.
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";

const toast = vi.fn();
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

import { renderSettingsPage } from "../../../../../tests/helpers/settings-form";
import { guardLeave, useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { ConfigNumberField, ConfigSelectField, ConfigTextField } from "../ConfigFields";
import { DraftInput } from "../DraftFields";

/** A is a key that asks before it changes. */
function renderPair(setValue: (key: string, value: string) => Promise<unknown>) {
  renderSettingsPage(
    <>
      <ConfigNumberField configKey="video.wfb.fleet_id" label="A" />
      <ConfigNumberField configKey="mavlink.system_id" label="B" />
    </>,
    { config: { video: { wfb: { fleet_id: 1 } }, mavlink: { system_id: 2 } }, setValue },
  );
}
const edit = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  toast.mockClear();
  useDirtyPanelsStore.setState({ panels: new Map(), pendingLeave: null, saving: false, saveError: null });
});

describe("SettingsForm drafts", () => {
  it("writes nothing until Save, and Discard brings the saved values back", () => {
    const setValue = vi.fn(async () => true);
    renderPair(setValue);
    edit("B", "9");
    expect(screen.getByText("1 change")).toBeTruthy();
    press("Discard");
    expect((screen.getByLabelText("B") as HTMLInputElement).value).toBe("2");
    expect(screen.queryByText("1 change")).toBeNull();
    expect(setValue).not.toHaveBeenCalled();
  });

  it("saves on Enter", async () => {
    const setValue = vi.fn(async () => true);
    renderPair(setValue);
    edit("B", "9");
    fireEvent.keyDown(screen.getByLabelText("B"), { key: "Enter" });
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("mavlink.system_id", "9"));
  });

  it("asks once for the whole save, and a cancel writes no field at all", async () => {
    const setValue = vi.fn(async () => true);
    renderPair(setValue);
    edit("A", "5");
    edit("B", "9");
    press("Save");
    press("Cancel");
    expect(setValue).not.toHaveBeenCalled();
    expect(screen.getByText("2 changes")).toBeTruthy();
    press("Save");
    press("Change fleet ID");
    await waitFor(() => expect(setValue).toHaveBeenCalledTimes(2));
  });

  it("does not save while a value is out of range", () => {
    const setValue = vi.fn(async () => true);
    renderPair(setValue);
    edit("B", "900");
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(screen.getByLabelText("B"), { key: "Enter" });
    expect(setValue).not.toHaveBeenCalled();
  });

  it("keeps the draft of a write that failed and says which one", async () => {
    const setValue = vi.fn(async (key: string) => {
      if (key === "mavlink.system_id") throw new Error("disk full");
      return true;
    });
    renderPair(setValue);
    edit("B", "9");
    press("Save");
    await waitFor(() => expect(toast).toHaveBeenCalledWith("B: Could not save the change", "error"));
    expect((screen.getByLabelText("B") as HTMLInputElement).value).toBe("9");
  });
});

describe("SettingsForm read-back", () => {
  it("does not call a value saved when nothing is there to send it", async () => {
    renderSettingsPage(<DraftInput group="gone" id="gone.name" label="Name" current="one" />);
    edit("Name", "two");
    press("Save");
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Name: Could not save the change", "error"));
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("two");
  });

  it("does not call a value saved when it was not read back", async () => {
    renderPair(vi.fn(async () => false));
    edit("B", "9");
    press("Save");
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining("not read back"), "warning"));
    expect(toast).not.toHaveBeenCalledWith("Saved", "success");
  });

  it("says the same for a list that applies at once", async () => {
    renderSettingsPage(
      <ConfigSelectField configKey="log" label="Level" options={[{ value: "info", label: "Info" }, { value: "debug", label: "Debug" }]} />,
      { config: { log: "info" }, setValue: async () => false },
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Level" }));
    fireEvent.click(screen.getByRole("option", { name: "Debug" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining("not read back"), "warning"));
  });
});

describe("SettingsForm and a value the node could not apply", () => {
  it("drops the draft, names the reason and never says plain Saved", async () => {
    const setValues = vi.fn(async () => ({
      landed: ["mavlink.system_id"], failure: null, notApplied: "ados-crsf did not stop", readBack: true,
    }));
    renderSettingsPage(<ConfigNumberField configKey="mavlink.system_id" label="B" />, {
      config: { mavlink: { system_id: 2 } }, setValues,
    });
    edit("B", "9");
    press("Save");
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Saved, but the node could not apply it: ados-crsf did not stop", "warning"),
    );
    expect(toast).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("1 change")).toBeNull();
  });
});

describe("SettingsForm and leaving the page", () => {
  it("holds a move while a value is unsaved, and saves it on request", async () => {
    const setValue = vi.fn(async () => true);
    renderSettingsPage(<ConfigTextField configKey="name" label="Name" />, { config: { name: "one" }, setValue });
    edit("Name", "two");
    const leave = vi.fn();
    act(() => guardLeave(leave));
    expect(leave).not.toHaveBeenCalled();
    await act(async () => {
      await useDirtyPanelsStore.getState().saveAndLeave();
    });
    expect(setValue).toHaveBeenCalledWith("name", "two");
    expect(leave).toHaveBeenCalledOnce();
  });
});
