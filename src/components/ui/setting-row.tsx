"use client";

/**
 * @module ui/setting-row
 * @description One setting in one row: its name and help on the left, its
 * control at the right end, so the controls of a card line up. A changed
 * setting carries a dot; a message under the row says why a value is refused
 * or unknown.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { HelpTip } from "./help-tip";
import { Select } from "./select";
import type { SelectProps } from "./select-types";
import { Toggle } from "./toggle";

type RowText = Pick<SettingRowProps, "label" | "help" | "note" | "error">;

interface SettingRowProps {
  label: string;
  /** Explanation behind an info icon beside the label. */
  help?: ReactNode;
  /** Id of the control the label names. */
  htmlFor?: string;
  /** The value differs from the saved one. */
  changed?: boolean;
  /** What is wrong with the value. */
  error?: string | null;
  /** A short fact the operator needs beside the control. */
  note?: ReactNode;
  /** The control takes the whole row below its label. */
  stacked?: boolean;
  children: ReactNode;
}

export function SettingRow({ label, help, htmlFor, changed, error, note, stacked, children }: SettingRowProps) {
  const name = (
    <>
      {changed && <span aria-hidden className="mr-1.5 inline-block size-1.5 rounded-full bg-accent-primary align-middle" />}
      {label}
    </>
  );
  const nameClass = cn("min-w-0 text-ui leading-tight", changed ? "text-text-primary" : "text-text-secondary");
  return (
    <div className="min-w-0 py-1">
      <div className={cn("flex min-h-8 gap-x-4", stacked ? "flex-col gap-y-1.5" : "items-center")}>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {htmlFor ? <label htmlFor={htmlFor} className={nameClass}>{name}</label> : <span className={nameClass}>{name}</span>}
          {help && <HelpTip subject={label}>{help}</HelpTip>}
        </div>
        {/* A switch needs no column of its own, which leaves its label the room. */}
        <div className={cn("min-w-0", !stacked && "flex w-[46%] max-w-72 min-w-32 shrink-0 justify-end has-[[role=switch]]:w-auto has-[[role=switch]]:min-w-0")}>{children}</div>
      </div>
      {error && <p role="alert" className="mt-0.5 text-2xs text-status-error">{error}</p>}
      {note && <p className="mt-0.5 text-2xs text-text-tertiary">{note}</p>}
    </div>
  );
}

/** A switch in a row; the row's label names it. */
export function SettingSwitch({ checked, onChange, disabled, ...row }: RowText & {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <SettingRow {...row}>
      <Toggle
        label={row.label}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="[&>span:first-child]:sr-only"
      />
    </SettingRow>
  );
}

/** A list in a row; the row's label names it. */
export function SettingSelect({ label, help, note, error, ...select }: RowText & Omit<SelectProps, "label" | "ariaLabel" | "compact">) {
  return (
    <SettingRow label={label} help={help} note={note} error={error}>
      <div className="w-full"><Select compact ariaLabel={label} {...select} /></div>
    </SettingRow>
  );
}
