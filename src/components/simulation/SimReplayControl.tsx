/**
 * @module SimReplayControl
 * @description Compact control for loading a recorded flight log (.bin / .log /
 * .tlog / .ulg) whose actual flown path is overlaid on the planned mission by
 * {@link ActualPathEntity}. Shows the loaded log name + point count and a
 * Clear button, or why a file could not be read. Delegates parsing to the
 * sim-replay store — nothing is drawn until a log with real GPS positions loads.
 * @license GPL-3.0-only
 */

"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { FileUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";
import {
  useSimReplayStore,
  type SimReplayError,
  type SimReplayErrorCode,
} from "@/stores/sim-replay-store";

/** Map a store error code to its translation key under `simulate.replay.*`. */
const ERROR_KEY: Record<SimReplayErrorCode, string> = {
  unsupported: "errorUnsupported",
  truncated: "errorTruncated",
  "no-positions": "errorNoPositions",
  "parse-failed": "errorParseFailed",
};

/**
 * The operator-facing sentence for a typed replay error. Only `truncated`
 * carries a value into its message — the byte offset where the log ran out,
 * which is what tells the operator the flight was cut short rather than the
 * file being unreadable.
 */
function errorText(
  error: SimReplayError,
  t: (key: string, values?: Record<string, string | number>) => string,
): string {
  if (error.code === "truncated") {
    return t("errorTruncated", { offset: error.offset });
  }
  return t(ERROR_KEY[error.code]);
}

export function SimReplayControl() {
  const t = useTranslations("simulate.replay");
  const track = useSimReplayStore((s) => s.track);
  const error = useSimReplayStore((s) => s.error);
  const loadFromFile = useSimReplayStore((s) => s.loadFromFile);
  const clear = useSimReplayStore((s) => s.clear);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void loadFromFile(file);
    // Reset so re-selecting the same file fires onChange again.
    e.target.value = "";
  };

  return (
    <div className="flex flex-col gap-1 py-2 pr-2 pl-3">
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 truncate text-xs text-text-primary">{t("label")}</span>
        <HelpTip subject={t("label")}>{t("emptyHint")}</HelpTip>
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto"
          icon={track ? <X size={14} /> : <FileUp size={14} />}
          aria-label={track ? t("clear") : t("chooseFile")}
          title={track ? t("clear") : t("chooseFile")}
          onClick={track ? clear : () => inputRef.current?.click()}
        />
      </div>
      <input ref={inputRef} type="file" accept=".bin,.log,.tlog,.ulg" onChange={handleFile} className="hidden" />
      {track ? (
        <p className="truncate text-2xs text-text-tertiary" title={track.name}>
          {t("loaded", { name: track.name, count: track.positions.length })}
        </p>
      ) : (
        error && <p role="alert" className="text-2xs text-status-warning">{errorText(error, t)}</p>
      )}
    </div>
  );
}
