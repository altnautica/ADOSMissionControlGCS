"use client";

/**
 * @module fc/osd/OsdGrid
 * @description The display's character grid with the elements on it. Each one
 * can be dragged, or moved with the arrow keys.
 * @license GPL-3.0-only
 */

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export interface GridElement<Id extends string | number> {
  id: Id;
  /** For assistive technology. */
  name: string;
  /** What stands on the picture. */
  text: string;
  /** Character cell from the top left. */
  x: number;
  y: number;
}

export function OsdGrid<Id extends string | number>({ elements, cols, rows, selected, onSelect, onMove }: {
  elements: readonly GridElement<Id>[];
  cols: number;
  rows: number;
  selected: Id | null;
  onSelect: (id: Id) => void;
  /** Absent while the layout cannot be edited. */
  onMove?: (id: Id, x: number, y: number) => void;
}) {
  const t = useTranslations("fcTables");
  const grid = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<{ id: Id; x: number; y: number } | null>(null);
  const cellAt = (clientX: number, clientY: number) => {
    const rect = grid.current!.getBoundingClientRect();
    const cell = (at: number, size: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor((at / size) * count)));
    return { x: cell(clientX - rect.left, rect.width, cols), y: cell(clientY - rect.top, rect.height, rows) };
  };
  return (
    <div
      ref={grid}
      role="group"
      aria-label={t("osdGrid", { cols, rows })}
      className="relative m-auto h-full max-w-full touch-none select-none overflow-hidden rounded-md bg-media"
      style={{
        aspectRatio: "4 / 3",
        backgroundImage: "linear-gradient(to right, color-mix(in srgb, var(--color-on-media) 8%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--color-on-media) 8%, transparent) 1px, transparent 1px)",
        backgroundSize: `${100 / cols}% ${100 / rows}%`,
      }}
      onPointerMove={(e) => {
        if (held) setHeld({ id: held.id, ...cellAt(e.clientX, e.clientY) });
      }}
      onPointerUp={() => {
        if (held) onMove?.(held.id, held.x, held.y);
        setHeld(null);
      }}
      onPointerCancel={() => setHeld(null)}
    >
      {elements.map((el) => {
        const at = held?.id === el.id ? held : el;
        return (
          <button
            key={el.id}
            type="button"
            aria-label={t("elementAt", { name: el.name, x: at.x, y: at.y })}
            aria-pressed={el.id === selected}
            onFocus={() => onSelect(el.id)}
            onPointerDown={(e) => {
              onSelect(el.id);
              if (!onMove) return;
              grid.current?.setPointerCapture(e.pointerId);
              setHeld({ id: el.id, x: el.x, y: el.y });
            }}
            onKeyDown={(e) => {
              const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
              if (!step || !onMove) return;
              e.preventDefault();
              onMove(el.id, Math.min(cols - 1, Math.max(0, el.x + step[0])), Math.min(rows - 1, Math.max(0, el.y + step[1])));
            }}
            className={cn(
              "absolute cursor-grab whitespace-nowrap rounded-xs px-0.5 font-mono text-2xs leading-tight focus-ring",
              el.id === selected ? "z-10 bg-accent-primary text-accent-foreground" : "bg-on-media/15 text-on-media",
            )}
            style={{ left: `${(at.x / cols) * 100}%`, top: `${(at.y / rows) * 100}%` }}
          >
            {el.text}
          </button>
        );
      })}
    </div>
  );
}
