"use client";

/**
 * @module node-detail/NodePaletteCommands
 * @description Puts the open node's pages in the command palette: every tab
 * its profile shows and every page of its Agent sidebar, resolved through the
 * same gates as the page itself, so the palette never offers one the node does
 * not have.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { registerCommandProvider, type PaletteCommand } from "@/lib/command-palette-registry";
import { useDemoMode } from "@/hooks/use-demo-mode";
import { useUiStore } from "@/stores/ui-store";
import { MERGED_SUBPAGE_HOSTS, resolveAgentNav } from "./agent/agent-nav-sections";
import { surfaceNodeDeviceId, type SurfaceContext, type SurfaceSpec } from "./surface-types";

/** Setup-half page id of a live page that absorbed one (`radio` -> `radio-config`). */
const SETUP_PAGE_OF = new Map(Object.entries(MERGED_SUBPAGE_HOSTS).map(([page, host]) => [host, page]));

export default function NodePaletteCommands({ ctx, surfaces }: { ctx: SurfaceContext; surfaces: SurfaceSpec[] }) {
  const t = useTranslations();
  const demoMode = useDemoMode();

  useEffect(
    () =>
      registerCommandProvider(({ query }) => {
        const category = ctx.displayName;
        const openTab = (tab: string) => useUiStore.getState().setPendingDetailTab(tab);
        const openAgentPage = (page: string) => {
          useUiStore.getState().setPendingAgentPanel(page);
          openTab("agent");
        };
        const { entries } = resolveAgentNav(
          ctx,
          {
            droneId: ctx.droneId,
            nodeDeviceId: surfaceNodeDeviceId(ctx),
            relayReach: ctx.relayReach,
            profile: ctx.drone.profile ?? "drone",
            hostKind: "appliance",
            config: null,
            readOnly: true,
            // The palette lists pages; it never renders one.
            setValue: async () => {},
            demoMode,
          },
          ctx.pluginAgentPages,
        );
        const commands: PaletteCommand[] = [
          ...surfaces.map((s) => ({
            id: `node-tab-${s.id}`,
            label: s.label ?? t(s.labelKey),
            category,
            action: () => openTab(s.id),
          })),
          ...entries.flatMap((e) => {
            const label = e.label ?? t(e.labelKey);
            const setupPage = e.setup && SETUP_PAGE_OF.get(e.id);
            const setupLabel = e.setup && (e.setup.label ?? t(e.setup.labelKey));
            return [
              { id: `node-page-${e.id}`, label, category, icon: e.icon, action: () => openAgentPage(e.id) },
              ...(setupPage && setupLabel
                ? [{
                    id: `node-page-${setupPage}`,
                    label: setupLabel,
                    category,
                    icon: e.icon,
                    action: () => openAgentPage(setupPage),
                  }]
                : []),
            ];
          }),
        ];
        const q = query.trim().toLowerCase();
        // The full list would bury the palette's own commands; it answers a search.
        return q ? commands.filter((c) => c.label.toLowerCase().includes(q)) : [];
      }),
    [ctx, surfaces, t, demoMode],
  );

  return null;
}
