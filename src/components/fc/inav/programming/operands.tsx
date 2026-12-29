"use client";

/**
 * @module fc/inav/programming/operands
 * @description An operand of iNav's programming framework: where its value comes from and
 * which one, with the reading it has now.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { NumberCell, SelectCell } from "@/components/fc/workbench/controls";
import { inavOf } from "@/components/fc/workbench/use-draft-page";
import { useLiveRead } from "@/components/fc/workbench/use-live-read";
import { cn } from "@/lib/utils";
import { LOGIC_OPERAND_TYPE_OPTIONS, OPERAND_VALUE_OPTIONS } from "./programming-constants";

/** `logicOperandType_e` codes with a live value to show. */
export const OPERAND = { VALUE: 0, RC: 1, LOGIC: 4, GVAR: 5, PID: 6 } as const;
/** iNav MAX_GLOBAL_VARIABLES. */
export const GVAR_COUNT = 8;

export function OperandCell({ name, type, value, disabled, stacks, onChange }: {
  name: string;
  type: number;
  value: number;
  disabled: boolean;
  /** In a table with no room for both, the value goes under its source. */
  stacks?: boolean;
  onChange: (type: number, value: number) => void;
}) {
  const t = useTranslations("fcTables");
  const list = OPERAND_VALUE_OPTIONS[type];
  // A number that means nothing to the new source starts at that source's first entry.
  const changeType = (next: number) => {
    const names = OPERAND_VALUE_OPTIONS[next];
    onChange(next, !names || names.some((o) => o.value === String(value)) ? value : Number(names[0].value));
  };
  return (
    <div className={cn("flex gap-1", list ? "min-w-68" : "min-w-48", stacks && "@max-[1000px]:min-w-36 @max-[1000px]:flex-col")}>
      <SelectCell label={t("sourceOf", { name })} value={type} options={LOGIC_OPERAND_TYPE_OPTIONS} disabled={disabled} onChange={changeType} />
      {list
        ? <SelectCell className="flex-[1.6]!" label={t("valueOf", { name })} value={value} options={[...list]} disabled={disabled} onChange={(v) => onChange(type, v)} />
        : <NumberCell className="w-16!" label={t("valueOf", { name })} value={value} disabled={disabled} onChange={(v) => onChange(type, v)} />}
    </div>
  );
}

/** What the framework holds now: logic condition results and global variables. */
export function useProgramStatus(): { conditions: readonly number[] | null; variables: readonly number[] | null } {
  const status = useLiveRead(async (protocol) => {
    const inav = inavOf(protocol);
    const [conditions, variables] = [await inav.downloadLogicConditionsStatus(), await inav.downloadGvarStatus()];
    return { conditions, variables: variables.values };
  });
  return status ?? { conditions: null, variables: null };
}

/** The global variables in one line, live. */
export function VariableStrip({ values }: { values: readonly number[] | null }) {
  const t = useTranslations("fcTables");
  return (
    <div role="group" aria-label={t("variables")} className="grid grid-cols-4 gap-1.5 @min-[700px]:grid-cols-8">
      {Array.from({ length: GVAR_COUNT }, (_, i) => {
        const value = values?.[i];
        return (
          <div key={i} className="rounded-md bg-bg-secondary px-2 py-1.5">
            <span className="block text-2xs text-text-tertiary">GVAR {i}</span>
            <span className={cn("block truncate font-mono text-ui tabular-nums", value ? "text-text-primary" : "text-text-tertiary")}>{value ?? "—"}</span>
          </div>
        );
      })}
    </div>
  );
}
