"use client";

import { useTranslations } from "next-intl";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** The star that keeps a parameter among the favourites. */
export function ParamStar({ name, on, onToggle }: { name: string; on: boolean; onToggle: (name: string) => void }) {
  const t = useTranslations("fcWorkbench");
  const label = t("favourite", { name });
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => onToggle(name)}
      className={cn("shrink-0 cursor-pointer rounded-sm p-1 transition-colors focus-ring", on ? "text-status-warning" : "text-text-tertiary hover:text-text-secondary")}
    >
      <Star size={10} fill={on ? "currentColor" : "none"} aria-hidden />
    </button>
  );
}
