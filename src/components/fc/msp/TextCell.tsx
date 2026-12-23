"use client";

/**
 * @module fc/msp/TextCell
 * @description A short text the flight controller stores: a name, a band's
 * letter. It keeps plain characters only, as many as the board has room for.
 * @license GPL-3.0-only
 */

import { cn } from "@/lib/utils";

const NOT_PLAIN = /[^\x20-\x7e]/g;

export function TextCell({ label, value, length, upper = false, onChange, disabled, placeholder, className }: {
  label: string;
  value: string;
  /** Characters the board keeps. */
  length: number;
  /** The board stores capitals. */
  upper?: boolean;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}) {
  return (
    <input
      type="text"
      aria-label={label}
      value={value}
      maxLength={length}
      disabled={disabled}
      placeholder={placeholder}
      spellCheck={false}
      autoComplete="off"
      onChange={(e) => {
        const text = e.target.value.replace(NOT_PLAIN, "").slice(0, length);
        onChange(upper ? text.toUpperCase() : text);
      }}
      className={cn("h-7 w-full min-w-0 rounded-md border border-border-default bg-bg-tertiary px-2 text-xs text-text-primary focus-ring placeholder:text-text-tertiary disabled:cursor-not-allowed disabled:opacity-50", className)}
    />
  );
}
