/**
 * @module map/context-menu/panels/RallyAltitudePanel
 * @description Rally point sub-panel inside the right-click menu. The operator
 * confirms the loiter altitude (defaulted from the vehicle's return altitude)
 * before the point is added and the rally set is uploaded.
 * @license GPL-3.0-only
 */

"use client";

import { useTranslations } from "next-intl";
import { blurOnWheel } from "@/components/ui/number-input-guard";

interface RallyAltitudePanelProps {
  /** Altitude field text, metres relative to home. */
  alt: string;
  setAlt: (alt: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function RallyAltitudePanel({ alt, setAlt, onConfirm, onCancel }: RallyAltitudePanelProps) {
  const t = useTranslations("flightMap.menu");
  const valid = Number(alt) > 0;
  return (
    <div className="px-3 py-2 border-b border-border-default">
      <div className="text-2xs font-mono text-text-secondary mb-1.5">{t("rally.title")}</div>
      <div className="flex items-center gap-2 mb-2">
        <label className="text-2xs text-text-tertiary w-12">{t("rally.altitude")}</label>
        <input
          type="number"
          onWheel={blurOnWheel}
          value={alt}
          onChange={(e) => setAlt(e.target.value)}
          min={1}
          step={5}
          placeholder={t("rally.placeholder")}
          aria-label={t("rally.altitude")}
          className="flex-1 px-1.5 py-0.5 text-2xs font-mono bg-bg-tertiary border border-border-default rounded text-text-primary focus:border-accent-primary focus:outline-none"
        />
        <span className="text-2xs text-text-tertiary">{t("rally.unit")}</span>
      </div>
      <div className="flex gap-1">
        <button
          onClick={onConfirm}
          disabled={!valid}
          className="flex-1 px-2 py-1 text-2xs font-mono font-semibold bg-accent-primary/20 border border-accent-primary/40 text-accent-primary rounded hover:bg-accent-primary/30 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {t("rally.add")}
        </button>
        <button
          onClick={onCancel}
          className="px-2 py-1 text-2xs font-mono text-text-tertiary border border-border-default rounded hover:text-text-primary cursor-pointer"
        >
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}
