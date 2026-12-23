/**
 * Choosing a backup file restores nothing until the operator confirms. A clean
 * restore reloads at once and is announced by the app that starts then; a
 * partial one shows its errors and can only go on to the reload; a failure is
 * reported without one.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const importBackup = vi.hoisted(() => vi.fn());
vi.mock("@/lib/backup/importer", () => ({ importBackup }));

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { BackupRestoredNotice } from "@/components/layout/BackupRestoredNotice";
import { ToastProvider } from "@/components/ui/toast";
import { RestoreBackupDialog } from "../RestoreBackupDialog";

const FILE = new File(["{}"], "backup.json");
const EMPTY = { storesRestored: 0, recordsMerged: 0, recordingsRestored: 0, nodesRestored: 0, changed: false, errors: [] };

function open() {
  const onReload = vi.fn();
  const onClose = vi.fn();
  renderWithIntl(<RestoreBackupDialog file={FILE} onClose={onClose} onReload={onReload} />);
  return { onReload, onClose };
}
const confirm = () => fireEvent.click(screen.getByRole("button", { name: "Restore" }));
const startApp = () => renderWithIntl(<ToastProvider><BackupRestoredNotice /></ToastProvider>);

afterEach(() => {
  cleanup();
  importBackup.mockReset();
  sessionStorage.clear();
});

describe("RestoreBackupDialog", () => {
  it("restores only after the confirmation, reloads, and is announced once", async () => {
    importBackup.mockResolvedValue({ ...EMPTY, storesRestored: 3, recordsMerged: 12, changed: true });
    const { onReload } = open();
    expect(screen.getByText("backup.json")).toBeInTheDocument();
    expect(importBackup).not.toHaveBeenCalled();
    confirm();
    await waitFor(() => expect(onReload).toHaveBeenCalledTimes(1));

    cleanup();
    startApp();
    expect(await screen.findByText("Backup restored")).toBeInTheDocument();
    cleanup();
    startApp();
    await act(async () => {});
    expect(screen.queryByText("Backup restored")).toBeNull();
  });

  it("shows what a partial restore missed, with the reload as the only way on", async () => {
    importBackup.mockResolvedValue({ ...EMPTY, storesRestored: 3, changed: true, errors: ["Failed to restore settings.json"] });
    const { onReload, onClose } = open();
    confirm();
    expect(await screen.findByText("Failed to restore settings.json")).toBeInTheDocument();
    expect(onReload).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /reload/i }));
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
