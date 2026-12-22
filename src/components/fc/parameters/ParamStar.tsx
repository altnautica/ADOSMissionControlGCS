"use client";

import { Star } from "lucide-react";
import { useSettingsStore } from "@/stores/settings-store";
import { cn } from "@/lib/utils";

/** Small star icon that toggles a parameter as favorite. */
export function ParamStar({ name }: { name: string }) {
  const toggleFavorite = useSettingsStore((s) => s.toggleFavorite);
  const isFav = useSettingsStore((s) => s.favoriteParams.includes(name));

  return (
    <button
      onClick={() => toggleFavorite(name)}
      className={cn(
        "flex-shrink-0 p-0.5 transition-colors cursor-pointer",
        isFav ? "text-status-warning" : "text-text-tertiary hover:text-text-secondary"
      )}
      title={isFav ? `Unfavorite ${name}` : `Favorite ${name}`}
    >
      <Star size={10} fill={isFav ? "currentColor" : "none"} />
    </button>
  );
}
