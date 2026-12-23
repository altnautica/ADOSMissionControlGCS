/**
 * @module map/CustomTileSourceEditor
 * @description Editor for the operator-supplied ("custom") basemap: tile URL
 * template, max zoom and attribution, plus a live load/error readout so a
 * broken self-hosted URL is diagnosable instead of a silent grey map. Drafts
 * are held locally and committed on Apply — writing per keystroke would tear
 * down and rebuild the Leaflet tile layer on every character. Imports no
 * Leaflet, so the settings page can mount it directly.
 * @license GPL-3.0-only
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  DEFAULT_CUSTOM_TILE_MAX_ZOOM,
  MAX_CUSTOM_TILE_MAX_ZOOM,
  MIN_CUSTOM_TILE_MAX_ZOOM,
  validateTileUrlTemplate,
} from "@/lib/tile-math";
import { cn } from "@/lib/utils";
import { useSettingsStore, type MapTileSource } from "@/stores/settings-store";
import { useTileHealthStore } from "@/stores/tile-health-store";
import { useHasMounted } from "@/hooks/use-has-mounted";

interface StoredSource {
  source: MapTileSource;
  url: string;
  maxZoom: number;
  attribution: string;
}

/** The typed zoom, or null when the map cannot use it. */
function parseZoom(text: string): number | null {
  const zoom = Number(text);
  return text.trim() !== "" &&
    Number.isInteger(zoom) &&
    zoom >= MIN_CUSTOM_TILE_MAX_ZOOM &&
    zoom <= MAX_CUSTOM_TILE_MAX_ZOOM
    ? zoom
    : null;
}

export function CustomTileSourceEditor({ className }: { className?: string }) {
  const t = useTranslations("basemap.custom");
  const { toast } = useToast();
  const source = useSettingsStore((s) => s.mapTileSource);
  const storedUrl = useSettingsStore((s) => s.customTileUrl);
  const storedMaxZoom = useSettingsStore((s) => s.customTileMaxZoom);
  const storedAttribution = useSettingsStore((s) => s.customTileAttribution);
  const setSource = useSettingsStore((s) => s.setMapTileSource);
  const setUrl = useSettingsStore((s) => s.setCustomTileUrl);
  const setMaxZoom = useSettingsStore((s) => s.setCustomTileMaxZoom);
  const setAttribution = useSettingsStore((s) => s.setCustomTileAttribution);

  const healthTemplate = useTileHealthStore((s) => s.template);
  const loaded = useTileHealthStore((s) => s.loaded);
  const errors = useTileHealthStore((s) => s.errors);
  const lastErrorUrl = useTileHealthStore((s) => s.lastErrorUrl);

  const [draftUrl, setDraftUrl] = useState(storedUrl);
  const [draftMaxZoom, setDraftMaxZoom] = useState(String(storedMaxZoom));
  const [draftAttribution, setDraftAttribution] = useState(storedAttribution);

  // The settings store rehydrates from IndexedDB after mount, so the first
  // render sees the empty defaults. Without this the editor showed a blank URL
  // for an operator who already had one configured. Re-syncing on a stored
  // change is safe: the only other writer is this component, which sets the
  // store to what the drafts should then hold.
  const [synced, setSynced] = useState({
    url: storedUrl,
    maxZoom: storedMaxZoom,
    attribution: storedAttribution,
  });
  if (
    synced.url !== storedUrl ||
    synced.maxZoom !== storedMaxZoom ||
    synced.attribution !== storedAttribution
  ) {
    setSynced({ url: storedUrl, maxZoom: storedMaxZoom, attribution: storedAttribution });
    setDraftUrl(storedUrl);
    setDraftMaxZoom(String(storedMaxZoom));
    setDraftAttribution(storedAttribution);
  }

  // Read the page protocol only after mount: the editor is server-rendered on
  // /config/data, and reading window during render is a hydration mismatch.
  const mounted = useHasMounted();
  const pageIsHttps = mounted && window.location.protocol === "https:";

  const urlProblem = validateTileUrlTemplate(draftUrl);
  const zoom = parseZoom(draftMaxZoom);
  const trimmed = draftUrl.trim();
  const blockedMixedContent =
    pageIsHttps &&
    /^http:\/\//i.test(trimmed) &&
    !/^http:\/\/(localhost|127\.|\[?::1\]?)/i.test(trimmed);
  const dirty =
    trimmed !== storedUrl ||
    zoom !== storedMaxZoom ||
    draftAttribution !== storedAttribution ||
    source !== "custom";

  const store = (next: StoredSource) => {
    setUrl(next.url);
    setMaxZoom(next.maxZoom);
    setAttribution(next.attribution);
    setSource(next.source);
  };

  const apply = () => {
    if (zoom === null) return;
    store({ source: "custom", url: draftUrl, maxZoom: zoom, attribution: draftAttribution });
    toast(t("inUse"), "success");
  };

  const remove = () => {
    const before: StoredSource = { source, url: storedUrl, maxZoom: storedMaxZoom, attribution: storedAttribution };
    store({
      source: source === "custom" ? "satellite" : source,
      url: "",
      maxZoom: DEFAULT_CUSTOM_TILE_MAX_ZOOM,
      attribution: "",
    });
    toast(t("removed"), "success", { action: { label: t("undo"), onClick: () => store(before) } });
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Input
        label={t("url")}
        value={draftUrl}
        onChange={(e) => setDraftUrl(e.target.value)}
        error={trimmed === "" || !urlProblem ? undefined : t(`problem.${urlProblem.key}`, { token: urlProblem.token ?? "" })}
        placeholder="http://localhost:8080/tiles/{z}/{x}/{y}.png"
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
      />
      <Input
        label={t("maxZoom")}
        type="number"
        min={MIN_CUSTOM_TILE_MAX_ZOOM}
        max={MAX_CUSTOM_TILE_MAX_ZOOM}
        value={draftMaxZoom}
        onChange={(e) => setDraftMaxZoom(e.target.value)}
        error={
          zoom === null
            ? t("zoomRange", { min: MIN_CUSTOM_TILE_MAX_ZOOM, max: MAX_CUSTOM_TILE_MAX_ZOOM })
            : undefined
        }
      />
      <Input
        label={t("attribution")}
        value={draftAttribution}
        onChange={(e) => setDraftAttribution(e.target.value)}
      />
      {/* A warning, not a validation error: http://localhost and http://127.*
          are potentially-trustworthy origins and load fine from an https page. */}
      {blockedMixedContent && (
        <span className="text-2xs text-status-warning leading-snug">{t("mixedContent")}</span>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          size="sm"
          className="flex-1"
          onClick={apply}
          disabled={urlProblem !== null || zoom === null || !dirty}
        >
          {t("use")}
        </Button>
        {storedUrl !== "" && (
          <Button variant="secondary" size="sm" onClick={remove}>
            {t("remove")}
          </Button>
        )}
      </div>
      {/* Only meaningful while the counters describe the persisted template —
          on the settings page with no map mounted they would read as stale. */}
      {healthTemplate === storedUrl && storedUrl !== "" && loaded + errors > 0 && (
        <span
          className={cn(
            "text-2xs font-mono",
            errors > 0 && loaded === 0 ? "text-status-error" : "text-text-tertiary",
          )}
        >
          {t("health", { loaded, errors })}
          {lastErrorUrl && <span className="block break-all">{t("lastError", { url: lastErrorUrl })}</span>}
        </span>
      )}
      <p className="text-2xs text-text-tertiary leading-snug">
        {t("help", { placeholders: "{z}, {x}, {y}", optional: "{s} (a/b/c), {r} (@2x)" })}
      </p>
    </div>
  );
}
