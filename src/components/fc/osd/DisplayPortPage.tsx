"use client";

/**
 * @module fc/osd/DisplayPortPage
 * @description The picture Betaflight or iNav sends to digital goggles, rebuilt from its
 * drawing commands, to check a layout without them.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { OsdPicture } from "@/components/fc/visuals/OsdVisual";
import { cn } from "@/lib/utils";
import { useIsFresh } from "@/stores/clock-store";
import { useDisplayPortStore } from "@/stores/displayport-store";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";


export function DisplayPortPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const protocol = useDroneManager(selectSelectedProtocol);
  const { lines, cols, rows, resolutionLabel, lastFrameAt, attach, detach } = useDisplayPortStore();
  // Attached afresh to another drone, so the last one's picture never stays.
  useEffect(() => {
    if (protocol) attach(protocol);
    return detach;
  }, [protocol, attach, detach]);
  const fresh = useIsFresh(lastFrameAt);
  const status = lastFrameAt === null ? "waiting" : fresh ? "live" : "stale";
  return (
    <FcPage
      id="displayport-osd"
      title={tPage("goggles")}
      help={tPage("gogglesHelp")}
      actions={
        <span className="flex items-center gap-2 text-xs text-text-tertiary">
          <span className={cn("size-2 rounded-full", status === "live" ? "bg-status-success" : status === "stale" ? "bg-status-warning" : "bg-border-strong")} />
          {t(`picture.${status}`)}
          {lastFrameAt !== null && <span className="font-mono">{resolutionLabel}</span>}
        </span>
      }
    >
      <div className={cn("relative mx-auto aspect-[4/3] w-full max-w-[min(64rem,104dvh)]", status === "stale" && "opacity-50")}>
        {/* One text per character: the font is narrower than a cell, so words drawn whole would drift off the grid. */}
        <OsdPicture label={t("gogglePicture")} cols={cols} rows={rows} items={lines.flatMap((line, row) => [...line.matchAll(/\S/g)].map(({ 0: text, index: col }) => ({ id: `${row}:${col}`, col, row, text })))} />
        {status === "waiting" && <p className="absolute inset-0 grid place-items-center text-ui text-on-media/80">{t("noPicture")}</p>}
      </div>
    </FcPage>
  );
}
