"use client";

/**
 * @module command/swarm-view/SwarmFleetMap
 * @description Band four: where the fleet actually is, beside the table.
 *
 * The map is the second reading of the same facts, never a third source of
 * them: it draws position, heading and severity, all of which the table's
 * columns already state, and nothing else. C2 maps that accumulate overlays get
 * ignored outright, so the discipline here is subtractive.
 *
 * Selection is shared with the table. Dragging a rectangle over three drones
 * and pressing Return-to-launch is the gesture this band exists for, so the
 * marquee writes into the same slot set the action bar consumes rather than
 * owning a selection of its own.
 *
 * Leaflet touches `window` on import, so the body is loaded client-side only.
 *
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { MapPin, SquareDashedMousePointer } from "lucide-react";

import { cn } from "@/lib/utils";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import type { SwarmBeaconRow } from "@/stores/swarm-beacon-store";
import { useUiPrefsStore } from "@/stores/ui-prefs-store";
import { FoldPanel } from "../shared/FoldPanel";
import { matchesSeverityFilter, type SwarmSeverityId } from "./swarm-rows";
import { useSwarmSlotRows } from "./use-swarm-slot-rows";

const SwarmFleetMapInner = dynamic(() => import("./SwarmFleetMapInner"), {
  ssr: false,
});

export interface SwarmFleetMapProps {
  rows: readonly SwarmBeaconRow[];
  nodesBySlot: ReadonlyMap<number, FleetNodeEntry>;
  selected: ReadonlySet<number>;
  /** The severity chip narrowing the board. A selected slot it hides is not
   * drawn as selected, because no action would reach it. */
  activeFilter: SwarmSeverityId | null;
  /** Replaces the selection with exactly these slots. */
  onSelectSlots: (slots: readonly number[]) => void;
}

export function SwarmFleetMap({
  rows,
  nodesBySlot,
  selected,
  activeFilter,
  onSelectSlots,
}: SwarmFleetMapProps) {
  const t = useTranslations("swarmView.map");
  const open = useUiPrefsStore((s) => !s.collapsedPanels.swarmMap);
  const togglePanel = useUiPrefsStore((s) => s.togglePanel);
  const [selectMode, setSelectMode] = useState(false);

  const slotRows = useSwarmSlotRows(rows, nodesBySlot);
  const positioned = useMemo(
    () => slotRows.filter((row) => row.beacon !== null),
    [slotRows],
  );
  const highlighted = useMemo(
    () =>
      new Set(
        positioned.flatMap((row) =>
          selected.has(row.slot) && matchesSeverityFilter(activeFilter, row.severity)
            ? [row.slot]
            : [],
        ),
      ),
    [positioned, selected, activeFilter],
  );

  return (
    <FoldPanel
      testId="swarm-fleet-map"
      title={t("title")}
      note={t("positioned", { count: positioned.length })}
      icon={MapPin}
      open={open}
      onToggle={() => togglePanel("swarmMap")}
      toggleLabel={open ? t("collapse") : t("expand")}
      actions={
        <button
          type="button"
          onClick={() => setSelectMode((v) => !v)}
          aria-pressed={selectMode}
          title={t("selectModeHint")}
          className={cn(
            "flex h-7 items-center gap-1 rounded-md px-1.5 text-2xs transition-colors duration-press ease-out focus-ring",
            selectMode ? "bg-accent-primary/15 text-accent-primary" : "text-text-tertiary hover:text-text-primary",
          )}
        >
          <SquareDashedMousePointer size={13} aria-hidden />
          {t("selectMode")}
        </button>
      }
      className="@min-[1540px]:w-[420px]"
      bodyClassName="flex flex-1 flex-col"
    >
      {positioned.length === 0 ? (
        <p className="m-auto py-10 text-center text-xs text-text-tertiary">{t("noPositions")}</p>
      ) : (
        <>
          {/* The map fills its parent, and a minimum height alone gives it none. */}
          <div className="relative min-h-[320px] flex-1 overflow-hidden rounded-md">
            <div className="absolute inset-0">
              <SwarmFleetMapInner
                rows={positioned}
                selected={highlighted}
                onSelectSlots={onSelectSlots}
                selectMode={selectMode}
              />
            </div>
          </div>
          <p className="mt-2 text-2xs text-text-tertiary">{selectMode ? t("marqueeHint") : t("panHint")}</p>
        </>
      )}
    </FoldPanel>
  );
}
