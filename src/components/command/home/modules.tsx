"use client";

/**
 * @module home/modules
 * @description The registry of node home views and panels. To put something new
 * on the page, add it here with the condition under which a node has it; to
 * give it a preferred place, name its id in `profiles`.
 * @license GPL-3.0-only
 */
// Exempt from 300 LOC soft rule: module registry data file.

import {
  Activity,
  ArrowUpDown,
  CircuitBoard,
  Compass,
  Cpu,
  Gauge,
  ListChecks,
  Map as MapIcon,
  MessageSquareText,
  Network,
  Plane,
  Radio,
  RadioTower,
  ScanEye,
  ScrollText,
  SlidersHorizontal,
  Video,
  Waypoints,
} from "lucide-react";
import { VehicleCard, IdentityCard, StatisticsCard } from "@/components/flight/VehicleProfileCards";
import { DroneLinksPanel } from "@/components/dashboard/drone-detail/DroneLinksPanel";
import { DashboardMap } from "@/components/dashboard/DashboardMap";
import { PreArmChecks } from "@/components/indicators/PreArmChecks";
import { SensorHealthGrid } from "@/components/indicators/SensorHealthGrid";
import { Card } from "@/components/ui/card";
import { ComputeMetricsCard } from "../shared/ComputeMetricsCard";
import { GroundStationMeshCard } from "../shared/GroundStationMeshCard";
import { GroundStationUplinkCard } from "../shared/GroundStationUplinkCard";
import { NodeReachBlock } from "../shared/NodeReachBlock";
import { PairedDroneCard } from "../shared/PairedDroneCard";
import { RcInputCard } from "../shared/RcInputCard";
import { StatusTextCard } from "../shared/StatusTextCard";
import { SystemResourceGauges } from "../shared/SystemResourceGauges";
import { VideoFeedCard } from "../shared/VideoFeedCard";
import { NodeAgentStatus, NodeLogs, NodeServices } from "../overview/node-agent-cards";
import { AddCompanion } from "./AddCompanion";
import { FlightActions } from "./FlightActions";
import { FlightDisplay, HorizonToggle } from "./flight/FlightDisplay";
import { GroundLinkPanel } from "./GroundStationReads";
import { HomeMap } from "./HomeMap";
import { OutputBars } from "./OutputBars";
import { ParametersCard } from "./ParametersCard";
import { RigReadings } from "./RigReadings";
import type { HomeContext, HomePanel, HomeView } from "./types";

const hasPicture = (c: HomeContext) => c.agent || c.ctx.relayReach !== null;

export const HOME_VIEWS: readonly HomeView[] = [
  {
    id: "flight",
    icon: Compass,
    bleed: true,
    when: (c) => c.fc,
    render: (c) => <FlightDisplay droneId={c.ctx.droneId} profile={c.profile} hasVideo={hasPicture(c)} />,
    tools: (c) => hasPicture(c) && <HorizonToggle profile={c.profile} />,
  },
  {
    id: "map",
    icon: MapIcon,
    bleed: true,
    when: (c) => c.fc,
    render: (c) => <HomeMap droneId={c.ctx.droneId} />,
  },
  {
    // The picture a node relays or records without flying: a ground station's
    // received downlink, or a camera on a node with no flight controller.
    id: "downlink",
    icon: Video,
    bleed: true,
    when: (c) => !c.fc && c.agent && (c.ground || c.ctx.visionPresent === "present"),
    render: (c) => <VideoFeedCard droneId={c.ctx.droneId} downlink={c.ground} chrome="bare" />,
  },
  {
    id: "fleetMap",
    icon: MapIcon,
    bleed: true,
    when: (c) => c.ground && c.agent,
    render: () => <DashboardMap />,
  },
  {
    id: "rig",
    icon: ScanEye,
    bleed: false,
    when: (c) => c.rig && c.agent,
    render: (c) => <RigReadings nodeDeviceId={c.nodeDeviceId} />,
  },
  {
    id: "load",
    icon: Activity,
    bleed: false,
    when: (c) => c.agent,
    render: () => <SystemResourceGauges />,
  },
  {
    // The node's own computer: the main view of a node with nothing to fly,
    // map or film.
    id: "host",
    icon: Cpu,
    bleed: false,
    when: (c) => c.agent,
    render: (c) => (
      <div className="@container p-3">
        <div className="grid grid-cols-1 gap-3 [&>*]:min-w-0 @min-[560px]:grid-cols-2">
          <NodeAgentStatus profile={c.ctx.drone.profile ?? "unknown"} />
          <ComputeMetricsCard />
          <div className="@min-[560px]:col-span-2">
            <NodeServices />
          </div>
        </div>
      </div>
    ),
  },
];

export const HOME_PANELS: readonly HomePanel[] = [
  {
    id: "actions",
    icon: Plane,
    when: (c) => c.fc,
    render: (c) => <FlightActions droneId={c.ctx.droneId} />,
  },
  {
    id: "messages",
    icon: MessageSquareText,
    when: (c) => c.fc,
    render: (c) => <StatusTextCard droneId={c.ctx.droneId} />,
  },
  {
    id: "preflight",
    icon: ListChecks,
    when: (c) => c.fc,
    render: () => (
      <div className="flex flex-col gap-3">
        <PreArmChecks />
        <SensorHealthGrid />
      </div>
    ),
  },
  {
    id: "outputs",
    icon: SlidersHorizontal,
    when: (c) => c.fc,
    render: () => (
      <div className="flex flex-col gap-3">
        <OutputBars />
        <RcInputCard />
      </div>
    ),
  },
  {
    id: "links",
    icon: Radio,
    when: (c) => c.fc,
    render: (c) => (
      <div className="flex flex-col gap-3">
        <NodeReachBlock deviceId={c.nodeDeviceId} />
        <DroneLinksPanel droneId={c.ctx.droneId} />
        <ParametersCard droneId={c.ctx.droneId} isConnected={c.ctx.isConnected} />
      </div>
    ),
  },
  {
    id: "vehicle",
    icon: Gauge,
    when: (c) => c.fc,
    render: (c) => (
      <div className="flex flex-col gap-3">
        <VehicleCard drone={c.ctx.drone} />
        <IdentityCard drone={c.ctx.drone} />
        <StatisticsCard drone={c.ctx.drone} />
      </div>
    ),
  },
  { id: "drones", icon: Waypoints, when: (c) => c.ground && c.agent, render: () => <PairedDroneCard /> },
  {
    id: "groundLink",
    icon: RadioTower,
    when: (c) => c.ground && c.agent,
    render: (c) => <GroundLinkPanel nodeDeviceId={c.nodeDeviceId} />,
  },
  { id: "uplink", icon: ArrowUpDown, when: (c) => c.ground && c.agent, render: () => <GroundStationUplinkCard /> },
  { id: "mesh", icon: Network, when: (c) => c.ground && c.agent, render: () => <GroundStationMeshCard /> },
  {
    id: "agent",
    icon: CircuitBoard,
    when: (c) => c.agent,
    render: (c) => (
      <div className="flex flex-col gap-3">
        <NodeAgentStatus profile={c.ctx.drone.profile ?? "unknown"} />
        <NodeServices />
        <SystemResourceGauges />
      </div>
    ),
  },
  { id: "companion", icon: CircuitBoard, when: (c) => !c.companionKnown, render: () => <AddCompanion /> },
  { id: "logs", icon: ScrollText, when: (c) => c.agent, render: () => <NodeLogs /> },
];
