"use client";

/**
 * @module fc/scripts/ScriptOutput
 * @description What scripts print. `gcs:send_text()` arrives as an ordinary
 * vehicle message, so other messages are here too unless they are filtered out
 * by their wording.
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import type { DroneProtocol } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";

const MAX_LINES = 200;
/** Words a script, or the engine that runs it, uses. A guess: scripts can print anything. */
const FROM_SCRIPT = /lua|script|out of memory|heap|instruction count/i;
/** By MAV_SEVERITY: errors and worse, then warnings. */
const TONES = ["text-status-error", "text-status-error", "text-status-error", "text-status-error", "text-status-warning"];

interface Line {
  id: number;
  severity: number;
  text: string;
}

export function ScriptOutput() {
  const t = useTranslations("fcScripts");
  const protocol = useDroneManager(selectSelectedProtocol);
  // Kept with the link they came from, so another drone starts empty.
  const [heard, setHeard] = useState<{ link: DroneProtocol; lines: readonly Line[] } | null>(null);
  const [scriptsOnly, setScriptsOnly] = useState(false);
  const nextId = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => protocol?.onStatusText(({ severity, text }) => {
    const line = { id: nextId.current++, severity, text };
    setHeard((prev) => ({ link: protocol, lines: [...(prev?.link === protocol ? prev.lines : []), line].slice(-MAX_LINES) }));
  }), [protocol]);

  const all = heard?.link === protocol && heard ? heard.lines : [];
  const lines = scriptsOnly ? all.filter((l) => FROM_SCRIPT.test(l.text)) : all;
  const newest = lines.at(-1)?.id;
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [newest]);

  return (
    <Card
      title={t("output")}
      help={t("outputHelp")}
      className="min-h-80"
      trailing={
        <>
          <Toggle label={t("scriptsOnly")} checked={scriptsOnly} onChange={setScriptsOnly} />
          <Button variant="ghost" size="icon" aria-label={t("clearOutput")} title={t("clearOutput")} disabled={all.length === 0} onClick={() => setHeard(null)}><Trash2 size={14} aria-hidden /></Button>
        </>
      }
    >
      <div ref={box} className="min-h-0 flex-1 basis-0 overflow-y-auto rounded-md bg-media p-3 font-mono text-xs text-on-media">
        {lines.length === 0 && <p className="text-on-media/70">{scriptsOnly && all.length > 0 ? t("noScriptOutput") : t("noOutput")}</p>}
        {lines.map(({ id, severity, text }) => <p key={id} className={cn("break-words leading-5", TONES[severity])}>{text}</p>)}
      </div>
    </Card>
  );
}
