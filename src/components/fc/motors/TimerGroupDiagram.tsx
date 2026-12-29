"use client";

/**
 * @module fc/motors/TimerGroupDiagram
 * @description The board's outputs by hardware timer. Outputs on one timer
 * share a signal rate, so DShot motors and PWM servos cannot mix in a group.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import {
  getBoardProfileByName, getBoardProfileListGrouped, getOutputProtocol, UNKNOWN_BOARD,
  type BoardProfile, type TimerGroupConflict,
} from "@/lib/board-profiles";
import { readableOption } from "@/lib/fc/option-words";
import type { VehicleClass } from "@/lib/protocol/types";
import { getServoFunctionLabel } from "@/lib/servo-functions";
import { cn } from "@/lib/utils";

interface TimerGroupDiagramProps {
  board: BoardProfile;
  /** Output number, from 1, to its SERVOn_FUNCTION. */
  functions: Map<number, number>;
  motPwmType: number;
  vehicleClass: VehicleClass | undefined;
  conflicts: readonly TimerGroupConflict[];
  /** The operator names a board that did not identify itself. */
  onBoardOverride: (board: BoardProfile) => void;
}

export function TimerGroupDiagram({ board, functions, motPwmType, vehicleClass, conflicts, onBoardOverride }: TimerGroupDiagramProps) {
  const t = useTranslations("fcPanels.timerGroupDiagram");
  const [picked, setPicked] = useState("");
  const boards = useMemo(() => getBoardProfileListGrouped(), []);
  const known = board !== UNKNOWN_BOARD && board.timerGroups.length > 0;

  return (
    <Card title={t("title")} help={t("help")} trailing={known && <span className="text-2xs text-text-tertiary">{board.name}</span>}>
      {!known ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-ui text-text-secondary">{t("unknownBoard")}</span>
          <div className="w-64">
            <Select compact ariaLabel={t("selectBoard")} placeholder={t("selectBoard")} searchable options={boards} value={picked}
              onChange={(name) => {
                setPicked(name);
                if (name) onBoardOverride(getBoardProfileByName(name));
              }}
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {board.timerGroups.map((outputs, i) => {
            const clash = conflicts.some((c) => c.groupIndex === i);
            return (
              <div key={outputs.join()} className={cn("rounded-md bg-bg-tertiary/50 px-2.5 py-2", clash && "ring-1 ring-status-error")}>
                <p className={cn("mb-1 text-2xs", clash ? "text-status-error" : "text-text-tertiary")}>{t("group", { n: i + 1 })}</p>
                <ul className="flex flex-wrap gap-x-3 gap-y-2">
                  {outputs.map((n) => {
                    const fn = functions.get(n);
                    const used = fn !== undefined && fn !== 0;
                    const note = board.outputNotes[n];
                    const name = fn === undefined ? "—" : used ? readableOption(getServoFunctionLabel(fn)) : t("unused");
                    return (
                      <li key={n} className="flex w-20 flex-col" title={note ? `${name} · ${note}` : name}>
                        <span className="font-mono text-xs text-text-primary">{n}{note && " *"}</span>
                        <span className="break-words text-2xs text-text-secondary">{name}</span>
                        <span className="text-2xs text-text-tertiary">{used ? getOutputProtocol(fn, motPwmType, vehicleClass) : "\u00a0"}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
