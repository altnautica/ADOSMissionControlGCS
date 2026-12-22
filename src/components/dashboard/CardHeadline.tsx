/**
 * @module dashboard/CardHeadline
 * @description The one number a fleet card is about, at the end of its title.
 * @license GPL-3.0-only
 */

import { NO_VALUE } from "@/components/ui/stat";
import { cn } from "@/lib/utils";

export function CardHeadline({ value, label }: { value: string | number | null; label: string }) {
  return (
    <span
      title={label}
      className={cn(
        "font-mono text-lg font-semibold tabular-nums",
        value === null ? "text-text-tertiary" : "text-text-primary",
      )}
    >
      <span className="sr-only">{label} </span>
      {value ?? NO_VALUE}
    </span>
  );
}
