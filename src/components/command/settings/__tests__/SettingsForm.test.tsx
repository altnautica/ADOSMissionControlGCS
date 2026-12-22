/**
 * @module command/settings/SettingsForm.test
 * @description The save model every node settings page shares: a draft is
 * written only by Save, a confirmation covers the whole save, a failed write
 * keeps its draft, a pair the node accepts in one order only still lands, and a
 * write that was not read back is not reported as a plain success.
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";

const toast = vi.fn();
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

import { renderSettingsPage } from "../../../../../tests/helpers/settings-form";
import { guardLeave, useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { ConfigIntField, ConfigSelectField, ConfigTextField } from "../ConfigFields";

const CONFIRM = { title: "Change A?", message: "A is risky.", confirmLabel: "Change A" };

function renderPair(setValue: (key: string, value: string) => Promise<unknown>) {
  renderSettingsPage(
    <>
      <ConfigIntField configKey="pair.a" label="A" min={0} max={100} confirm={CONFIRM} />
      <ConfigIntField configKey="pair.b" label="B" min={0} max={100} />
    </>,
    { config: { pair: { a: 1, b: 2 } }, setValue },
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
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("pair.b", "9"));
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
    press("Change A");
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
      if (key === "pair.b") throw new Error("disk full");
      return true;
    });
    renderPair(setValue);
    edit("B", "9");
    press("Save");
    await waitFor(() => expect(toast).toHaveBeenCalledWith("B: Could not save the change", "error"));
    expect((screen.getByLabelText("B") as HTMLInputElement).value).toBe("9");
  });

  it("lands a pair the node accepts in only one order", async () => {
    // The node's rule: A stays below B. Raising both must write B first.
    const node = { a: 1, b: 2 };
    const setValue = vi.fn(async (key: string, value: string) => {
      const next = { ...node, [key.slice(-1)]: Number(value) };
      if (next.a >= next.b) throw new Error("a must be less than b");
      Object.assign(node, next);
      return true;
    });
    renderPair(setValue);
    edit("A", "50");
    edit("B", "60");
    press("Save");
    press("Change A");
    await waitFor(() => expect(node).toEqual({ a: 50, b: 60 }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Saved", "success"));
  });
});

describe("SettingsForm read-back", () => {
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
