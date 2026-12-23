"use client";

/**
 * @module fc/comms/Console
 * @description What a command line page is made of: the page with its copy,
 * save and clear buttons, and the line commands are typed on, which walks back
 * through what was sent with the arrow keys.
 * @license GPL-3.0-only
 */

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Copy, Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { FillPage } from "@/components/fc/workbench/full-page";
import { downloadBlob } from "@/lib/download";
import { cn } from "@/lib/utils";

const HISTORY = 50;

export function ConsolePage({ title, help, live, status, fileName, text, empty, onClear, readsOnly, children }: {
  title: string;
  help: string;
  live: boolean;
  status: string;
  /** Name of the saved file, without its time stamp. */
  fileName: string;
  /** Everything on screen, for copying and saving. */
  text: () => string;
  empty: boolean;
  onClear: () => void;
  /** Nothing can be typed at the vehicle here. */
  readsOnly?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("fcConsole");
  const { toast } = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      toast(t("copied"), "success");
    } catch {
      toast(t("copyFailed"), "error");
    }
  };
  const tools = [
    { label: t("copy"), icon: Copy, run: () => void copy() },
    { label: t("save"), icon: Download, run: () => downloadBlob(new Blob([text()], { type: "text/plain" }), `${fileName}-${Date.now()}.txt`) },
    { label: t("clear"), icon: Trash2, run: onClear },
  ];
  return (
    <FcPage
      readsOnly={readsOnly}
      id="cli"
      title={title}
      help={help}
      actions={
        <>
          <span className="flex items-center gap-2 text-xs text-text-tertiary">
            <span className={cn("size-2 rounded-full", live ? "bg-status-success" : "bg-border-strong")} />
            {status}
          </span>
          {tools.map(({ label, icon: Icon, run }) => (
            <Button key={label} variant="ghost" size="icon" aria-label={label} title={label} disabled={empty} onClick={run}><Icon size={14} aria-hidden /></Button>
          ))}
        </>
      }
    >
      <FillPage className="gap-2!">{children}</FillPage>
    </FcPage>
  );
}

/** The box the output is in; the caller fills and scrolls it. */
export const OUTPUT = "min-h-0 flex-1 overflow-y-auto rounded-lg border border-border-default bg-media p-3 font-mono text-xs text-on-media";

export function CommandLine({ prompt, placeholder, disabled, onSend }: {
  prompt: string;
  placeholder: string;
  disabled: boolean;
  onSend: (command: string) => void;
}) {
  const t = useTranslations("fcConsole");
  const [command, setCommand] = useState("");
  /** Newest first. */
  const [sent, setSent] = useState<readonly string[]>([]);
  const [at, setAt] = useState(-1);

  const send = () => {
    const line = command.trim();
    if (!line) return;
    onSend(line);
    setSent((lines) => [line, ...lines.filter((l) => l !== line)].slice(0, HISTORY));
    setAt(-1);
    setCommand("");
  };
  const walk = (e: KeyboardEvent) => {
    const step = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = Math.max(-1, Math.min(sent.length - 1, at + step));
    setAt(next);
    setCommand(next < 0 ? "" : sent[next]);
  };
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-border-default bg-bg-tertiary px-2 font-mono text-xs focus-within:border-accent-primary">
        <span className="text-accent-primary">{prompt}</span>
        <input
          type="text"
          aria-label={t("command")}
          value={command}
          disabled={disabled}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setCommand(e.target.value);
            setAt(-1);
          }}
          onKeyDown={walk}
          className="min-w-0 flex-1 bg-transparent text-text-primary outline-none placeholder:text-text-tertiary"
        />
      </label>
      <Button type="submit" variant="secondary" disabled={disabled || !command.trim()}>{t("send")}</Button>
    </form>
  );
}
