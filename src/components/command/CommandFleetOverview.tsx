"use client";

/**
 * @module CommandFleetOverview
 * @description The video wall: every node's picture at once, on pages that fill
 * the view. Tiles hold their places (pinned, then fleet slot, then name), one
 * can be enlarged where it stands, and pictures this computer cannot decode are
 * paused. In a narrow window the wall is a scrolling list.
 *
 * This component renders when membership, order or a counter changes, not when a
 * reading does: each tile reads its own node.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Cpu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useElementSize } from "@/hooks/use-element-size";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { cn } from "@/lib/utils";
import { useFleetMembersWatch } from "@/stores/ground-station/fleet-members-store";
import { useUiPrefsStore, type WallLayout } from "@/stores/ui-prefs-store";
import { AgentFeedTile } from "./AgentFeedTile";
import { CategoryFilter } from "./shared/CategoryFilter";
import { useTickDerived } from "./video-wall/use-tick-derived";
import { TILE_BUTTON_ATTR, useTileDoubleClick } from "./video-wall/use-tile-double-click";
import { useViewerProtection } from "./video-wall/use-viewer-protection";
import { useWallKeys } from "./video-wall/use-wall-keys";
import { orderWall, pageAfterChange, pageCount, placeTiles, resolveLayout, tilesPerPage } from "./video-wall/wall-layout";
import { readWallNodes, sameWallNodes, WALL_FILTERS, type WallFilter } from "./video-wall/wall-nodes";
import { WallControls } from "./video-wall/WallControls";

const FILTERS = Object.keys(WALL_FILTERS) as WallFilter[];
/** Shown at zero too: they are the answer to "is everyone here?". */
const ALWAYS_SHOWN: Partial<Record<WallFilter, true>> = { all: true, live: true, offline: true };

/** Below this width a page of tiles is too small to read. */
const LIST_BELOW_PX = 640;

interface CommandFleetOverviewProps {
  fleetNodes: FleetNodeEntry[];
  onOpenAgent: (deviceId: string) => void;
  onOpenPairing: () => void;
}

export function CommandFleetOverview({ fleetNodes, onOpenAgent, onOpenPairing }: CommandFleetOverviewProps) {
  const t = useTranslations("commandFleet");
  if (fleetNodes.length > 0) return <VideoWall fleetNodes={fleetNodes} onOpenAgent={onOpenAgent} />;
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <Cpu size={32} className="mx-auto text-text-tertiary" />
        <h2 className="mt-4 text-base font-semibold text-text-primary">{t("noAgentsTitle")}</h2>
        <p className="mt-2 text-ui text-text-secondary">{t("noAgentsBody")}</p>
        <Button className="mt-4" onClick={onOpenPairing}>
          {t("pairAgent")}
        </Button>
      </div>
    </div>
  );
}

function VideoWall({ fleetNodes, onOpenAgent }: Omit<CommandFleetOverviewProps, "onOpenPairing">) {
  const t = useTranslations("commandFleet");
  useFleetMembersWatch();
  const pinnedIds = useUiPrefsStore((s) => s.pinnedNodeIds);
  const togglePinned = useUiPrefsStore((s) => s.togglePinnedNode);
  const wallLayout = useUiPrefsStore((s) => s.wallLayout);
  const setWallLayout = useUiPrefsStore((s) => s.setWallLayout);
  const [pausedIds, setPausedIds] = useState<ReadonlySet<string>>(new Set());
  const [filter, setFilter] = useState<WallFilter>("all");
  const [wantedEnlarged, setEnlarged] = useState<string | null>(null);
  const [wantedPage, setPage] = useState(0);

  // Tiles look their node up instead of taking it as a prop: a heartbeat
  // rebuilds every row of `fleetNodes`, which must not render every tile.
  const byId = useMemo(() => new Map(fleetNodes.map((n) => [n.deviceId, n])), [fleetNodes]);
  const latestById = useRef(byId);
  latestById.current = byId;
  const getNode = useCallback((deviceId: string) => latestById.current.get(deviceId), []);

  const nodes = useTickDerived(() => readWallNodes(fleetNodes), sameWallNodes);
  const counts = useMemo(
    () => FILTERS.map((id) => ({ id, count: nodes.filter(WALL_FILTERS[id]).length })),
    [nodes],
  );
  const categories = counts.filter((c) => c.count > 0 || ALWAYS_SHOWN[c.id]);
  // A filter whose last node left it falls back to every node.
  const active = categories.some((c) => c.id === filter) ? filter : "all";
  const order = useMemo(
    () => orderWall(nodes.filter(WALL_FILTERS[active]), pinnedIds),
    [nodes, active, pinnedIds],
  );
  const funneledIds = useMemo(
    () => new Set(nodes.filter((n) => n.feedFunneled).map((n) => n.deviceId)),
    [nodes],
  );

  const viewRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(viewRef);
  const list = size !== null && size.w > 0 && size.w < LIST_BELOW_PX;
  const layout = resolveLayout(wallLayout, order.length);
  const perPage = list ? order.length : tilesPerPage(layout);
  const pages = list ? 1 : pageCount(layout, order.length);
  const page = Math.min(wantedPage, pages - 1);

  // Enlarged only on its own page: turning the page gives the full-quality
  // stream back.
  const enlargedAt = wantedEnlarged === null ? -1 : order.indexOf(wantedEnlarged);
  const enlarged = enlargedAt >= 0 && (list || Math.floor(enlargedAt / perPage) === page) ? wantedEnlarged : null;
  const places = useMemo(
    () => (list ? null : placeTiles(layout, order.length, enlarged === null ? null : enlargedAt)),
    [list, layout, order.length, enlarged, enlargedAt],
  );

  const pinned = useMemo(() => new Set(pinnedIds), [pinnedIds]);
  useViewerProtection(order, enlarged, order.length > 0 && pinned.has(order[0]) ? order[0] : null);

  // The wall scrolls by whole pages. The scroll position follows `page` when
  // the page's height or the layout changes; while the operator scrolls it is
  // `page` that follows (`onScroll`).
  const pageHeight = size?.h ?? 0;
  const shownPage = useRef(page);
  useEffect(() => {
    shownPage.current = page;
  }, [page]);
  useLayoutEffect(() => {
    if (!list && viewRef.current) viewRef.current.scrollTop = shownPage.current * pageHeight;
  }, [list, pageHeight, pages]);

  const goToPage = useCallback(
    (next: number) => {
      setPage(next);
      setEnlarged(null);
      shownPage.current = next;
      if (viewRef.current) viewRef.current.scrollTop = next * pageHeight;
    },
    [pageHeight],
  );

  function onScroll() {
    if (list || !viewRef.current || pageHeight === 0) return;
    const next = Math.round(viewRef.current.scrollTop / pageHeight);
    if (next === page) return;
    setPage(next);
    setEnlarged(null);
  }

  function changeLayout(next: WallLayout) {
    const target = pageAfterChange(layout, resolveLayout(next, order.length), page, order.length);
    setWallLayout(next);
    setPage(target);
    shownPage.current = target;
  }

  const shrink = useCallback(() => setEnlarged(null), []);
  const togglePaused = useCallback((id: string) => {
    setPausedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  // The page above hands down a new function every render.
  const latestOpen = useRef(onOpenAgent);
  useEffect(() => {
    latestOpen.current = onOpenAgent;
  });
  const open = useCallback((id: string) => latestOpen.current(id), []);
  useTileDoubleClick(viewRef, open);

  useWallKeys({
    enlargeNth: (index) => {
      const id = index < perPage ? order[page * perPage + index] : undefined;
      if (id === undefined) return false;
      setEnlarged(id);
      // Enter then opens the tile that was just picked.
      viewRef.current
        ?.querySelector<HTMLElement>(`[${TILE_BUTTON_ATTR}="${CSS.escape(id)}"]`)
        ?.focus({ preventScroll: !list });
      return true;
    },
    shrink: () => {
      if (enlarged === null) return false;
      shrink();
      return true;
    },
    openEnlarged: () => {
      if (enlarged === null) return false;
      onOpenAgent(enlarged);
      return true;
    },
    turnPage: (by) => {
      const next = page + by;
      if (list || next < 0 || next >= pages) return false;
      goToPage(next);
      return true;
    },
  });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <h1 className="sr-only">{t("title")}</h1>
      <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5">
        <CategoryFilter
          label={t("filterLabel")}
          categories={categories.map((c) => ({ id: c.id, label: t(`filter.${c.id}`), count: c.count }))}
          active={active}
          onChange={(id) => {
            setFilter(id);
            goToPage(0);
          }}
        />
        <WallControls page={page} pages={pages} onPage={goToPage} onLayout={changeLayout} showLayout={!list} />
      </div>

      <div
        ref={viewRef}
        data-testid="video-wall"
        onScroll={onScroll}
        className={cn(
          "relative min-h-0 flex-1 scrollbar-hide overflow-y-auto overscroll-contain",
          !list && "snap-y snap-mandatory",
        )}
      >
        <div
          className={list ? "grid grid-cols-1 gap-1 px-1.5 pb-1.5" : "relative mx-1.5"}
          style={list ? undefined : { height: `${pages * 100}%` }}
        >
          {!list &&
            Array.from({ length: pages }, (_, i) => (
              <div
                key={i}
                aria-hidden
                className="pointer-events-none absolute inset-x-0 snap-start"
                style={{ top: `${(i / pages) * 100}%`, height: `${100 / pages}%` }}
              />
            ))}
          {order.map((id, i) => (
            <AgentFeedTile
              key={id}
              deviceId={id}
              left={places?.[i].left ?? null}
              top={places?.[i].top ?? null}
              width={places?.[i].width ?? null}
              height={places?.[i].height ?? null}
              feedFunneled={funneledIds.has(id)}
              pinned={pinned.has(id)}
              paused={pausedIds.has(id)}
              enlarged={id === enlarged}
              shortcut={Math.floor(i / perPage) === page && i % perPage < 9 ? (i % perPage) + 1 : null}
              getNode={getNode}
              onEnlarge={setEnlarged}
              onShrink={shrink}
              onOpen={open}
              onTogglePin={togglePinned}
              onTogglePause={togglePaused}
            />
          ))}
        </div>
        {order.length === 0 && (
          <p className="absolute inset-x-0 top-10 text-center text-xs text-text-tertiary">{t("noFilterMatches")}</p>
        )}
      </div>
    </div>
  );
}
