"use client";

/**
 * @module fc/comms/MessageLog
 * @description The messages of a flight controller as a list that keeps its
 * newest row in view, with the rows kept in a bounded ring.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { RingBuffer } from "@/lib/ring-buffer";
import { cn } from "@/lib/utils";
import { OUTPUT } from "./Console";

interface Entry {
  id: number;
  at: number;
  severity: number;
  text: string;
}

export interface MessageLogState {
  ring: RingBuffer<Entry>;
  /** Changes whenever the ring did, at most once a frame. */
  version: number;
  append: (severity: number, text: string) => void;
  clear: () => void;
  /** Every row as text, for copying and saving. */
  text: () => string;
}

/** MAV_SEVERITY, in code order. */
const SEVERITIES = ["EMERG", "ALERT", "CRIT", "ERROR", "WARN", "NOTICE", "INFO", "DEBUG"] as const;
const TONES = ["text-status-error", "text-status-error", "text-status-error", "text-status-error", "text-status-warning"];

/** Older rows are dropped, so a long session cannot grow without bound. */
const MAX_ENTRIES = 5000;
const ROW_ESTIMATE_PX = 20;

const time = (at: number): string => {
  const d = new Date(at);
  return `${d.toLocaleTimeString("en-GB")}.${String(d.getMilliseconds()).padStart(3, "0")}`;
};

export function useMessageLog(): MessageLogState {
  const [ring] = useState(() => new RingBuffer<Entry>(MAX_ENTRIES));
  const [version, setVersion] = useState(0);
  const frame = useRef(0);
  const nextId = useRef(0);
  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  }, []);

  const append = useCallback((severity: number, text: string) => {
    ring.push({ id: nextId.current++, at: Date.now(), severity, text });
    if (frame.current !== 0) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      setVersion((v) => v + 1);
    });
  }, [ring]);
  const clear = useCallback(() => {
    ring.clear();
    setVersion((v) => v + 1);
  }, [ring]);
  const text = useCallback(
    () => ring.toArray().map((e) => `[${time(e.at)}] [${SEVERITIES[e.severity] ?? "?"}] ${e.text}`).join("\n"),
    [ring],
  );
  return { ring, version, append, clear, text };
}

/** `empty` stands in the box until the first message. */
export function MessageLog({ log: { ring, version }, empty }: { log: MessageLogState; empty: string }) {
  const box = useRef<HTMLDivElement>(null);
  const count = ring.length;
  const rows = useVirtualizer({ count, getScrollElement: () => box.current, estimateSize: () => ROW_ESTIMATE_PX, overscan: 20 });
  useEffect(() => {
    if (count > 0) rows.scrollToIndex(count - 1, { align: "end" });
  }, [version, count, rows]);
  return (
    <div ref={box} className={OUTPUT}>
      {count === 0 && <p className="text-on-media/70">{empty}</p>}
      <div className="relative w-full" style={{ height: rows.getTotalSize() }}>
        {rows.getVirtualItems().map((row) => {
          const entry = ring.get(row.index);
          if (!entry) return null;
          return (
            <div
              key={entry.id}
              data-index={row.index}
              ref={rows.measureElement}
              className={cn("absolute left-0 top-0 flex w-full gap-2 leading-5", TONES[entry.severity])}
              style={{ transform: `translateY(${row.start}px)` }}
            >
              <span className="shrink-0 text-on-media/60">{time(entry.at)}</span>
              <span className="w-14 shrink-0 text-right">{SEVERITIES[entry.severity] ?? "?"}</span>
              <span className="whitespace-pre-wrap break-all">{entry.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
