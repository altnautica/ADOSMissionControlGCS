"use client";

/**
 * @module node-detail/agent/AgentSearch
 * @description Search box over the Agent menu: its pages, the node's settings
 * and its extensions' settings. Choosing a result opens its page and brings the
 * setting into view.
 * @license GPL-3.0-only
 */

import { useMemo, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { MenuSearch } from "@/components/ui/menu-search";
import type { SearchItem } from "@/lib/search-items";

export function AgentSearch({ items, onOpen, children }: {
  /** Built when something is typed. */
  items: () => readonly SearchItem[];
  onOpen: (item: SearchItem) => void;
  /** The menu, shown while nothing is typed. */
  children: ReactNode;
}) {
  const t = useTranslations("nodeSettings.search");
  const [query, setQuery] = useState("");
  const wanted = query.trim() !== "";
  const built = useMemo(() => (wanted ? items() : []), [items, wanted]);
  return (
    <MenuSearch
      query={query}
      onQuery={setQuery}
      items={built}
      onChoose={onOpen}
      label={t("label")}
      clearLabel={t("clear")}
      emptyText={t("none")}
    >
      {children}
    </MenuSearch>
  );
}
