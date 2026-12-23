/**
 * @module OverlayPanel
 * @description Slide-out panel for managing KML/KMZ overlay files.
 * Upload, toggle visibility, adjust opacity, and remove overlays.
 * @license GPL-3.0-only
 */
"use client";

import { useRef, useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { useOverlayStore, type KmlOverlay } from "@/stores/overlay-store";
import { RasterImportControl } from "@/components/planner/RasterImportControl";
import { parseKML } from "@/lib/formats/kml-parser";
import { parseKMZ } from "@/lib/formats/kmz-handler";
import { X, Eye, EyeOff, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FloatingPanel } from "@/components/ui/floating-panel";
import { Slider } from "@/components/ui/slider";
import { randomId } from "@/lib/utils";

interface OverlayPanelProps {
  onClose: () => void;
}

export function OverlayPanel({ onClose }: OverlayPanelProps) {
  const overlays = useOverlayStore((s) => s.overlays);
  const addOverlay = useOverlayStore((s) => s.addOverlay);
  const removeOverlay = useOverlayStore((s) => s.removeOverlay);
  const toggleVisibility = useOverlayStore((s) => s.toggleVisibility);
  const setOpacity = useOverlayStore((s) => s.setOpacity);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const t = useTranslations("planner.overlays");

  const [parseError, setParseError] = useState<"noGeometry" | "parseFailed" | null>(null);
  const [removing, setRemoving] = useState<KmlOverlay | null>(null);

  const handleFileSelect = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target;
      const file = input.files?.[0];
      if (!file) return;
      setParseError(null);

      try {
        const result = /\.kmz$/i.test(file.name)
          ? await parseKMZ(file)
          : parseKML(await file.text());

        if (result.polygons.length === 0 && result.paths.length === 0 && result.points.length === 0) {
          setParseError("noGeometry");
          return;
        }

        const overlay: KmlOverlay = {
          id: randomId(),
          name: result.name || file.name.replace(/\.(kml|kmz)$/i, ""),
          visible: true,
          opacity: 0.7,
          polygons: result.polygons,
          paths: result.paths,
          points: result.points,
          style: {
            lineColor: result.style.lineColor,
            fillColor: result.style.fillColor,
            lineWidth: result.style.lineWidth,
          },
        };

        addOverlay(overlay);
      } catch (err) {
        console.error("Failed to parse KML/KMZ:", err);
        setParseError("parseFailed");
      } finally {
        // Cleared on every path so the same file can be chosen again.
        input.value = "";
      }
    },
    [addOverlay],
  );

  return (
    <FloatingPanel layer="popover" padded={false} className="top-24 left-14 w-64 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between py-1.5 pr-1.5 pl-3 border-b border-border-default">
        <span className="text-xs font-medium text-text-primary">{t("title")}</span>
        <button
          type="button"
          onClick={onClose}
          className="flex size-7 items-center justify-center rounded-md text-text-tertiary hover:bg-bg-tertiary hover:text-text-primary transition-colors cursor-pointer focus-ring"
          aria-label={t("close")}
        >
          <X size={14} aria-hidden />
        </button>
      </div>

      {/* Overlay list */}
      <div className="max-h-[280px] overflow-y-auto">
        {overlays.length === 0 ? (
          <div className="px-3 py-4 text-center">
            <p className="text-2xs text-text-tertiary">
              {t("empty")}
            </p>
          </div>
        ) : (
          <div className="flex flex-col">
            {overlays.map((overlay) => (
              <OverlayItem
                key={overlay.id}
                overlay={overlay}
                onToggle={() => toggleVisibility(overlay.id)}
                onRemove={() => setRemoving(overlay)}
                onOpacityChange={(v) => setOpacity(overlay.id, v)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Error */}
      {parseError && (
        <div className="px-3 py-1.5 bg-status-error/10 border-t border-status-error/30">
          <span className="text-2xs text-status-error">{t(parseError)}</span>
        </div>
      )}

      {/* Add button */}
      <div className="px-3 py-2 border-t border-border-default">
        <input
          ref={fileInputRef}
          type="file"
          accept=".kml,.kmz"
          onChange={handleFileSelect}
          className="hidden"
        />
        <Button
          variant="secondary"
          size="sm"
          icon={<Upload size={12} />}
          onClick={() => fileInputRef.current?.click()}
          className="w-full"
        >
          {t("add")}
        </Button>
      </div>

      <RasterImportControl />
      <ConfirmDialog
        open={removing !== null}
        title={t("remove")}
        message={t("removeConfirm", { name: removing?.name ?? "" })}
        confirmLabel={t("remove")}
        variant="danger"
        onConfirm={() => {
          if (removing) removeOverlay(removing.id);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
    </FloatingPanel>
  );
}

function OverlayItem({
  overlay,
  onToggle,
  onRemove,
  onOpacityChange,
}: {
  overlay: KmlOverlay;
  onToggle: () => void;
  onRemove: () => void;
  onOpacityChange: (v: number) => void;
}) {
  const t = useTranslations("planner.overlays");
  const tCommon = useTranslations("common");
  const featureCount =
    overlay.polygons.length + overlay.paths.length + overlay.points.length;
  // The slider moves a local draft; the store (and its persisted copy) is
  // written once when the drag or key press ends.
  const [draft, setDraft] = useState<number | null>(null);
  const percent = draft ?? Math.round(overlay.opacity * 100);
  const commit = () => {
    if (draft === null) return;
    onOpacityChange(draft / 100);
    setDraft(null);
  };

  return (
    <div className="px-3 py-2 border-b border-border-default last:border-b-0">
      <div className="flex items-center gap-2">
        {/* Color swatch */}
        <div
          className="w-3 h-3 rounded-sm shrink-0"
          style={{ backgroundColor: overlay.style.lineColor }}
        />

        {/* Name */}
        <span className="min-w-0 flex-1 truncate text-xs text-text-primary" title={overlay.name}>
          {overlay.name}
        </span>

        {/* Toggle visibility */}
        <button
          type="button"
          onClick={onToggle}
          className="flex size-6 items-center justify-center rounded-md text-text-tertiary hover:bg-bg-tertiary hover:text-text-primary transition-colors cursor-pointer focus-ring"
          aria-label={overlay.visible ? t("hide") : t("show")}
        >
          {overlay.visible ? <Eye size={14} aria-hidden /> : <EyeOff size={14} aria-hidden />}
        </button>

        {/* Remove */}
        <button
          type="button"
          onClick={onRemove}
          className="flex size-6 items-center justify-center rounded-md text-text-tertiary hover:bg-bg-tertiary hover:text-status-error transition-colors cursor-pointer focus-ring"
          title={t("remove")}
          aria-label={tCommon("deleteNamed", { name: overlay.name })}
        >
          <Trash2 size={14} aria-hidden />
        </button>
      </div>

      {/* Feature count + opacity slider */}
      <div className="flex items-center gap-2 mt-1">
        <span className="text-2xs text-text-tertiary shrink-0">
          {t("features", { count: featureCount })}
        </span>
        <Slider
          min={0}
          max={100}
          value={percent}
          label={t("opacity")}
          valueText={`${percent}%`}
          onChange={setDraft}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
        <span className="w-9 shrink-0 text-right text-2xs text-text-tertiary tabular-nums">{percent}%</span>
      </div>
    </div>
  );
}
