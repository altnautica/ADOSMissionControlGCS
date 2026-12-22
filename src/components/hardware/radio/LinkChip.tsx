/**
 * @module hardware/radio/LinkChip
 * @description One link state in a badge row. A healthy or neutral state is a
 * plain chip, the healthy one with a small dot; only a warning or a fault takes
 * a colour, and those carry a glyph so colour is never the only signal.
 * @license GPL-3.0-only
 */

import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { RadioDiagTone } from "./labels";

const TONE_CLASS: Record<RadioDiagTone, string> = {
  success: "bg-bg-tertiary text-text-secondary",
  muted: "bg-bg-tertiary text-text-secondary",
  warning: "bg-status-warning/10 text-status-warning",
  error: "bg-status-error/10 text-status-error",
};

export function LinkChip({
  tone = "muted",
  title,
  children,
}: {
  tone?: RadioDiagTone;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={cn("inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-2xs", TONE_CLASS[tone])}
    >
      {tone === "success" && <span className="size-1.5 shrink-0 rounded-full bg-status-success" aria-hidden />}
      {(tone === "warning" || tone === "error") && <AlertTriangle size={11} className="shrink-0" aria-hidden />}
      {children}
    </span>
  );
}
