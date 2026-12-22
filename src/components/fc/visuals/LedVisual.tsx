"use client";

/**
 * @module fc/visuals/LedVisual
 * @description The LED strip on its 16 by 16 placement grid, each LED in its
 * colour and number. Pressing one selects it; pressing an empty cell moves the
 * selected one there.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const CELLS = 16;

export interface PlacedLed {
  x: number;
  y: number;
  /** CSS colour. */
  color: string;
}

export function LedVisual({ leds, selected, onSelect, onMove }: {
  leds: readonly PlacedLed[];
  selected: number | null;
  onSelect: (index: number) => void;
  /** Absent while the strip cannot be edited. */
  onMove?: (index: number, x: number, y: number) => void;
}) {
  const t = useTranslations("fcVisuals.led");
  return (
    <div role="group" aria-label={t("label", { count: leds.length })} className="m-auto grid aspect-square h-full max-h-full w-auto max-w-full grid-cols-16 grid-rows-16 gap-px">
      {Array.from({ length: CELLS * CELLS }, (_, cell) => {
        const x = cell % CELLS;
        const y = Math.floor(cell / CELLS);
        const index = leds.findIndex((led) => led.x === x && led.y === y);
        const movable = index < 0 && selected !== null && onMove !== undefined;
        return (
          <button
            key={cell}
            type="button"
            // Only the LEDs are tab stops; the row fields place one by keyboard.
            tabIndex={index < 0 ? -1 : 0}
            disabled={index < 0 && !movable}
            aria-label={index < 0 ? t("cell", { x, y }) : t("led", { n: index })}
            aria-pressed={index < 0 ? undefined : index === selected}
            onClick={() => (index < 0 ? onMove?.(selected!, x, y) : onSelect(index))}
            className={cn(
              "grid min-w-0 place-items-center rounded-xs font-mono text-2xs leading-none focus-ring",
              index < 0 ? "bg-bg-tertiary/60 enabled:cursor-pointer enabled:hover:bg-border-strong" : "cursor-pointer",
              index >= 0 && index === selected && "ring-2 ring-text-primary",
            )}
          >
            {index >= 0 && (
              <span className="grid size-full place-items-center rounded-xs" style={{ backgroundColor: leds[index].color }}>
                <span className="rounded-xs bg-media/70 px-0.5 text-on-media">{index}</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
