/**
 * Library rows are plain buttons reachable from the keyboard, menus stay
 * inside the window, and deleting a folder that holds plans asks first.
 *
 * @license GPL-3.0-only
 */

import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PlanTree } from "@/components/library/PlanTree";
import { ContextMenu, ContextMenuItem } from "@/components/ui/context-menu";
import { usePlanLibraryStore } from "@/stores/plan-library-store";
import type { PlanFolder, SavedPlan } from "@/lib/types";
import { renderWithIntl } from "../../helpers/intl-wrapper";

const FOLDER: PlanFolder = { id: "f1", name: "Survey runs", parentId: null, createdAt: 0, order: 0 };
const PLAN: SavedPlan = {
  id: "p1", name: "North field", folderId: "f1", waypoints: [], metadata: {}, frame: "relative", createdAt: 0, updatedAt: 0,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderTree(onSelect = vi.fn(), onSave = vi.fn()) {
  usePlanLibraryStore.setState({ plans: [PLAN], folders: [FOLDER], expandedFolders: ["f1"] });
  renderWithIntl(
    <PlanTree plans={[PLAN]} folders={[FOLDER]} activePlanId="p1" isDirty onSelect={onSelect} onSave={onSave} />,
  );
  return { onSelect, onSave };
}

describe("plan rows", () => {
  it("offers select, save and the menu as separate buttons, none inside another", () => {
    const { onSelect, onSave } = renderTree();
    const save = screen.getByRole("button", { name: "Save plan" });
    const more = screen.getByRole("button", { name: "More actions for North field" });
    for (const button of [save, more]) {
      expect(button.tagName).toBe("BUTTON");
      expect(button.parentElement?.closest("button")).toBeNull();
    }
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(more);
    expect(screen.getByRole("menu", { name: "North field" })).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("asks before deleting a folder with plans, and keeps the plans", () => {
    renderTree();
    fireEvent.click(screen.getByRole("button", { name: "More actions for Survey runs" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(usePlanLibraryStore.getState().folders).toHaveLength(1);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    expect(usePlanLibraryStore.getState().folders).toHaveLength(0);
    expect(usePlanLibraryStore.getState().plans[0]).toMatchObject({ id: "p1", folderId: null });
  });
});

describe("ContextMenu", () => {
  it("opens inside the window and moves between items with the arrow keys", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(300);
    renderWithIntl(
      <ContextMenu x={window.innerWidth - 5} y={window.innerHeight - 5} onClose={() => {}} ariaLabel="Row">
        <ContextMenuItem label="First" onSelect={() => {}} />
        <ContextMenuItem label="Second" onSelect={() => {}} />
      </ContextMenu>,
    );
    const menu = screen.getByRole("menu");
    expect(parseFloat(menu.style.left)).toBe(window.innerWidth - 208);
    expect(parseFloat(menu.style.top)).toBe(window.innerHeight - 308);
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "First" }));
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Second" }));
  });
});
