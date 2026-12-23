"use client";

/**
 * @module fc/motors/OutputTools
 * @description Under the output table: outputs that cannot work together, the
 * board's timer groups, and the bench tests for motors and servos.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Info } from "lucide-react";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useBoardId } from "@/hooks/use-board-id";
import { detectBoardProfile, detectTimerGroupConflicts, UNKNOWN_BOARD, type BoardProfile } from "@/lib/board-profiles";
import { getServoFunctionLabel } from "@/lib/servo-functions";
import { acceptsServoCommand } from "@/lib/servo-command-outputs";
import { selectSelectedDrone, selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { paramRecordsOf, useParamSafetyStore } from "@/stores/param-safety-store";
import type { FcVisualProps } from "../visuals/types";
import { useVehicleParams } from "../workbench/use-vehicle-params";
import { motorTestPlan } from "./motor-test-plan";
import { MotorTestSection } from "./MotorTestSection";
import { ServoTestSection } from "./ServoTestSection";
import { TimerGroupDiagram } from "./TimerGroupDiagram";

const OUTPUTS = 32;

/** Motor1-8, Motor9-12 and the QuadPlane tilt motors: one output each. */
export function isMotorFunction(fn: number): boolean {
  return (fn >= 33 && fn <= 40) || (fn >= 82 && fn <= 85) || (fn >= 160 && fn <= 179);
}

/** Motors that more than one output drives, as function and outputs. */
export function repeatedMotors(functions: ReadonlyMap<number, number>): [fn: number, outputs: number[]][] {
  const byMotor = Map.groupBy([...functions].filter(([, fn]) => isMotorFunction(fn)), ([, fn]) => fn);
  return [...byMotor].filter(([, uses]) => uses.length > 1).map(([fn, uses]) => [fn, uses.map(([n]) => n)]);
}

export function OutputTools({ values }: FcVisualProps) {
  const t = useTranslations("fcPanels.outputTools");
  const protocol = useDroneManager(selectSelectedProtocol);
  const vehicle = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo);
  // The frame is not on this page, and a test runs on what the vehicle has now, not on a staged edit.
  const { values: held } = useVehicleParams();
  // ArduPlane sets its lift motors up at a start, so a new frame is not what the test would spin yet.
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const frameWaits = useParamSafetyStore((s) => [...paramRecordsOf(s, droneId).rebootRequired].some((name) => name.startsWith("Q_FRAME_")));
  const plan = useMemo(
    () => motorTestPlan({ vehicleClass: vehicle?.vehicleClass, vehicleType: vehicle?.vehicleType }, held),
    [vehicle, held],
  );
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  // 0 is an unknown board, until AUTOPILOT_VERSION names one.
  const detected = detectBoardProfile(useBoardId(protocol) ?? 0);
  const [picked, setPicked] = useState<BoardProfile | null>(null);
  const board = detected === UNKNOWN_BOARD ? (picked ?? UNKNOWN_BOARD) : detected;

  const functions = useMemo(() => {
    const known = new Map<number, number>();
    for (let n = 1; n <= OUTPUTS; n++) {
      const fn = values.get(`SERVO${n}_FUNCTION`);
      if (fn !== undefined) known.set(n, fn);
    }
    return known;
  }, [values]);
  const signal = values.get("MOT_PWM_TYPE") ?? values.get("Q_M_PWM_TYPE") ?? 0;
  const vehicleClass = vehicle?.vehicleClass;
  const conflicts = useMemo(() => detectTimerGroupConflicts(board, functions, signal, vehicleClass), [board, functions, signal, vehicleClass]);
  const repeated = repeatedMotors(functions);
  const testable = [...functions]
    .filter(([n, fn]) => acceptsServoCommand(held?.get(`SERVO${n}_FUNCTION`) ?? fn))
    .map(([n]) => n);
  const list = (outputs: readonly number[]) => outputs.join(", ");

  return (
    <div className="@container mb-3 flex flex-col gap-3">
      {conflicts.map((c) => (
        <p key={c.groupIndex} role="alert" className="flex gap-2 rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">
          <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
          {t("timerConflict", { outputs: list(c.outputs), motors: list(c.dshotOutputs), servos: list(c.pwmOutputs) })}
        </p>
      ))}
      {repeated.map(([fn, outputs]) => (
        <p key={fn} className="flex gap-2 rounded-md bg-bg-tertiary/50 px-3 py-2 text-xs text-text-secondary">
          <Info size={14} className="mt-px shrink-0" aria-hidden />
          {t("sameMotor", { motor: getServoFunctionLabel(fn), outputs: list(outputs) })}
        </p>
      ))}
      <TimerGroupDiagram board={board} functions={functions} motPwmType={signal} vehicleClass={vehicleClass} conflicts={conflicts} onBoardOverride={setPicked} />
      <div className="grid items-start gap-3 @min-[760px]:grid-cols-2">
        <MotorTestSection protocol={protocol} plan={plan} frameWaits={frameWaits} isHardBlocked={isHardBlocked} hardBlockMessage={hardBlockMessage} />
        <ServoTestSection protocol={protocol} isHardBlocked={isHardBlocked} hardBlockMessage={hardBlockMessage} outputs={testable} />
      </div>
    </div>
  );
}
