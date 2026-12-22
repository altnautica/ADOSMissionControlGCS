/**
 * @module node-detail/surfaces/workstation
 * @description Surfaces for a workstation (and compute) node: the
 * node home, Logs, and the Agent page. These nodes are a core shell; the
 * pages that give them a purpose come from the extensions installed on them,
 * whose node surfaces follow the home page.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import { withLocale } from "@/components/layout/LocaleGroup";
import { surfaceNodeDeviceId, type SurfaceSpec } from "../surface-types";
import { STATUS_GROUP } from "../surface-groups";
import { AGENT_SURFACE } from "../agent/agent-surface";

const NodeHome = dynamic(
  withLocale(["agent", "cockpit", "fc"], () => import("@/components/command/home/NodeHome").then((m) => m.NodeHome)),
);

const LogsTab = dynamic(
  withLocale(["logs", "agent"], () => import("@/components/drone-detail/LogsTab").then((m) => m.LogsTab)),
);

export const WORKSTATION_SURFACES: SurfaceSpec[] = [
  {
    id: "overview",
    labelKey: "dronePanel.overview",
    group: STATUS_GROUP,
    render: (ctx) => <NodeHome ctx={ctx} />,
  },
  {
    id: "logs",
    labelKey: "dronePanel.logs",
    render: (ctx) => (
      <LogsTab droneId={ctx.droneId} nodeDeviceId={surfaceNodeDeviceId(ctx)} showFlights={false} directReach={ctx.agentDeviceId !== null} />
    ),
  },
  AGENT_SURFACE,
];
