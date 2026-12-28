"use client";

/**
 * @module video-wall/WallControls
 * @description The right end of the wall's one toolbar row: how many pictures
 * play and what decodes them, the layout, the keys and the page.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";
import { Select } from "@/components/ui/select";
import { useUiPrefsStore, WALL_LAYOUTS, type WallLayout } from "@/stores/ui-prefs-store";
import { combinedDecoder } from "./viewer-protection";
import { useWallPlaybackStore } from "./wall-playback-store";

const DECODER_LABEL = {
  hardware: "decodingHardware",
  software: "decodingSoftware",
  mixed: "decodingMixed",
} as const;

function PlaybackSummary() {
  const t = useTranslations("commandFleet");
  const playing = useWallPlaybackStore((s) => s.wanted.size - s.held.size);
  const held = useWallPlaybackStore((s) => s.held.size);
  const decoder = useWallPlaybackStore((s) => combinedDecoder(Object.values(s.statsByDevice)));
  return (
    <p className="flex gap-3 text-2xs text-text-tertiary tabular-nums">
      <span>{t("playing", { count: playing })}</span>
      {held > 0 && <span className="text-status-warning">{t("heldCount", { count: held })}</span>}
      {decoder && <span>{t(DECODER_LABEL[decoder])}</span>}
    </p>
  );
}

export function WallControls({
  page,
  pages,
  onPage,
  onLayout,
  showLayout,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  onLayout: (layout: WallLayout) => void;
  /** False where the wall is a scrolling list. */
  showLayout: boolean;
}) {
  const t = useTranslations("commandFleet");
  const layout = useUiPrefsStore((s) => s.wallLayout);
  return (
    <div className="ml-auto flex items-center gap-3">
      <PlaybackSummary />
      {showLayout && (
        <>
          <Select
            compact
            ariaLabel={t("layout")}
            className="w-24"
            value={layout}
            options={WALL_LAYOUTS.map((id) => ({ value: id, label: id === "auto" ? t("layoutAuto") : id }))}
            onChange={(value) => {
              const next = WALL_LAYOUTS.find((id) => id === value);
              if (next) onLayout(next);
            }}
          />
          <HelpTip subject={t("title")}>{t("wallHelp")}</HelpTip>
          {/* Always there, so a page more or less never moves the row. */}
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("previousPage")}
              title={t("previousPage")}
              disabled={page === 0}
              onClick={() => onPage(page - 1)}
              icon={<ChevronLeft size={16} aria-hidden />}
            />
            <span className="min-w-8 text-center text-xs text-text-secondary tabular-nums">
              {t("pageOf", { page: page + 1, pages })}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("nextPage")}
              title={t("nextPage")}
              disabled={page >= pages - 1}
              onClick={() => onPage(page + 1)}
              icon={<ChevronRight size={16} aria-hidden />}
            />
          </div>
        </>
      )}
    </div>
  );
}
