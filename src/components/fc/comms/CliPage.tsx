"use client";

/**
 * @module fc/comms/CliPage
 * @description The flight controller's command line and the messages it
 * sends, in one list.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { RingBuffer } from "@/lib/ring-buffer";
import { cn } from "@/lib/utils";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import { betaflightCli } from "@/lib/protocol/msp/cli-session";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { CommandLine, ConsolePage, OUTPUT } from "./Console";

interface Entry {
  id: number;
  at: number;
  severity: number;
  text: string;
}

/** MAV_SEVERITY, in code order. */
const SEVERITIES = ["EMERG", "ALERT", "CRIT", "ERROR", "WARN", "NOTICE", "INFO", "DEBUG"] as const;
const INFO = 6;
const TONES = ["text-status-error", "text-status-error", "text-status-error", "text-status-error", "text-status-warning"];

/** Older rows are dropped, so a long session or a `dump` cannot grow without bound. */
const MAX_ENTRIES = 5000;
const ROW_ESTIMATE_PX = 20;

const time = (at: number): string => {
  const d = new Date(at);
  return `${d.toLocaleTimeString("en-GB")}.${String(d.getMilliseconds()).padStart(3, "0")}`;
};
const severityName = (severity: number): string => SEVERITIES[severity] ?? "?";

export function CliPage() {
  const t = useTranslations("fcConsole");
  const protocol = useDroneManager(selectSelectedProtocol);
  const { firmwareType } = useFirmwareCapabilities();

  // Rows live in a ring mutated in place; `version` re-renders at most once a frame.
  const [ring] = useState(() => new RingBuffer<Entry>(MAX_ENTRIES));
  const [version, setVersion] = useState(0);
  const frame = useRef(0);
  const nextId = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  const append = useCallback((severity: number, text: string) => {
    ring.push({ id: nextId.current++, at: Date.now(), severity, text });
    if (frame.current !== 0) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      setVersion((v) => v + 1);
    });
  }, [ring]);

  useEffect(() => {
    if (!protocol) return;
    const offs = [
      protocol.onStatusText(({ severity, text }) => append(severity, text)),
      protocol.onSerialData(({ data }) => {
        const text = new TextDecoder().decode(data).replace(/[\0\r]/g, "");
        if (text.length > 0) append(INFO, text);
      }),
    ];
    return () => {
      for (const off of offs) off();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [protocol, append]);

  const count = ring.length;
  const rows = useVirtualizer({ count, getScrollElement: () => box.current, estimateSize: () => ROW_ESTIMATE_PX, overscan: 20 });
  // Keep the newest row in view.
  useEffect(() => {
    if (count > 0) rows.scrollToIndex(count - 1, { align: "end" });
  }, [version, count, rows]);

  // Older Betaflight leaves its command line the way iNav does: by restarting.
  const restartsItself = firmwareType === "inav" || (firmwareType === "betaflight" && betaflightCli(protocol?.getVehicleInfo()?.mspApiVersion).exitReboots);
  const hint = restartsItself ? "inav" : firmwareType === "betaflight" ? "betaflight" : "messages";
  return (
    <ConsolePage
      title={t("commandLine")}
      help={t(`help.${hint}`)}
      live={protocol !== null}
      status={protocol ? t("connected") : t("notConnected")}
      fileName="fc-console"
      text={() => ring.toArray().map((e) => `[${time(e.at)}] [${severityName(e.severity)}] ${e.text}`).join("\n")}
      empty={count === 0}
      onClear={() => {
        ring.clear();
        setVersion((v) => v + 1);
      }}
    >
      <div ref={box} className={OUTPUT}>
        {count === 0 && <p className="text-on-media/70">{protocol ? t("quiet") : t("connectFirst")}</p>}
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
                <span className="w-14 shrink-0 text-right">{severityName(entry.severity)}</span>
                <span className="whitespace-pre-wrap break-all">{entry.text}</span>
              </div>
            );
          })}
        </div>
      </div>
      <CommandLine
        prompt=">"
        placeholder={protocol ? t("typeCommand") : t("connectFirst")}
        disabled={!protocol}
        onSend={(line) => {
          append(INFO, `> ${line}`);
          // The protocol turns the line into the firmware's own form.
          if (!protocol) return;
          protocol.sendSerialData(line);
          // Once its command line was open the board refuses to arm until it restarts.
          if (hint === "betaflight") noteRestartNeeded(protocol, t("commandLine"));
        }}
      />
    </ConsolePage>
  );
}
