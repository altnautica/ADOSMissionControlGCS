/**
 * @module node-detail/agent-search-index.test
 * @description The search above the Agent menu finds pages, every config key
 * (on the page that explains it when this node offers one, on All settings
 * otherwise) and the settings of extensions.
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { SETTING_PLACES } from "@/components/command/settings/setting-places";
import { flattenConfigSchema } from "@/lib/agent/config-schema";
import { AGENT_SCHEMA } from "../../../../../tests/helpers/settings-form";
import type { ResolvedAgentNav } from "../agent/agent-nav-sections";
import { buildAgentSearchIndex, EXTENSION_RESULT } from "../agent/agent-search-index";

function nav(...ids: string[]): ResolvedAgentNav {
  const items = ids.map((id) => ({ id, labelKey: `page.${id}` }));
  return { sections: [{ id: "s", labelKey: "section", items }], entries: items } as unknown as ResolvedAgentNav;
}
const text = (path: string) => path;

describe("buildAgentSearchIndex", () => {
  it("sends a key to its own page when the node offers it, else to All settings", () => {
    const here = buildAgentSearchIndex(nav("swarm", "all-settings"), AGENT_SCHEMA, [], text);
    const away = buildAgentSearchIndex(nav("all-settings"), AGENT_SCHEMA, [], text);
    const pageOf = (index: typeof here) => index.find((i) => i.param === "swarm.enabled")?.page;
    expect(pageOf(here)).toBe("swarm");
    expect(pageOf(away)).toBe("all-settings");
    // Every key is reachable, wherever it lives.
    for (const key of AGENT_SCHEMA.keys()) expect(away.some((i) => i.param === key)).toBe(true);
  });

  it("finds the fleet video rules by key and by name, on their own page", () => {
    const schema = flattenConfigSchema({
      properties: {
        fleet: { properties: { policy: { properties: { max_focus: { type: "integer" } } } } },
      },
    });
    const index = buildAgentSearchIndex(nav("fleet-policy", "all-settings"), schema, [], text);
    expect(index.find((i) => i.param === "fleet.policy.max_focus")).toMatchObject({
      page: "fleet-policy",
      label: "nodeSettings.fleetPolicy.maxFocusLabel",
    });
  });

  it("names only keys the agent has", () => {
    expect([...SETTING_PLACES.keys()].filter((key) => !AGENT_SCHEMA.has(key))).toEqual([]);
  });

  it("carries extension settings under their extension", () => {
    const [found] = buildAgentSearchIndex(nav(), null, [
      { pluginId: "p.one", plugin: "Follow", section: "Position", key: "distance_m", label: "Distance" },
    ], text);
    expect(found).toMatchObject({ page: `${EXTENSION_RESULT}p.one`, param: "distance_m", label: "Distance", path: "Follow › Position" });
  });
});
