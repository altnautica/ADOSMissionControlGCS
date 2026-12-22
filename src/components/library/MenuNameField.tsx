/**
 * @module MenuNameField
 * @description The rename field shown in place of a library menu's items.
 * Enter or leaving the field commits; Escape closes the menu without a change.
 * @license GPL-3.0-only
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";

interface MenuNameFieldProps {
  name: string;
  label: string;
  /** Called once with the trimmed name; an empty one is not committed. */
  onCommit: (name: string) => void;
  onCancel: () => void;
}

export function MenuNameField({ name, label, onCommit, onCancel }: MenuNameFieldProps) {
  const [value, setValue] = useState(name);
  const wrapRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    const input = wrapRef.current?.querySelector("input");
    input?.focus();
    input?.select();
  }, []);

  const commit = () => {
    // Enter commits and closes the menu, which then blurs the field.
    if (doneRef.current) return;
    doneRef.current = true;
    const trimmed = value.trim();
    if (trimmed && trimmed !== name) onCommit(trimmed);
    else onCancel();
  };

  return (
    <div ref={wrapRef} className="w-52 p-1">
      <Input
        aria-label={label}
        value={value}
        placeholder={label}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
        onBlur={commit}
      />
    </div>
  );
}
