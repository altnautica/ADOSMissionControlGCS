"use client";

/**
 * @module diagnostics/FrameInspector
 * @description The newest raw frames in both directions, byte for byte.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { EmptyNote, LIST_BOX, LIST_TABLE } from "@/components/fc/workbench/full-page";
import { RAW_HEX_RETAIN, useDiagnosticsStore } from "@/stores/diagnostics-store";

const SHOWN = 50;

export function FrameInspector() {
  const t = useTranslations("fcLive");
  // The log ring is mutated in place; the version is what changes.
  const version = useDiagnosticsStore((s) => s._version);
  const frames = useMemo(() => {
    void version;
    // Only the newest `RAW_HEX_RETAIN` entries can carry bytes at all.
    return useDiagnosticsStore.getState().messageLog.last(RAW_HEX_RETAIN).filter((m) => m.rawHex).slice(-SHOWN).reverse();
  }, [version]);

  if (frames.length === 0) return <EmptyNote>{t("noFrames")}</EmptyNote>;
  return (
    <div className={LIST_BOX}>
      <table className={LIST_TABLE}>
        <thead><tr><th>{t("time")}</th><th>{t("direction")}</th><th>{t("message")}</th><th className="text-right!">{t("id")}</th><th className="text-right!">{t("length")}</th><th className="w-full">{t("bytes")}</th></tr></thead>
        <tbody>
          {frames.map((frame, i) => (
            <tr key={`${frame.timestamp}-${i}`} className="align-baseline">
              <td className="font-mono tabular-nums text-text-tertiary">{new Date(frame.timestamp).toLocaleTimeString("en-GB")}</td>
              <td className="text-text-secondary">{frame.direction === "in" ? t("received") : t("sent")}</td>
              <td className="text-text-primary">{frame.msgName}</td>
              <td className="text-right font-mono tabular-nums text-text-secondary">{frame.msgId}</td>
              <td className="text-right font-mono tabular-nums text-text-secondary">{frame.size}</td>
              <td className="break-all font-mono text-2xs text-text-tertiary">{frame.rawHex}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
