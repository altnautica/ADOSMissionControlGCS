"use client";

/**
 * @module CategoryFilter
 * @description A row of filter chips that are also counters: pressing one
 * narrows the list to what it counts.
 * @license GPL-3.0-only
 */

import { cn } from "@/lib/utils";

interface CategoryFilterProps<Id extends string> {
  /** Names the group for assistive technology. */
  label: string;
  categories: readonly { id: Id; label: string; count: number }[];
  active: Id;
  onChange: (id: Id) => void;
}

export function CategoryFilter<Id extends string>({ label, categories, active, onChange }: CategoryFilterProps<Id>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {categories.map((category) => (
        <button
          key={category.id}
          type="button"
          aria-pressed={active === category.id}
          onClick={() => onChange(category.id)}
          className={cn(
            "h-7 rounded-md px-2.5 text-xs transition-colors duration-press ease-out focus-ring",
            active === category.id
              ? "bg-accent-primary/15 text-accent-primary"
              : "bg-bg-tertiary text-text-secondary hover:text-text-primary",
          )}
        >
          {category.label}
          <span className="ml-1.5 tabular-nums opacity-70">{category.count}</span>
        </button>
      ))}
    </div>
  );
}
