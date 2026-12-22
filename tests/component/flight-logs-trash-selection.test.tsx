/**
 * A live flight is never deleted for good: switching to the trash drops the
 * selection, bulk actions leave rows a filter hides alone, and the store keeps
 * any record that is not in the trash.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import messages from "../../locales/en.json";
import { renderWithIntl } from "../helpers/intl-wrapper";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/flight-logs",
}));

import FlightHistoryPage from "@/app/flight-logs/page";
import { HistoryBulkActions } from "@/components/history/HistoryBulkActions";
import { ToastProvider } from "@/components/ui/toast";
import { useHistoryStore } from "@/stores/history-store";
import type { FlightRecord } from "@/lib/types";

const text = messages.history;

function flight(id: string, extra: Partial<FlightRecord> = {}): FlightRecord {
  return {
    id,
    droneId: "d1",
    droneName: id,
    date: 0,
    startTime: 0,
    endTime: 0,
    duration: 0,
    distance: 0,
    maxAlt: 0,
    maxSpeed: 0,
    waypointCount: 0,
    status: "completed",
    updatedAt: 0,
    ...extra,
  };
}

const ids = () => useHistoryStore.getState().records.map((r) => r.id);

beforeEach(() => {
  useHistoryStore.setState({
    records: [flight("live"), flight("other"), flight("binned", { deleted: true })],
    persistToIDB: async () => {},
  });
});
afterEach(cleanup);

describe("flight logs page", () => {
  it.each(["key", "button"])("drops a live selection when the trash is opened by %s", (how) => {
    renderWithIntl(<ToastProvider><FlightHistoryPage /></ToastProvider>);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select live" }));
    expect(screen.getByText("1 selected")).toBeInTheDocument();

    if (how === "key") fireEvent.keyDown(document.body, { key: "t" });
    else fireEvent.click(screen.getByRole("button", { name: "Trash (1)" }));

    expect(screen.getByRole("checkbox", { name: "Select binned" })).not.toBeChecked();
    expect(screen.queryByRole("button", { name: text.deletePermanently })).toBeNull();
    expect(ids()).toEqual(["live", "other", "binned"]);
  });
});

describe("bulk actions", () => {
  it("counts and deletes only the selected rows the table shows", () => {
    const binned = flight("binned", { deleted: true });
    const hidden = flight("hidden", { deleted: true });
    useHistoryStore.setState({ records: [flight("live"), binned, hidden] });
    renderWithIntl(
      <HistoryBulkActions
        records={[binned]}
        selectedIds={new Set(["live", "binned", "hidden"])}
        onClearSelection={() => {}}
        onSelect={() => {}}
        trashMode
      />,
    );
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: text.deletePermanently }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: text.deletePermanently }));
    expect(ids()).toEqual(["live", "hidden"]);
  });
});

describe("permanentlyDelete", () => {
  it("keeps a record that is not in the trash", () => {
    act(() => {
      useHistoryStore.getState().permanentlyDelete("live");
      useHistoryStore.getState().permanentlyDelete("binned");
    });
    expect(ids()).toEqual(["live", "other"]);
  });
});
