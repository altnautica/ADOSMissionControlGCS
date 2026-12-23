/**
 * @module node-detail/agent/agent-search-index
 * @description What the search above the Agent menu looks through: every page
 * this node offers, every key of its config by name and by key, and the
 * settings of its extensions. Matched and ranked by the configuration search.
 * @license GPL-3.0-only
 */

import { configLabel, configPath, keyWords } from "@/components/command/settings/config-words";
import { ALL_SETTINGS_PAGE, SETTING_PLACES } from "@/components/command/settings/setting-places";
import type { SearchItem } from "@/lib/search-items";
import type { ConfigSchema } from "@/lib/agent/config-schema";
import type { ResolvedAgentNav } from "./agent-nav-sections";
import { MERGED_SUBPAGE_HOSTS } from "./agent-nav-sections";

/** One extension setting, already in the operator's words. */
export interface ExtensionSetting {
  pluginId: string;
  plugin: string;
  section: string;
  key: string;
  label: string;
}

/** The page id of an extension setting's result: opening it is not a page
 * change of the Agent menu. */
export const EXTENSION_RESULT = "extension:";

export function buildAgentSearchIndex(
  nav: ResolvedAgentNav,
  schema: ConfigSchema | null,
  extensions: readonly ExtensionSetting[],
  text: (path: string) => string,
): SearchItem[] {
  const rows = nav.sections.flatMap((section) =>
    section.items.map((entry) => ({ entry, section: text(section.labelKey) })),
  );
  const nameOf = new Map(rows.map(({ entry }) => [entry.id, entry.label ?? text(entry.labelKey)]));
  const pages = rows.map(({ entry, section }): SearchItem => {
    const setup = entry.setup ? (entry.setup.label ?? text(entry.setup.labelKey)) : "";
    return {
      key: entry.id,
      page: entry.id,
      label: nameOf.get(entry.id) ?? entry.id,
      path: section,
      words: `${entry.id} ${setup}`.toLowerCase(),
    };
  });

  const settings = nameOf.has(ALL_SETTINGS_PAGE)
    ? [...(schema?.values() ?? [])].map((leaf): SearchItem => {
        const place = SETTING_PLACES.get(leaf.key);
        // A setup page can be the second half of a live page, or a row itself.
        const row = place && [MERGED_SUBPAGE_HOSTS[place.page], place.page].find((id) => id !== undefined && nameOf.has(id));
        const path = [nameOf.get(row ?? ALL_SETTINGS_PAGE), row ? "" : configPath(leaf.key)].filter(Boolean).join(" › ");
        return {
          key: `${ALL_SETTINGS_PAGE}/${leaf.key}`,
          page: place && row ? place.page : ALL_SETTINGS_PAGE,
          param: leaf.key,
          label: place && row ? text(place.label) : configLabel(leaf.key.split(".").pop() ?? leaf.key),
          path,
          words: keyWords(leaf),
        };
      })
    : [];

  return [
    ...pages,
    ...settings,
    ...extensions.map((s): SearchItem => ({
      key: `${EXTENSION_RESULT}${s.pluginId}/${s.key}`,
      page: `${EXTENSION_RESULT}${s.pluginId}`,
      param: s.key,
      label: s.label,
      path: [s.plugin, s.section].filter(Boolean).join(" › "),
      words: `${s.key} ${s.plugin} ${s.section}`.toLowerCase(),
    })),
  ];
}
