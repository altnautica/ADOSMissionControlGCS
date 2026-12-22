/**
 * @module node-detail/agent/agent-surface
 * @description The single Agent surface appended to every profile's surface
 * list. Ungrouped (renders as a standalone tab at the end of the strip); its
 * body is the AgentTab, which collapses the companion-computer sub-pages. It
 * loads on first open: it carries every settings page of the node.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import { withLocale } from "@/components/layout/LocaleGroup";
import type { SurfaceSpec } from "../surface-types";

const AgentTab = dynamic(
  withLocale(["agent", "cockpit", "settings"], () => import("./AgentTab").then((m) => m.AgentTab)),
);

export const AGENT_SURFACE: SurfaceSpec = {
  id: "agent",
  labelKey: "dronePanel.agent",
  render: (ctx) => <AgentTab ctx={ctx} />,
};
