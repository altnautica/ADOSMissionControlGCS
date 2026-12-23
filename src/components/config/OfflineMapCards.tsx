"use client";

/**
 * @module config/OfflineMapCards
 * @description Map storage for Settings › Data: the tiles kept from browsing
 * and in downloaded areas with the browser storage they share, clearing each,
 * and the operator's own tile server.
 * @license GPL-3.0-only
 */

import { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Trash2, WifiOff } from "lucide-react";
import { CustomTileSourceEditor } from "@/components/map/CustomTileSourceEditor";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Meter } from "@/components/ui/meter";
import { SettingRow } from "@/components/ui/setting-row";
import { formatBytes } from "@/lib/tile-math";
import { getTileStorageStats, clearTileCache, type TileStorageStats } from "@/lib/tile-storage";

/** Cache Storage can stall (a busy disk, private mode); stop waiting after this. */
const CACHE_STATS_TIMEOUT_MS = 5_000;

function withTimeout<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  const timer = setTimeout(() => reject(new Error(message)), ms);
  work.then(resolve, reject).finally(() => clearTimeout(timer));
  return promise;
}

/** Past this share of the browser's quota the next recording may not fit. */
const STORAGE_WARN_FRACTION = 0.8;

const EMPTY_STATS: TileStorageStats = { runtimeTiles: 0, pinnedTiles: 0, usageBytes: null, quotaBytes: null };

type CacheKind = "runtime" | "pinned";

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Says maps come from the cache while this computer has no network. */
export function OfflineBanner() {
  const t = useTranslations("offlineMapManager");
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <div role="status" className="flex items-center gap-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
      <WifiOff size={14} aria-hidden />
      {t("offlineWarning")}
    </div>
  );
}

export function CustomMapCard() {
  const t = useTranslations("offlineMapManager");
  return (
    <Card title={t("customSourceTitle")}>
      <CustomTileSourceEditor />
    </Card>
  );
}

export function MapCacheCard() {
  const t = useTranslations("offlineMapManager");
  const [stats, setStats] = useState<TileStorageStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [cacheError, setCacheError] = useState<string | null>(null);
  const [clearing, setClearing] = useState<CacheKind | null>(null);
  const [asking, setAsking] = useState<CacheKind | null>(null);

  const refreshStats = useCallback(async () => {
    try {
      setStats(await withTimeout(getTileStorageStats(), CACHE_STATS_TIMEOUT_MS, t("cacheSilent")));
      setCacheError(null);
    } catch (err) {
      setCacheError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    refreshStats();
  }, [refreshStats]);

  const clear = async (which: CacheKind) => {
    setAsking(null);
    setClearing(which);
    try {
      await clearTileCache(which);
    } catch (err) {
      setCacheError(err instanceof Error ? err.message : String(err));
    } finally {
      await refreshStats();
      setClearing(null);
    }
  };

  const { usageBytes, quotaBytes } = stats;
  const hasUsage = usageBytes !== null && quotaBytes !== null && quotaBytes > 0;
  const row = (which: CacheKind, tiles: number) => (
    <SettingRow
      label={t(which === "runtime" ? "browsingLabel" : "downloadedLabel")}
      note={loading || cacheError ? undefined : t("tileCount", { count: tiles })}
    >
      <Button
        variant="secondary"
        size="sm"
        className="pointer-coarse:min-h-12"
        icon={<Trash2 size={12} />}
        loading={clearing === which}
        disabled={clearing !== null || tiles === 0}
        aria-label={t(which === "runtime" ? "clearRuntime" : "clearPinned")}
        onClick={() => setAsking(which)}
      >
        {t("clear")}
      </Button>
    </SettingRow>
  );

  return (
    <Card title={t("cacheTitle")} help={t("help")}>
      {/* Tiles share this origin's storage with plans and logs. */}
      <Meter
        label={t("storageLabel")}
        warn={STORAGE_WARN_FRACTION * 100}
        value={hasUsage ? (usageBytes / quotaBytes) * 100 : null}
        detail={hasUsage ? t("storageUsage", { used: formatBytes(usageBytes), quota: formatBytes(quotaBytes) }) : undefined}
      />
      {hasUsage && usageBytes / quotaBytes >= STORAGE_WARN_FRACTION && (
        <p role="alert" className="text-xs text-status-warning">{t("storageNearlyFull")}</p>
      )}
      {cacheError && <p role="alert" className="text-xs text-status-error">{t("unavailable", { error: cacheError })}</p>}
      {row("runtime", stats.runtimeTiles)}
      {row("pinned", stats.pinnedTiles)}
      <ConfirmDialog
        open={asking !== null}
        variant="danger"
        title={t(asking === "pinned" ? "clearPinned" : "clearRuntime")}
        message={t(asking === "pinned" ? "clearPinnedConfirm" : "clearRuntimeConfirm")}
        confirmLabel={t("clear")}
        onCancel={() => setAsking(null)}
        onConfirm={() => asking && void clear(asking)}
      />
    </Card>
  );
}
