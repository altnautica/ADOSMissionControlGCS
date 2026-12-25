"use client";

/**
 * @module SystemTab
 * @description The node's own computer: board, load, services, radio, attached
 * devices and access. Every profile uses one layout and offers the cards it
 * has: a workstation, compute or Visor node has no radio, region or fleet mesh,
 * so it shows its agent and compute instead. A Visor whose hub answers as a
 * flight controller also keeps the board and device cards.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { AdapterStabilityCard, useUnstableAdapters } from "@/components/hardware/network/AdapterStabilityCard";
import { Page } from "@/components/ui/page";
import { useSurfaceGate } from "@/hooks/use-surface-gate";
import { useFreshness } from "@/lib/agent/freshness";
import { deriveMavlinkLink, isFcReachable } from "@/lib/agent/mavlink-link";
import { showsFcSurfaces, type NodeProfile } from "@/lib/nodes/node-profile";
import type { RelayReach } from "@/lib/nodes/relay-reach";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useDroneManager } from "@/stores/drone-manager";
import { NodeAgentStatus, NodeServices } from "./overview/node-agent-cards";
import { OverviewGrid } from "./overview/OverviewGrid";
import { SYSTEM_LAYOUT, overviewRows, type SystemCard } from "./overview/overview-rows";
import { agentGateFallback } from "./shared/agent-gate-fallback";
import { BoardPinoutView } from "./shared/BoardPinoutView";
import { ComputeMetricsCard } from "./shared/ComputeMetricsCard";
import { StaleBanner } from "./shared/StaleBanner";
import { CalibrationLauncher } from "./system/CalibrationLauncher";
import { ConfigErrorPanel } from "./system/ConfigErrorPanel";
import { DashboardAccessPinCard, useLocalNode } from "./system/DashboardAccessPinCard";
import { FleetNetworkPanel } from "./system/FleetNetworkPanel";
import { HardwareStatusPanel } from "./system/HardwareStatusPanel";
import { MemoryPanel } from "./system/MemoryPanel";
import { PeripheralsPanel } from "./system/PeripheralsPanel";
import { PluginHardwarePanels } from "./system/PluginHardwarePanels";
import { RadioNetworkHealthPanel, useHasRadioSurface } from "./system/RadioNetworkHealthPanel";
import { RegulatoryRegionPanel, useMayHaveRadio } from "./system/RegulatoryRegionPanel";

/** Nodes that carry the radio stack; every other profile is a host only. */
const RADIO_PROFILES: Partial<Record<NodeProfile, true>> = { drone: true, "ground-station": true };

interface SystemTabProps {
  /** The selected node's profile, from the surface render context. A
   * workstation, compute or Visor node has no radio link, regulatory region,
   * or fleet mesh, so those panels are hidden. Defaults to "drone". */
  profile?: NodeProfile;
  /** The node this page is rendered for. Handed to the panels that WRITE the
   * node's config so the write resolves its transport from this node rather
   * than from the focused-node connection store, which lags the render. */
  nodeDeviceId: string | null;
  /** The relaying ground station's reach for a WFB-relayed drone, else null. */
  relayReach?: RelayReach | null;
}

export function SystemTab({
  profile = "drone",
  nodeDeviceId,
  relayReach = null,
}: SystemTabProps) {
  const gate = useSurfaceGate("agent-online");
  const status = useAgentSystemStore((s) => s.status);
  const freshness = useFreshness();
  const hasRadioSurface = useHasRadioSurface(nodeDeviceId);
  const mayHaveRadio = useMayHaveRadio(nodeDeviceId);
  const hasLocalPairing = useLocalNode(nodeDeviceId) !== null;
  const hasUnstableAdapters = useUnstableAdapters(nodeDeviceId).length > 0;
  const hasFcSession = useDroneManager((s) => s.selectedDroneId !== null && s.drones.has(s.selectedDroneId));

  const blocked = agentGateFallback(gate);
  if (blocked) return blocked;

  const radioNode = RADIO_PROFILES[profile] === true;
  const board =
    radioNode ||
    showsFcSurfaces(
      profile,
      isFcReachable({
        fcConnected: status?.fc_connected,
        fcVariant: status?.fc_variant,
        transportOpen: status?.transport_open,
      }),
    );
  // Pinout and calibration need a live link, not an open port and not the last
  // snapshot of one.
  const fcLive =
    board &&
    deriveMavlinkLink(status).state === "alive" &&
    freshness.state !== "stale" &&
    freshness.state !== "offline";

  const present: Record<SystemCard, boolean> = {
    hardware: board,
    agentStatus: !radioNode,
    compute: !radioNode,
    memory: true,
    services: true,
    radio: radioNode && hasRadioSurface,
    peripherals: board,
    pinout: fcLive && hasFcSession,
    calibration: fcLive,
    region: radioNode && mayHaveRadio,
    accessPin: hasLocalPairing,
    fleetNetwork: radioNode,
    adapterStability: radioNode && hasUnstableAdapters,
  };
  const cards: Record<SystemCard, () => ReactNode> = {
    hardware: () => <HardwareStatusPanel />,
    agentStatus: () => <NodeAgentStatus profile={profile} />,
    compute: () => <ComputeMetricsCard />,
    memory: () => <MemoryPanel />,
    services: () => <NodeServices />,
    radio: () => <RadioNetworkHealthPanel nodeDeviceId={nodeDeviceId} />,
    peripherals: () => <PeripheralsPanel />,
    pinout: () => <BoardPinoutView />,
    calibration: () => <CalibrationLauncher />,
    region: () => <RegulatoryRegionPanel nodeDeviceId={nodeDeviceId} relayReach={relayReach} />,
    accessPin: () => <DashboardAccessPinCard nodeDeviceId={nodeDeviceId} />,
    fleetNetwork: () => <FleetNetworkPanel nodeDeviceId={nodeDeviceId} />,
    adapterStability: () => <AdapterStabilityCard nodeDeviceId={nodeDeviceId} />,
  };
  const ids = SYSTEM_LAYOUT.flat(2).filter((id) => present[id]);

  return (
    <Page variant="wide">
      <StaleBanner />
      <ConfigErrorPanel />
      <OverviewGrid rows={overviewRows(SYSTEM_LAYOUT, new Set(ids))} cards={cards} />
      <PluginHardwarePanels />
    </Page>
  );
}
