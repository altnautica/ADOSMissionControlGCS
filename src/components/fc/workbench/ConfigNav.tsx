"use client";

/**
 * @module fc/workbench/ConfigNav
 * @description The configuration pages by section. A section folds and stays
 * folded; a page carries a dot while it holds unsaved edits and a mark when
 * the setup overview found something wrong with it.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, Puzzle, TriangleAlert, type LucideIcon } from "lucide-react";
import { FC_SECTIONS, type FcPageEntry, type FcSectionId } from "@/components/fc/pages";
import { cn } from "@/lib/utils";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useFcNavStore } from "./nav-store";
import { flaggedPages } from "./readiness";
import { useSetupReadiness } from "./use-setup-readiness";
import { useVehicleParams } from "./use-vehicle-params";

export interface PluginPage {
  id: string;
  title: string;
}

export function ConfigNav({ entries, plugins, activePage, isConnected, onOpen }: {
  entries: readonly FcPageEntry[];
  plugins: readonly PluginPage[];
  activePage: string;
  isConnected: boolean;
  onOpen: (page: string) => void;
}) {
  const t = useTranslations("fcNav");
  const collapsed = useFcNavStore((s) => s.collapsed);
  const toggleSection = useFcNavStore((s) => s.toggleSection);
  const { values: params } = useVehicleParams();
  const cards = useSetupReadiness(params);
  const flagged = useMemo(() => flaggedPages(cards, entries), [cards, entries]);
  // Leaving a page with edits asks first, so the open page is the only one
  // that can hold any.
  const unsaved = useDirtyPanelsStore((s) => s.panels.size > 0);

  const item = (id: string, label: string, Icon: LucideIcon, selectable: boolean) => (
    <NavItem
      key={id}
      label={label}
      icon={Icon}
      selectable={selectable}
      active={activePage === id}
      unsaved={unsaved && activePage === id}
      flagged={flagged.has(id)}
      onClick={() => onOpen(id)}
    />
  );
  const section = (id: FcSectionId | "extensions", children: React.ReactNode) => {
    if (id === "overview") return <div key={id} className="pb-1">{children}</div>;
    const folded = id !== "extensions" && collapsed[id] === true;
    return (
      <div key={id} className="pb-1">
        <button
          type="button"
          aria-expanded={!folded}
          disabled={id === "extensions"}
          onClick={() => id !== "extensions" && toggleSection(id)}
          className="flex h-7 w-full items-center justify-between rounded-md px-2 text-2xs text-text-tertiary transition-colors duration-press enabled:cursor-pointer enabled:hover:text-text-primary focus-ring"
        >
          {t(`sections.${id}`)}
          {id !== "extensions" && (
            <ChevronDown size={12} className={cn("transition-transform duration-press", folded && "-rotate-90")} aria-hidden />
          )}
        </button>
        {!folded && children}
      </div>
    );
  };

  return (
    <div className="px-2 pb-3">
      {FC_SECTIONS.map((id) => {
        const pages = entries.filter((entry) => entry.section === id);
        return pages.length === 0 ? null : section(id, pages.map((entry) =>
          item(entry.id, t(entry.labelKey), entry.icon, isConnected || entry.agentSide === true)));
      })}
      {plugins.length > 0 && section("extensions", plugins.map((p) => item(p.id, p.title, Puzzle, isConnected)))}
    </div>
  );
}

function NavItem({ label, icon: Icon, selectable, active, unsaved, flagged, onClick }: {
  label: string;
  icon: LucideIcon;
  selectable: boolean;
  active: boolean;
  unsaved: boolean;
  flagged: boolean;
  onClick: () => void;
}) {
  const t = useTranslations("fcNav");
  return (
    <button
      type="button"
      disabled={!selectable}
      aria-current={active ? "page" : undefined}
      title={selectable ? undefined : t("navDisabledHint")}
      onClick={onClick}
      className={cn(
        "flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-ui transition-colors duration-press focus-ring",
        "disabled:cursor-not-allowed disabled:opacity-40",
        active ? "bg-bg-tertiary text-text-primary" : "text-text-secondary enabled:cursor-pointer enabled:hover:bg-bg-tertiary enabled:hover:text-text-primary",
      )}
    >
      <Icon size={14} className={cn("shrink-0", active ? "text-accent-primary" : "text-text-tertiary")} aria-hidden />
      <span className="min-w-0 flex-1 leading-tight break-words">{label}</span>
      {flagged && <TriangleAlert size={12} className="shrink-0 text-status-warning" aria-label={t("needsAttention")} />}
      {unsaved && <span role="img" aria-label={t("unsaved")} className="size-1.5 shrink-0 rounded-full bg-accent-primary" />}
    </button>
  );
}
