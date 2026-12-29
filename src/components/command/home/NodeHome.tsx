"use client";

/**
 * @module home/NodeHome
 * @description The page a node opens on, for every profile. Two panes hold the
 * node's main views (for a drone the flight display and the map) and a tabbed
 * panel holds the rest, so everything an operator watches is on one screen. On
 * a wide page the large pane takes the right side at full height; narrower
 * pages put the panes side by side over the panel, then stack all three. What
 * can be shown comes from `modules`, where it goes from `profiles` and the
 * operator's own arrangement.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { LayoutGrid } from "lucide-react";
import type { SurfaceContext } from "@/components/dashboard/node-detail/surface-types";
import { Tabs, tabButtonId } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useNodeHomePrefs, useNodeHomeStore } from "@/stores/node-home-store";
import { NodeNotReady } from "../overview/NodeNotReady";
import { useAgentSystemReads } from "../overview/node-agent-cards";
import { GroundStationReads } from "./GroundStationReads";
import { HomeNotices } from "./HomeNotices";
import { FRAMELESS_CARD, HomePane } from "./HomePane";
import type { MetricSource } from "./metrics";
import { HOME_PANELS, HOME_VIEWS } from "./modules";
import { homeLayout, inPreferredOrder, placeViews } from "./profiles";
import { QuickValues } from "./QuickValues";
import type { HomeContext, HomePanel } from "./types";
import { useHomeContext } from "./use-home-context";

/** The two-pane arrangement at each width, by the page's own width. */
const AREAS =
  "grid grid-cols-1 gap-3 [grid-template-areas:'small'_'large'_'panel'] " +
  "@min-[720px]:grid-cols-2 @min-[720px]:[grid-template-areas:'small_large'_'panel_panel'] " +
  "@min-[880px]:h-full @min-[880px]:min-h-[33rem] @min-[880px]:grid-cols-[minmax(23rem,5fr)_9fr] " +
  "@min-[880px]:grid-rows-[minmax(0,11fr)_minmax(0,10fr)] @min-[880px]:[grid-template-areas:'small_large'_'panel_large']";

/** A node with one view: the view beside its panel. */
const AREAS_SINGLE =
  "grid grid-cols-1 gap-3 [grid-template-areas:'large'_'panel'] " +
  "@min-[880px]:h-full @min-[880px]:min-h-[33rem] @min-[880px]:grid-cols-[minmax(23rem,5fr)_9fr] " +
  "@min-[880px]:[grid-template-areas:'panel_large']";

/** Keeps the panel tabs' DOM ids apart from the node's own page tabs. */
const TAB_PREFIX = "home-";
const tabId = (panelId: string) => TAB_PREFIX + panelId;

const PANE_HEIGHT = "h-[min(70vw,24rem)] @min-[880px]:h-auto";

function quickPanel(home: HomeContext, defaults: readonly string[]): HomePanel {
  const sources = new Set<MetricSource>();
  if (home.fc) sources.add("fc");
  if (home.agent) sources.add("agent");
  if (home.agent && home.ground) sources.add("groundLink");
  return {
    id: "quick",
    icon: LayoutGrid,
    when: () => sources.size > 0,
    render: () => <QuickValues profile={home.profile} defaults={defaults} sources={sources} />,
  };
}

/** Tabs installed extensions add, after the built-in ones. */
function extensionPanels(home: HomeContext): HomePanel[] {
  return home.ctx.pluginHomeTabs.map((tab) => ({
    id: tab.id,
    label: tab.label,
    icon: tab.icon,
    when: () => true,
    render: () => <div className="flex h-full min-h-60 flex-col">{tab.render()}</div>,
  }));
}

export function NodeHome({ ctx }: { ctx: SurfaceContext }) {
  const t = useTranslations("nodeHome");
  const home = useHomeContext(ctx);
  const prefs = useNodeHomePrefs(home.profile);
  const update = useNodeHomeStore((s) => s.update);
  const [expanded, setExpanded] = useState<string | null>(null);
  useAgentSystemReads(home.attached);

  const layout = homeLayout(home.profile);
  const views = HOME_VIEWS.filter((v) => v.when(home));
  const panels = inPreferredOrder(
    [quickPanel(home, layout.quick), ...HOME_PANELS].filter((p) => p.when(home)).concat(extensionPanels(home)),
    layout.panels,
  );
  const { small, large } = placeViews(views, layout, prefs);
  const panel = panels.find((p) => p.id === prefs.panel) ?? panels[0];
  const tabs = useMemo(
    () => panels.map((p) => ({ id: tabId(p.id), label: p.label ?? t(`modules.${p.id}`), panelId: "node-home-tabpanel" })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ids decide the tabs
    [panels.map((p) => p.id).join(), t],
  );

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setExpanded(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  if (!large || !panel) return <NodeNotReady nodeDeviceId={home.nodeDeviceId} attached={home.attached} />;

  // Picking the view the other pane shows trades places with it.
  const place = (slot: "small" | "large", id: string) => {
    const [mine, other] = slot === "small" ? [small, large] : [large, small];
    const rest = slot === "small" ? "large" : "small";
    update(home.profile, { [slot]: id, [rest]: other?.id === id ? mine?.id : other?.id });
  };
  const swap = small ? () => update(home.profile, { small: large.id, large: small.id }) : undefined;
  const whole = expanded === small?.id ? small : expanded === large.id ? large : null;

  const pane = (view: typeof large, slot: "small" | "large", className: string) => (
    <HomePane
      key={slot}
      view={view}
      views={views}
      home={home}
      expanded={whole === view}
      onPick={(id) => {
        place(slot, id);
        if (whole) setExpanded(id);
      }}
      onSwap={swap}
      onExpand={() => setExpanded(whole ? null : view.id)}
      className={className}
    />
  );

  return (
    <div className="@container flex min-h-full flex-1 flex-col gap-3 p-3 @min-[880px]:min-h-0" data-testid="node-home" data-profile={home.profile}>
      {home.ground && <GroundStationReads nodeDeviceId={home.nodeDeviceId} />}
      <HomeNotices home={home} />
      {whole ? (
        pane(whole, whole === small ? "small" : "large", "min-h-[24rem] flex-1")
      ) : (
        <div className="min-h-0 flex-1">
          <div className={small ? AREAS : AREAS_SINGLE}>
            {small && pane(small, "small", cn("[grid-area:small]", PANE_HEIGHT))}
            {pane(large, "large", cn("[grid-area:large]", PANE_HEIGHT))}
            <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-border-default bg-bg-secondary [grid-area:panel]">
              {/* The strip wraps instead of scrolling, so no panel is ever hidden. */}
              <Tabs
                tabs={tabs}
                activeTab={tabId(panel.id)}
                onChange={(id) => update(home.profile, { panel: id.slice(TAB_PREFIX.length) })}
                label={t("panels")}
                className="flex-wrap px-1 [&>button]:px-2 [&>button]:text-xs"
              />
              <div
                id="node-home-tabpanel"
                role="tabpanel"
                aria-labelledby={tabButtonId(tabId(panel.id))}
                tabIndex={0}
                className={cn("min-h-0 flex-1 overflow-y-auto focus-ring", FRAMELESS_CARD, "[&>:not([data-state])]:p-3")}
              >
                {panel.render(home)}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
