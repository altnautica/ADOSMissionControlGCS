"use client";

import { useTranslations } from "next-intl";
import { useState, useMemo } from "react";
import { ParameterGrid } from "./ParameterGrid";
import { ChevronDown, ChevronRight, Star } from "lucide-react";
import { useFavouriteParams } from "@/hooks/use-favourite-params";
import type { FirmwareType, ParameterValue } from "@/lib/protocol/types";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { ParamColumnVisibility } from "@/stores/settings-store";

export function FavoritesQuickAccess({
  parameters,
  modified,
  onModify,
  onUnstage,
  firmware,
  metadata,
  defaults,
  columnVisibility,
}: {
  parameters: ParameterValue[];
  modified: Map<string, number>;
  onModify: (name: string, value: number) => void;
  onUnstage: (name: string) => void;
  firmware: FirmwareType | null;
  metadata: Map<string, ParamMetadata>;
  defaults: ReadonlyMap<string, number> | null;
  columnVisibility: ParamColumnVisibility;
}) {
  const tk = useTranslations("fcPanels.favoritesQuickAccess");
  const [open, setOpen] = useState(true);
  const { isFavourite } = useFavouriteParams();
  const favParams = useMemo(() => parameters.filter((p) => isFavourite(p.name)), [parameters, isFavourite]);

  if (favParams.length === 0) return null;

  return (
    <div className="flex-shrink-0 border-b border-border-default bg-bg-secondary/50">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-bg-tertiary transition-colors cursor-pointer focus-ring"
      >
        {open ? <ChevronDown size={10} className="text-text-tertiary" /> : <ChevronRight size={10} className="text-text-tertiary" />}
        <Star size={10} className="text-status-warning" fill="currentColor" />
        <span className="text-xs font-medium text-text-secondary">
          {tk("favorites")}
        </span>
        <span className="text-2xs text-text-tertiary font-mono">({favParams.length})</span>
      </button>
      {open && (
        <div className="max-h-[200px] overflow-auto">
          <ParameterGrid
            parameters={favParams}
            modified={modified}
            onModify={onModify}
            onUnstage={onUnstage}
            firmware={firmware}
            filter=""
            showModifiedOnly={false}
            metadata={metadata}
            defaults={defaults}
            columnVisibility={columnVisibility}
          />
        </div>
      )}
    </div>
  );
}
