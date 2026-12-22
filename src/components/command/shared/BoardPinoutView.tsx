"use client";

/**
 * @module BoardPinoutView
 * @description Renders a pinout table for the connected flight controller showing
 * output assignments, timer groups, and protocol support.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Cpu, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useDroneManager } from "@/stores/drone-manager";
import { useBoardId } from "@/hooks/use-board-id";
import { detectBoardProfile, type BoardProfile } from "@/lib/board-profiles";

/** 6-color palette for distinguishing timer groups visually. */
const GROUP_COLORS = [
  { bg: "bg-[var(--node-swatch-blue)]/10", border: "border-[var(--node-swatch-blue)]/30", text: "text-[var(--node-swatch-blue)]" },
  { bg: "bg-[var(--node-swatch-green)]/10", border: "border-[var(--node-swatch-green)]/30", text: "text-[var(--node-swatch-green)]" },
  { bg: "bg-[var(--node-swatch-orange)]/10", border: "border-[var(--node-swatch-orange)]/30", text: "text-[var(--node-swatch-orange)]" },
  { bg: "bg-[var(--node-swatch-purple)]/10", border: "border-[var(--node-swatch-purple)]/30", text: "text-[var(--node-swatch-purple)]" },
  { bg: "bg-[var(--node-swatch-pink)]/10", border: "border-[var(--node-swatch-pink)]/30", text: "text-[var(--node-swatch-pink)]" },
  { bg: "bg-[var(--node-swatch-cyan)]/10", border: "border-[var(--node-swatch-cyan)]/30", text: "text-[var(--node-swatch-cyan)]" },
];

interface OutputRow {
  output: number;
  groupIndex: number;
  protocol: string;
  notes?: string;
}

function buildRows(profile: BoardProfile): OutputRow[] {
  const rows: OutputRow[] = [];
  for (let outputNum = 1; outputNum <= profile.outputCount; outputNum++) {
    let groupIndex = -1;
    for (let g = 0; g < profile.timerGroups.length; g++) {
      if (profile.timerGroups[g].includes(outputNum)) {
        groupIndex = g;
        break;
      }
    }
    rows.push({
      output: outputNum,
      groupIndex,
      protocol: groupIndex >= 0 ? profile.protocols[groupIndex] ?? "?" : "?",
      notes: profile.outputNotes[outputNum],
    });
  }
  return rows;
}

export function BoardPinoutView() {
  const tq = useTranslations("command.boardPinoutView");
  const drone = useDroneManager((s) => {
    const id = s.selectedDroneId;
    return id ? s.drones.get(id) : null;
  });
  // null while the selected drone's AUTOPILOT_VERSION is pending, so a drone
  // switch never shows the previous drone's timer table under the new drone.
  const boardId = useBoardId(drone?.protocol);

  const profile = useMemo(() => {
    if (boardId === null) return null;
    return detectBoardProfile(boardId);
  }, [boardId]);

  const rows = useMemo(() => (profile ? buildRows(profile) : []), [profile]);

  if (!drone) {
    return null;
  }

  if (boardId === null) return <Card title={tq("boardPinout")} icon={Cpu} state="empty" emptyText={tq("waiting")} />;

  if (!profile || profile.name === "Unknown Board") {
    return (
      <Card
        title={tq("boardPinout")}
        icon={Cpu}
        state="empty"
        emptyText={`${tq("unknownBoardID")} ${boardId}. ${tq("notInDatabase")}`}
      />
    );
  }

  return (
    <Card
      title={tq("boardPinout")}
      icon={Cpu}
      trailing={<span className="font-mono text-2xs text-text-tertiary">{tq("boardId", { id: boardId })}</span>}
      bodyClassName="gap-2"
    >
      <div>
        <p className="text-ui font-medium text-text-primary">{profile.name}</p>
        <p className="text-2xs text-text-tertiary">
          {profile.vendor} ·{" "}
          {tq("summary", { outputs: profile.outputCount, groups: profile.timerGroups.length })}
        </p>
      </div>

      {/* Warning if no timer data */}
      {!profile.hasTimerData && (
        <div className="flex items-start gap-2 rounded-md bg-status-warning/10 px-2.5 py-1.5">
          <AlertTriangle size={12} className="text-status-warning shrink-0 mt-0.5" />
          <p className="text-2xs text-status-warning">
            {tq("timerGroupDataNotAvailable")}
          </p>
        </div>
      )}

      {/* Outputs table */}
      {rows.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border-default text-2xs text-text-tertiary">
                <th className="text-left py-1.5 pr-3 font-medium">{tq("output")}</th>
                <th className="text-left py-1.5 pr-3 font-medium">{tq("timerGroup")}</th>
                <th className="text-left py-1.5 pr-3 font-medium">{tq("protocol")}</th>
                <th className="text-left py-1.5 font-medium">{tq("notes")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const color = row.groupIndex >= 0
                  ? GROUP_COLORS[row.groupIndex % GROUP_COLORS.length]
                  : null;
                return (
                  <tr key={row.output} className="border-b border-border-default last:border-b-0">
                    <td className="py-1.5 pr-3 font-mono text-text-primary">
                      {row.output}
                    </td>
                    <td className="py-1.5 pr-3">
                      {row.groupIndex >= 0 && color ? (
                        <span
                          className={cn(
                            "inline-flex items-center px-1.5 py-0.5 rounded-sm border text-2xs",
                            color.bg,
                            color.border,
                            color.text,
                          )}
                        >
                          {tq("group", { number: row.groupIndex + 1 })}
                        </span>
                      ) : (
                        <span className="text-text-tertiary text-2xs">—</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-3 font-mono text-text-secondary">
                      {row.protocol}
                    </td>
                    <td className="py-1.5 text-text-tertiary text-2xs">
                      {row.notes ?? ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-text-tertiary">{tq("noOutputDataAvailable")}</p>
      )}
    </Card>
  );
}
