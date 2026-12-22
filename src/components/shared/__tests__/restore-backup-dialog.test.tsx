/**
 * Choosing a backup file restores nothing until the operator confirms, a
 * failure is reported without a reload, and the reload is the operator's call.
 *
 * @license GPL-3.0-only
 */

import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const importBackup = vi.hoisted(() => vi.fn());
vi.mock("@/lib/backup/importer", () => ({ importBackup }));

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { RestoreBackupDialog } from "../RestoreBackupDialog";

const FILE = new File(["{}"], "backup.json");
const EMPTY = { storesRestored: 0, recordsMerged: 0, recordingsRestored: 0, nodesRestored: 0, errors: [] };

function open() {
  const onReload = vi.fn();
  renderWithIntl(<RestoreBackupDialog file={FILE} onClose={() => {}} onReload={onReload} />);
  return onReload;
}
const confirm = () => fireEvent.click(screen.getByRole("button", { name: "Restore" }));

afterEach(() => {
  cleanup();
  importBackup.mockReset();
});

describe("RestoreBackupDialog", () => {
  it("restores only after the confirmation and reloads only when asked", async () => {
    importBackup.mockResolvedValue({ ...EMPTY, storesRestored: 3, recordsMerged: 12 });
    const onReload = open();
    expect(screen.getByText("backup.json")).toBeInTheDocument();
    expect(importBackup).not.toHaveBeenCalled();
    confirm();
    const reload = await screen.findByRole("button", { name: /reload/i });
    expect(onReload).not.toHaveBeenCalled();
    fireEvent.click(reload);
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it("names the failure and offers no reload when nothing was restored", async () => {
    importBackup.mockRejectedValue(new Error("Not a backup file"));
    open();
    confirm();
    expect(await screen.findByText("Not a backup file")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reload/i })).toBeNull();
  });
});
