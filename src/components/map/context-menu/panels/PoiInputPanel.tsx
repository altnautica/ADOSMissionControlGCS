/**
 * @module map/context-menu/panels/PoiInputPanel
 * @description POI label input sub-panel inside the right-click menu.
 * Operator types a marker name and confirms.
 * @license GPL-3.0-only
 */

"use client";

import { forwardRef } from "react";
import { useTranslations } from "next-intl";

interface PoiInputPanelProps {
  label: string;
  setLabel: (s: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export const PoiInputPanel = forwardRef<HTMLInputElement, PoiInputPanelProps>(
  function PoiInputPanel({ label, setLabel, onConfirm, onCancel }, ref) {
    const t = useTranslations("flightMap.menu");
    return (
      <div className="px-3 py-2 border-b border-border-default">
        <div className="text-2xs font-mono text-text-secondary mb-1.5">{t("poi.title")}</div>
        <div className="flex gap-1">
          <input
            ref={ref}
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onConfirm();
              if (e.key === "Escape") onCancel();
            }}
            placeholder={t("poi.placeholder")}
            aria-label={t("poi.title")}
            className="flex-1 px-1.5 py-0.5 text-2xs font-mono bg-bg-tertiary border border-border-default rounded text-text-primary focus:border-accent-primary focus:outline-none placeholder:text-text-tertiary/50"
          />
          <button
            onClick={onConfirm}
            className="px-2 py-0.5 text-2xs font-mono font-semibold bg-accent-primary/20 border border-accent-primary/40 text-accent-primary rounded hover:bg-accent-primary/30 cursor-pointer"
          >
            {t("poi.add")}
          </button>
        </div>
      </div>
    );
  },
);
