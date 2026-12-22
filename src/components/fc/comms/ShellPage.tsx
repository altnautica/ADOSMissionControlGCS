"use client";

/**
 * @module fc/comms/ShellPage
 * @description PX4's system shell (NuttX) over MAVLink SERIAL_CONTROL.
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { DroneProtocol } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { CommandLine, ConsolePage, OUTPUT } from "./Console";

const MAX_LINES = 1000;
const PROMPT = "nsh>";
/** Read-only commands worth a button, with an `fcConsole.shell` key for what each shows. */
const COMMANDS = [
  ["top", "load"],
  ["listener sensor_combined", "sensors"],
  ["dmesg", "bootLog"],
  ["param show", "params"],
  ["param show SYS_AUTOSTART", "airframe"],
  ["mavlink status", "links"],
  ["uorb top", "topics"],
  ["perf", "counters"],
] as const;

export function ShellPage() {
  const t = useTranslations("fcConsole");
  const protocol = useDroneManager(selectSelectedProtocol);
  // Subscribed so the page re-renders when the link changes.
  const connectionState = useDroneStore((s) => s.connectionState);
  const [lines, setLines] = useState<readonly string[]>([]);
  /**
   * The link the shell last replied on, and the text after its last newline
   * (a line still arriving, or the prompt). Keyed by link so switching drones
   * drops both without a reset.
   */
  const [reply, setReply] = useState<{ link: DroneProtocol; pending: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const linkUp = protocol !== null && protocol.isConnected && connectionState !== "disconnected" && connectionState !== "connecting";
  const replied = reply !== null && reply.link === protocol;
  const pending = replied ? reply.pending : "";

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines, pending]);

  useEffect(() => {
    if (!protocol) return;
    // SERIAL_CONTROL splits output into 70-byte chunks with no regard for line
    // or character boundaries, so decode as a stream and join partial lines.
    const decoder = new TextDecoder();
    let partial = "";
    return protocol.onSerialData(({ data }) => {
      const parts = (partial + decoder.decode(data, { stream: true })).split("\n");
      partial = parts.pop() ?? "";
      const complete = parts.map((line) => line.replace(/\r$/, ""));
      setReply({ link: protocol, pending: partial.replace(/\r/g, "") });
      if (complete.length > 0) setLines((prev) => [...prev, ...complete].slice(-MAX_LINES));
    });
  }, [protocol]);

  const send = (command: string) => {
    if (!protocol) return;
    setLines((prev) => [...prev, `${PROMPT} ${command}`].slice(-MAX_LINES));
    protocol.sendSerialData(command);
  };

  return (
    <ConsolePage
      title={t("shellTitle")}
      help={t("help.shell")}
      live={linkUp && replied}
      status={!linkUp ? t("notConnected") : replied ? t("connected") : t("shellSilent")}
      fileName="nsh-output"
      text={() => lines.join("\n")}
      empty={lines.length === 0}
      onClear={() => setLines([])}
    >
      <div className="flex flex-wrap gap-1.5">
        {COMMANDS.map(([command, shows]) => (
          <button
            key={command}
            type="button"
            title={t(`shell.${shows}`)}
            disabled={!linkUp}
            onClick={() => send(command)}
            className="h-7 cursor-pointer whitespace-nowrap rounded-md bg-bg-tertiary px-2 font-mono text-2xs text-text-secondary transition-colors duration-press hover:text-text-primary focus-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            {command}
          </button>
        ))}
      </div>
      <div ref={box} className={OUTPUT}>
        {lines.length === 0 && !pending && <p className="text-on-media/70">{linkUp ? t("shellStart") : t("connectFirst")}</p>}
        {lines.map((line, i) => (
          <div key={i} className={cn("whitespace-pre-wrap", line.startsWith(PROMPT) && "text-accent-primary")}>{line}</div>
        ))}
        {pending && <div className="whitespace-pre-wrap">{pending}</div>}
      </div>
      <CommandLine prompt={PROMPT} placeholder={linkUp ? t("typeCommand") : t("connectFirst")} disabled={!linkUp} onSend={send} />
    </ConsolePage>
  );
}
