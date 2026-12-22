"use client";

/**
 * @module command/nodes-view/NodesHeader
 * @description The board toolbar: node search, reach filters, and the
 * fleet-wide actions.
 *
 * The filters are reach kinds rather than an invented bearer taxonomy. Reach is
 * what the board can actually establish per node today, and filtering by
 * something the rows cannot prove would be a filter that lies about what it
 * selected.
 *
 * Fleet actions are the two that have a real path end to end: sending the whole
 * fleet home, and pairing another node. Anything else the board could offer here
 * — re-electing a mesh gateway, retuning every link — has no fleet-wide contract
 * behind it yet, and a menu entry that cannot do its job is worse than its
 * absence.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Search, Zap } from "lucide-react";

import type { NodeReachKind } from "@/lib/nodes/node-reach";
import { CategoryFilter } from "@/components/command/shared/CategoryFilter";
import { Button } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/dropdown-menu";

/** "all" plus each reach kind a row can resolve to. */
export const REACH_FILTERS = [
  "all",
  "lan",
  "tailnet",
  "relay-proxy",
  "direct-fc",
  "none",
] as const;
export type ReachFilter = (typeof REACH_FILTERS)[number];

/** True when a node of `kind` passes `filter`. */
export function matchesReachFilter(
  filter: ReachFilter,
  kind: NodeReachKind,
): boolean {
  return filter === "all" || filter === kind;
}

export function NodesHeader({
  query,
  onQueryChange,
  filter,
  onFilterChange,
  counts,
  onReturnAll,
  onAddNode,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  filter: ReachFilter;
  onFilterChange: (filter: ReachFilter) => void;
  /** How many nodes sit behind each filter, so a chip never hides an empty set. */
  counts: Record<ReachFilter, number>;
  onReturnAll: () => void;
  onAddNode: () => void;
}) {
  const t = useTranslations("nodesView");

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex items-center">
          <Search
            size={12}
            className="pointer-events-none absolute left-2 text-text-tertiary"
          />
          <span className="sr-only">{t("searchLabel")}</span>
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className="h-7 w-48 rounded-md border border-border-default bg-bg-secondary pr-2 pl-7 text-xs text-text-primary placeholder:text-text-tertiary focus-ring"
          />
        </label>

        <CategoryFilter
          label={t("filterLabel")}
          categories={REACH_FILTERS.map((id) => ({ id, label: t(`filter.${id}`), count: counts[id] }))}
          active={filter}
          onChange={onFilterChange}
        />
      </div>

      <DropdownMenu
        align="right"
        items={[
          { id: "return-all", label: t("fleet.returnAll"), danger: true },
          { id: "add-node", label: t("fleet.addNode") },
        ]}
        onSelect={(id) => {
          if (id === "return-all") onReturnAll();
          if (id === "add-node") onAddNode();
        }}
        trigger={
          <Button size="sm" icon={<Zap size={12} />}>
            {t("fleet.actions")}
          </Button>
        }
      />
    </div>
  );
}
