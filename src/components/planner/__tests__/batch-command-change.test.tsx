/**
 * @license GPL-3.0-only
 * A batch command change starts the new command with clean parameters, and a
 * waypoint already on that command keeps its own.
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";

import { BatchEditor } from "@/components/planner/BatchEditor";
import { useMissionStore } from "@/stores/mission-store";
import { usePlannerStore } from "@/stores/planner-store";
import type { Waypoint } from "@/lib/types";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";

afterEach(cleanup);

function setCommand(waypoints: Waypoint[], label: string): Waypoint[] {
  useMissionStore.setState({ waypoints });
  usePlannerStore.setState({ defaultAcceptRadius: 3 });
  renderWithIntl(<BatchEditor selectedIds={waypoints.map((w) => w.id)} onClearSelection={() => {}} />);
  fireEvent.click(screen.getByRole("combobox", { name: "Command" }));
  fireEvent.click(screen.getByRole("option", { name: label }));
  const set = screen.getAllByRole("button", { name: "Set" }).find((b) => !b.hasAttribute("disabled"));
  fireEvent.click(set!);
  return useMissionStore.getState().waypoints;
}

describe("BatchEditor command change", () => {
  it("drops a timed loiter's hold and parameters when it becomes a waypoint", () => {
    const [a, b] = setCommand(
      [
        { id: "a", lat: 1, lon: 1, alt: 30, command: "LOITER_TIME", holdTime: 30, param1: 30, param3: 50 },
        { id: "b", lat: 1.001, lon: 1, alt: 40, command: "LOITER_TIME", holdTime: 30, param2: 7 },
      ],
      "Waypoint",
    );
    for (const wp of [a, b]) {
      expect(wp).toMatchObject({ command: "WAYPOINT", param1: 3 });
      expect(wp.holdTime).toBeUndefined();
      expect(wp.param2).toBeUndefined();
      expect(wp.param3).toBeUndefined();
    }
    expect([a.alt, b.alt]).toEqual([30, 40]);
  });

  it("keeps the hold of a waypoint that already is a timed loiter", () => {
    const [a, b] = setCommand(
      [
        { id: "a", lat: 1, lon: 1, alt: 30, command: "LOITER_TIME", holdTime: 30 },
        { id: "b", lat: 1.001, lon: 1, alt: 30, command: "WAYPOINT", param1: 5 },
      ],
      "Loiter (time)",
    );
    expect(a).toMatchObject({ command: "LOITER_TIME", holdTime: 30 });
    expect(b.command).toBe("LOITER_TIME");
    expect(b.param1).toBeUndefined();
  });
});
