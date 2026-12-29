"use client";

/**
 * @module fc/comms/MavlinkInspectorPage
 * @description Every MAVLink frame the vehicle sends: how often each message
 * arrives, and the frames themselves with their fields.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Download, Pause, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { EmptyNote, FillPage, LIST_BOX, LIST_TABLE } from "@/components/fc/workbench/full-page";
import { downloadBlob } from "@/lib/download";
import { MSG_NAMES } from "@/lib/protocol/messages/msg-names";
import { RingBuffer } from "@/lib/ring-buffer";
import { cn } from "@/lib/utils";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { decodePayload, messageName, payloadHex, tickRates, type InspectorMessage, type MsgRate } from "./mavlink-inspector-data";

const MAX_MESSAGES = 500;
const ROW_ESTIMATE_PX = 24;
/** Time, number, name, system, component, sequence, length, payload. */
const COLUMNS = "grid grid-cols-[6.5rem_3rem_minmax(9rem,16rem)_2.5rem_2.5rem_2.5rem_2.5rem_minmax(10rem,1fr)] gap-x-3 px-3";
const NUMBER = "text-right font-mono tabular-nums";

function time(at: number): string {
  const d = new Date(at);
  return `${d.toLocaleTimeString("en-GB")}.${String(d.getMilliseconds()).padStart(3, "0")}`;
}

/** Message numbers named in "33, HEARTBEAT", or null for no filter. */
function filterIds(filter: string): Set<number> | null {
  const words = filter.split(",").map((w) => w.trim()).filter(Boolean);
  if (words.length === 0) return null;
  return new Set(words.map((word) => {
    const named = Object.entries(MSG_NAMES).find(([, name]) => name === word.toUpperCase());
    return Number(named ? named[0] : word);
  }).filter((id) => !Number.isNaN(id)));
}

export function MavlinkInspectorPage() {
  const t = useTranslations("fcLive");
  const tNav = useTranslations("fcNav");
  const protocol = useDroneManager(selectSelectedProtocol);

  // Frames live in a ring mutated in place; `version` re-renders at most once a frame.
  const [ring] = useState(() => new RingBuffer<InspectorMessage>(MAX_MESSAGES));
  const [version, setVersion] = useState(0);
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState("");
  const [rates, setRates] = useState<readonly { id: number; hz: number }[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  /** The list keeps up with new frames unless the pointer is on it. */
  const reading = useRef(false);
  const nextId = useRef(0);
  const pausedRef = useRef(false);
  const seen = useRef(new Map<number, MsgRate>());

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  // Counts as a diagnostics surface while mounted (the adapter's frame logging).
  useEffect(() => useDiagnosticsStore.getState().subscribeDiagnostics(), []);

  useEffect(() => {
    const counts = new Map<number, MsgRate>();
    seen.current = counts;
    ring.clear();
    let redraw = 0;
    const off = protocol?.onMavlinkFrame?.((frame) => {
      const rate = counts.get(frame.msgId);
      if (rate) rate.count++;
      else counts.set(frame.msgId, { count: 1, hz: 0 });
      if (pausedRef.current) return;
      ring.push({ id: nextId.current++, msgId: frame.msgId, msgName: messageName(frame.msgId), frame });
      if (redraw !== 0) return;
      redraw = requestAnimationFrame(() => {
        redraw = 0;
        setVersion((v) => v + 1);
      });
    });
    return () => {
      off?.();
      cancelAnimationFrame(redraw);
    };
  }, [protocol, ring]);

  // Close a rate window every second so a stopped message decays to 0 Hz.
  useEffect(() => {
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      tickRates(seen.current, (now - last) / 1000);
      last = now;
      setRates(Array.from(seen.current, ([id, { hz }]) => ({ id, hz })).sort((a, b) => b.hz - a.hz));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const messages = useMemo(() => {
    void version; // the ring mutates in place; the version is the trigger
    const ids = filterIds(filter);
    const all = ring.toArray();
    return ids ? all.filter((m) => ids.has(m.msgId)) : all;
  }, [ring, filter, version]);

  const rows = useVirtualizer({ count: messages.length, getScrollElement: () => box.current, estimateSize: () => ROW_ESTIMATE_PX, overscan: 20 });
  useEffect(() => {
    if (!reading.current && messages.length > 0) rows.scrollToIndex(messages.length - 1, { align: "end" });
  }, [messages, rows]);

  const save = () => {
    const lines = messages.map(({ msgId, msgName, frame }) =>
      `[${new Date(frame.timestamp).toISOString()}] RX ${msgName}(${msgId}) sys=${frame.systemId} comp=${frame.componentId} seq=${frame.sequence} [${payloadHex(frame.payload)}]`);
    downloadBlob(new Blob([lines.join("\n")], { type: "text/plain" }), `mavlink-log-${Date.now()}.txt`);
  };

  return (
    <FcPage
      readsOnly
      id="mavlink"
      title={tNav("mavlinkInspector")}
      help={t("inspectorHelp")}
      actions={
        <>
          <input
            type="text"
            aria-label={t("filter")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("filterExample")}
            className="h-8 w-52 rounded-md border border-border-default bg-bg-tertiary px-2 text-xs text-text-primary focus-ring placeholder:text-text-tertiary"
          />
          <Button
            variant="ghost"
            aria-label={paused ? t("resume") : t("pause")}
            title={paused ? t("resume") : t("pause")}
            aria-pressed={paused}
            icon={paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
            onClick={() => setPaused(!paused)}
          >
            <span className="hidden @min-[700px]:inline">{paused ? t("resume") : t("pause")}</span>
          </Button>
          <Button variant="ghost" size="icon" aria-label={t("saveFrames")} title={t("saveFrames")} disabled={messages.length === 0} onClick={save}><Download size={14} aria-hidden /></Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("clear")}
            title={t("clear")}
            disabled={messages.length === 0}
            onClick={() => {
              ring.clear();
              setOpenId(null);
              setVersion((v) => v + 1);
            }}
          >
            <Trash2 size={14} aria-hidden />
          </Button>
        </>
      }
    >
      <FillPage className="@min-[900px]:flex-row">
        <div className={cn(LIST_BOX, "@min-[900px]:max-w-64")}>
          <table className={LIST_TABLE}>
            <thead><tr><th>{t("message")}</th><th className="text-right!">Hz</th></tr></thead>
            <tbody>
              {rates.map(({ id, hz }) => (
                <tr key={id}>
                  <td className="py-0.5!">
                    <button type="button" title={t("showOnly", { name: messageName(id) })} onClick={() => setFilter(messageName(id))} className="block w-full cursor-pointer truncate py-1 text-left text-text-secondary hover:text-text-primary focus-ring">
                      {messageName(id)}
                    </button>
                  </td>
                  <td className={cn(NUMBER, hz === 0 ? "text-text-tertiary" : "text-text-primary")}>{hz}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div
          ref={box}
          className={cn(LIST_BOX, "flex-[3]! text-xs")}
          onPointerEnter={() => {
            reading.current = true;
          }}
          onPointerLeave={() => {
            reading.current = false;
          }}
        >
          <div className={cn("flex min-h-full flex-col", messages.length > 0 && "min-w-[46rem]")}>
            {/* Without rows the head would still widen the box and push the note off centre. */}
            {messages.length > 0 && (
              <div className={cn(COLUMNS, "sticky top-0 z-10 bg-bg-tertiary py-1.5 font-medium text-text-tertiary")}>
                <span>{t("time")}</span><span className="text-right">{t("id")}</span><span>{t("name")}</span><span className="text-right">{t("system")}</span>
                <span className="text-right">{t("component")}</span><span className="text-right">{t("sequence")}</span><span className="text-right">{t("length")}</span><span>{t("payload")}</span>
              </div>
            )}
            {messages.length === 0 && (
              <EmptyNote action={filter && <Button variant="secondary" onClick={() => setFilter("")}>{t("showAll")}</Button>}>
                {filter ? t("noFrameMatches") : paused ? t("framesPaused") : t("noFrames")}
              </EmptyNote>
            )}
            <div className="relative w-full" style={{ height: rows.getTotalSize() }}>
              {rows.getVirtualItems().map((row) => {
                const { id, msgId, msgName, frame } = messages[row.index];
                const open = openId === id;
                const fields = open ? decodePayload(msgId, frame.payload) : null;
                return (
                  <div key={id} data-index={row.index} ref={rows.measureElement} className="absolute left-0 top-0 w-full" style={{ transform: `translateY(${row.start}px)` }}>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenId(open ? null : id)}
                      className={cn(COLUMNS, "w-full cursor-pointer items-baseline py-1 text-left text-text-secondary hover:bg-bg-tertiary focus-ring", open && "bg-bg-tertiary")}
                    >
                      <span className="font-mono text-text-tertiary">{time(frame.timestamp)}</span>
                      <span className={NUMBER}>{msgId}</span>
                      <span className="truncate text-text-primary">{msgName}</span>
                      <span className={NUMBER}>{frame.systemId}</span>
                      <span className={NUMBER}>{frame.componentId}</span>
                      <span className={NUMBER}>{frame.sequence}</span>
                      <span className={NUMBER}>{frame.payload.byteLength}</span>
                      <span className={cn("font-mono text-2xs text-text-tertiary", open ? "break-all" : "truncate")}>{payloadHex(frame.payload)}</span>
                    </button>
                    {open && (
                      <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 bg-bg-tertiary px-3 pb-2 pl-[6.5rem]">
                        {fields
                          ? fields.map(({ name, value }) => (
                              <div key={name} className="contents"><span className="text-text-tertiary">{name}</span><span className="font-mono text-text-primary">{value}</span></div>
                            ))
                          : <span className="col-span-2 text-text-tertiary">{t("noFields", { name: msgName })}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </FillPage>
    </FcPage>
  );
}
