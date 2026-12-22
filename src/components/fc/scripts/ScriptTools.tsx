"use client";

/**
 * @module fc/scripts/ScriptTools
 * @description The scripts on the vehicle beside what they print.
 * @license GPL-3.0-only
 */

import type { FcActionsProps, FcVisualProps } from "@/components/fc/workbench/page-spec";
import { ScriptLibrary } from "./ScriptLibrary";
import { ScriptOutput } from "./ScriptOutput";

export function ScriptTools({ reload }: FcVisualProps & FcActionsProps) {
  return (
    <div className="grid gap-3 @min-[1000px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <ScriptLibrary onParamsSet={reload} />
      <ScriptOutput />
    </div>
  );
}
