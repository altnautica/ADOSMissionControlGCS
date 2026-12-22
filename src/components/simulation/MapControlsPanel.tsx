/**
 * @module MapControlsPanel
 * @description Map options for the 3D views: imagery, quality, terrain
 * exaggeration, and the layers drawn over the globe.
 * Positioned in the top-left corner of the viewer.
 * @license GPL-3.0-only
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { FloatingPanel } from "@/components/ui/floating-panel";
import { HelpTip } from "@/components/ui/help-tip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings-store";

/** Viewport width from which the panel starts open. */
export const MAP_CONTROLS_OPEN_MIN_WIDTH = 1200;

function startsOpen(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia(`(min-width: ${MAP_CONTROLS_OPEN_MIN_WIDTH}px)`).matches;
}

interface MapControlsPanelProps {
  hasIonToken: boolean;
  /** Corner placement classes; defaults to the top-left corner. */
  placement?: string;
}

export function MapControlsPanel({ hasIonToken, placement = "top-4 left-4" }: MapControlsPanelProps) {
  const t = useTranslations("simulate");
  // On a narrow window the open panel covers the HUD and the view, so it
  // starts collapsed there; the header opens it.
  const [open, setOpen] = useState(startsOpen);

  return (
    <FloatingPanel padded={false} layer="overlay" className={cn(open && "w-56", placement)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-xs font-medium text-text-primary focus-ring"
      >
        {t("mapOptions")}
        <ChevronDown
          size={14}
          aria-hidden
          className={cn("text-text-tertiary transition-transform duration-press", open && "rotate-180")}
        />
      </button>
      {open && <MapOptions hasIonToken={hasIonToken} />}
    </FloatingPanel>
  );
}

function MapOptions({ hasIonToken }: { hasIonToken: boolean }) {
  const t = useTranslations("simulate");
  const imageryMode = useSettingsStore((s) => s.cesiumImageryMode);
  const setImageryMode = useSettingsStore((s) => s.setCesiumImageryMode);
  const quality = useSettingsStore((s) => s.cesiumQuality);
  const setQuality = useSettingsStore((s) => s.setCesiumQuality);
  const buildingsEnabled = useSettingsStore((s) => s.cesiumBuildingsEnabled);
  const setBuildingsEnabled = useSettingsStore((s) => s.setCesiumBuildingsEnabled);
  const terrainExaggeration = useSettingsStore((s) => s.terrainExaggeration);
  const setTerrainExaggeration = useSettingsStore((s) => s.setTerrainExaggeration);
  const showLabels = useSettingsStore((s) => s.showPathLabels);
  const setShowLabels = useSettingsStore((s) => s.setShowPathLabels);
  const showCameraTriggers = useSettingsStore((s) => s.showCameraTriggers);
  const setShowCameraTriggers = useSettingsStore((s) => s.setShowCameraTriggers);
  const roundedTurns = useSettingsStore((s) => s.roundedTurnsPreview);
  const setRoundedTurns = useSettingsStore((s) => s.setRoundedTurnsPreview);

  return (
    <div className="flex flex-col gap-2.5 px-3 pb-3">
      <SegmentedControl
        stretch
        size="sm"
        ariaLabel={t("imagery")}
        value={imageryMode}
        onChange={setImageryMode}
        options={[
          { value: "dark", label: t("dark") },
          { value: "satellite", label: t("satellite") },
        ]}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-text-secondary">{t("quality")}</span>
        <SegmentedControl
          size="sm"
          ariaLabel={t("quality")}
          value={quality}
          onChange={setQuality}
          options={[
            { value: "balanced", label: t("qualityBalanced") },
            { value: "high", label: t("qualityHigh") },
          ]}
        />
      </div>
      <div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-text-secondary">{t("terrain")}</span>
          <span className="font-mono text-text-primary tabular-nums">{terrainExaggeration}×</span>
        </div>
        <Slider
          label={t("terrain")}
          min={1}
          max={5}
          step={0.5}
          value={terrainExaggeration}
          valueText={`${terrainExaggeration}×`}
          onChange={setTerrainExaggeration}
        />
      </div>
      <OptionRow
        label={t("buildings")}
        checked={buildingsEnabled}
        onChange={setBuildingsEnabled}
        disabled={!hasIonToken}
        help={hasIonToken ? undefined : t("requiresCesiumIonToken")}
      />
      <OptionRow label={t("labels")} checked={showLabels} onChange={setShowLabels} />
      <OptionRow label={t("cameraTriggers")} checked={showCameraTriggers} onChange={setShowCameraTriggers} />
      <OptionRow
        label={t("roundedTurns.label")}
        checked={roundedTurns}
        onChange={setRoundedTurns}
        help={t("roundedTurns.hint")}
      />
    </div>
  );
}

function OptionRow({
  help,
  ...toggle
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  help?: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Toggle {...toggle} className="flex-1" />
      {/* Kept in the row's flow so every switch ends on the same line. */}
      <span className="flex w-4 shrink-0">{help && <HelpTip subject={toggle.label}>{help}</HelpTip>}</span>
    </div>
  );
}
