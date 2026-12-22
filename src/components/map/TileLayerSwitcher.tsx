/**
 * @module TileLayerSwitcher
 * @description Replaces the static TileLayer with a switchable tile source.
 * Renders the active basemap through `BasemapLayer` (resolved by
 * `useBasemap`) and a small control button to pick between the built-in
 * basemaps and an operator-supplied ("custom") tile server. The catalog
 * itself lives in `@/lib/tile-math` so the picker, the minimap selector and
 * the offline downloader cannot drift. Persists selection to settings-store.
 * Tiles are cached by the service worker (`public/sw.js`). Also carries the
 * no-fly zone overlay toggle.
 * @license GPL-3.0-only
 */

"use client";

import { useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { useSettingsStore, type MapTileSource } from "@/stores/settings-store";
import {
  BASEMAP_ORDER,
  validateTileUrlTemplate,
} from "@/lib/tile-math";
import { useBasemap } from "@/hooks/use-basemap";
import { useFieldPackStore } from "@/stores/field-pack-store";
import { CustomTileSourceEditor } from "./CustomTileSourceEditor";
import { BasemapLayer } from "./BasemapLayer";
import { NoFlyZoneOverlay } from "./NoFlyZoneOverlay";
import type { NoFlyDataState } from "./NoFlyZoneOverlay";
import { NO_FLY_ZONES_BY_REGION, noFlyZonesForRegion } from "@/lib/no-fly-zones";
import { COMMON_REGIONS, normalizeRegionCode } from "@/lib/operating-region";
import { Select } from "@/components/ui/select";
import { BasemapSwitcher } from "./BasemapSwitcher";
import { MapControl } from "./MapControl";
import { useTranslations } from "next-intl";
import { Layers } from "lucide-react";

interface TileLayerSwitcherProps {
  showControls?: boolean;
  /** Draw the control into this element of the host's own controls instead of
   *  the map's top right corner. Null while the host has not mounted it. */
  controlSlot?: HTMLElement | null;
}

export function TileLayerSwitcher({ showControls = true, controlSlot }: TileLayerSwitcherProps) {
  const t = useTranslations("basemap");
  const setSource = useSettingsStore((s) => s.setMapTileSource);
  const basemap = useBasemap();
  const { source, fieldPack, usablePacks } = basemap;
  const showNfz = useSettingsStore((s) => s.showNoFlyZones);
  const setShowNfz = useSettingsStore((s) => s.setShowNoFlyZones);
  const noFlyRegion = useSettingsStore((s) => s.noFlyRegion);
  const setNoFlyRegion = useSettingsStore((s) => s.setNoFlyRegion);
  const [nfzState, setNfzState] = useState<NoFlyDataState>("no-region");
  const [showPicker, setShowPicker] = useState(false);

  const customTileUrl = useSettingsStore((s) => s.customTileUrl);
  const setSelectedPack = useFieldPackStore((s) => s.setSelectedPack);
  const order = basemap.fieldPackOffered ? [...BASEMAP_ORDER, "field-pack" as const] : BASEMAP_ORDER;

  const handleSelect = useCallback((s: MapTileSource) => {
    setSource(s);
    // Custom keeps the popover open: the editor below is where the operator
    // types the URL, and closing on select would hide it immediately.
    if (s !== "custom") setShowPicker(false);
  }, [setSource]);

  const control = (
    <div className="pointer-events-auto relative">
      <button
        type="button"
        onClick={() => setShowPicker((v) => !v)}
        aria-expanded={showPicker}
        className="flex min-h-7 items-center gap-1.5 rounded-md border border-border-default bg-bg-secondary/90 px-2 text-2xs text-text-secondary shadow-popover backdrop-blur-md transition-colors hover:text-text-primary"
        title={t("switch")}
      >
        <Layers size={12} aria-hidden="true" />
        {t(`name.${source}`)}
      </button>
      {showPicker && (
        <div className="absolute right-0 top-full z-10 mt-1 flex w-72 flex-col gap-1 rounded-md border border-border-default bg-bg-secondary p-1 shadow-popover">
          {/* Shared segmented basemap switcher (matches the simulate view). */}
          <BasemapSwitcher
            stretch
            value={source}
            onChange={(v) => handleSelect(v as MapTileSource)}
            options={order.map((s) => ({ value: s, label: t(`name.${s}`) }))}
          />
          {source === "field-pack" && fieldPack && (
            <div className="flex flex-col gap-1 px-1 pb-1">
              <span className="px-1 text-2xs text-text-secondary">
                {t("fieldPackActive", { name: fieldPack.name })}
              </span>
              {usablePacks.length > 1 && (
                <Select
                  value={fieldPack.name}
                  onChange={(v) => setSelectedPack(v)}
                  options={usablePacks.map((p) => ({ value: p.name, label: p.name }))}
                  ariaLabel={t("fieldPackSelect")}
                />
              )}
            </div>
          )}
          {source === "field-pack" && !fieldPack && (
            <span className="px-1 text-2xs text-status-warning">
              {t("fieldPackUnreachable")}
            </span>
          )}
          {/* Operator-supplied tile server. Editing it here keeps the
              whole flow on the map; /config/data mounts the same editor. */}
          {source === "custom" && (
            <>
              <CustomTileSourceEditor className="px-1 pb-1" />
              {validateTileUrlTemplate(customTileUrl) !== null && (
                <span className="px-1 text-2xs text-status-warning">
                  {t("customInvalid")}
                </span>
              )}
            </>
          )}
          {/* NFZ toggle */}
          <button
            onClick={() => setShowNfz(!showNfz)}
            type="button"
            aria-pressed={showNfz}
            className={`w-full px-3 py-1.5 text-2xs transition-colors rounded-sm ${
              showNfz
                ? "text-status-error bg-status-error/10"
                : "text-text-secondary hover:text-text-primary hover:bg-bg-tertiary"
            }`}
          >
            {t("noFlyZones")}
          </button>
          {/* What the layer resolved to, and the region it used. Without
              this an operator cannot tell an empty dataset from clear
              airspace, which is the failure this replaces. */}
          {showNfz && (
            <div className="flex flex-col gap-1 px-1 pb-1">
              <Select
                value={noFlyRegion ?? ""}
                onChange={(v) =>
                  setNoFlyRegion(v === "" ? null : normalizeRegionCode(v))
                }
                options={[
                  { value: "", label: t("regionNotSet") },
                  ...COMMON_REGIONS.map((r) => ({
                    value: r.code,
                    label: `${r.code} — ${r.name}`,
                    description:
                      NO_FLY_ZONES_BY_REGION[r.code]?.coverage ??
                      t("regionNoData"),
                  })),
                ]}
              />
              <span className="px-1 text-2xs text-text-secondary">
                {nfzState === "drawn"
                  ? t("noFlyDrawn", { region: noFlyRegion ?? "", coverage: noFlyZonesForRegion(noFlyRegion)?.coverage ?? "" })
                  : nfzState === "no-region"
                    ? t("noFlyNoRegion")
                    : t("noFlyNoData", { region: noFlyRegion ?? "" })}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      <BasemapLayer basemap={basemap} />

      {/* No-fly zone overlay. It draws only for a region this build carries
          data for, and reports what it resolved to so the control below can
          say "no data" instead of leaving an empty layer reading as clear. */}
      <NoFlyZoneOverlay
        visible={showControls && showNfz}
        region={noFlyRegion}
        onDataState={setNfzState}
      />

      {showControls &&
        (controlSlot !== undefined ? (
          controlSlot && createPortal(control, controlSlot)
        ) : (
          <MapControl className="leaflet-top leaflet-right">
            <div className="leaflet-control" style={{ marginTop: 10, marginRight: 10 }}>
              {control}
            </div>
          </MapControl>
        ))}
    </>
  );
}
