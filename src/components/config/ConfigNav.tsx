"use client";

/**
 * @module config/ConfigNav
 * @description The app settings pages: a side column from the medium width up
 * and a strip above the page below it, with a search that finds a page by the
 * settings on it.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { usePlatform } from "@/hooks/use-platform";
import { cn } from "@/lib/utils";
import { CONFIG_NAV_ITEMS, settingLabel } from "./config-nav-items";

export function ConfigNav() {
  const pathname = usePathname();
  const t = useTranslations("configNav");
  const tRoot = useTranslations();
  const { isElectron } = usePlatform();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const results = q === "" ? null : CONFIG_NAV_ITEMS.flatMap((item) => {
    const listed = isElectron ? [...item.settings, ...(item.desktopSettings ?? [])] : item.settings;
    const matches = listed.map((key) => settingLabel(key, tRoot)).filter((label) => label.toLowerCase().includes(q));
    return matches.length > 0 || t(item.labelKey).toLowerCase().includes(q) ? [{ item, matches }] : [];
  });
  const rows = results ?? CONFIG_NAV_ITEMS.map((item) => ({ item, matches: [] }));

  return (
    // Below md the nav is a horizontal tab strip above the content, so the
    // page gets the full width on a phone; from md up it is the side column.
    <nav
      aria-label={t("title")}
      className="w-full md:w-[200px] border-b md:border-b-0 md:border-r border-border-default bg-bg-secondary flex-shrink-0 md:overflow-y-auto"
    >
      <div className="relative p-2">
        <Search size={12} className="absolute top-1/2 left-4 -translate-y-1/2 text-text-tertiary" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")}
          placeholder={t("search")}
          aria-label={t("search")}
          className="h-7 w-full rounded-md border border-border-default bg-bg-tertiary pr-2 pl-7 text-xs text-text-primary placeholder:text-text-tertiary focus:border-accent-primary focus-ring"
        />
      </div>
      <div className="flex overflow-x-auto pb-1 md:flex-col md:overflow-x-visible">
        {rows.map(({ item, matches }) => {
          const isActive =
            item.href === "/config/plugins"
              ? pathname.startsWith(item.href)
              : pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setQuery("")}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-start gap-2 px-3 py-2 min-h-12 md:min-h-0 whitespace-nowrap md:whitespace-normal text-xs text-left transition-colors [&>svg]:mt-px [&>svg]:shrink-0",
                isActive
                  ? "text-accent-primary bg-accent-primary/10 border-b-2 md:border-b-0 md:border-l-2 border-accent-primary"
                  : "text-text-secondary hover:text-text-primary hover:bg-bg-tertiary border-b-2 md:border-b-0 md:border-l-2 border-transparent"
              )}
            >
              {item.icon}
              <span className="min-w-0">
                {t(item.labelKey)}
                {matches.map((label) => (
                  <span key={label} className="block text-2xs text-text-tertiary">{label}</span>
                ))}
              </span>
            </Link>
          );
        })}
        {rows.length === 0 && (
          <p role="status" className="px-3 py-2 text-xs text-text-tertiary">{t("noResults")}</p>
        )}
      </div>
    </nav>
  );
}
