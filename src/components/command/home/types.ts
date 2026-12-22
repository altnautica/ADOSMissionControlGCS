/**
 * @module home/types
 * @description What a node home page is made of. A view fills one of the two
 * panes (an instrument, a map, a picture); a panel is one tab of details below
 * them. Each states when a node has it, by what the node reports rather than
 * by its profile name, so a profile that does not exist yet gets a working page
 * from whatever its nodes advertise.
 * @license GPL-3.0-only
 */

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { SurfaceContext } from "@/components/dashboard/node-detail/surface-types";
import type { EffProfile } from "@/lib/nodes/node-profile";

export interface HomeContext {
  ctx: SurfaceContext;
  profile: EffProfile;
  /** The node's agent device id, or null for a bare flight controller. */
  nodeDeviceId: string | null;
  /** The node is known to have a companion computer, reachable or not. */
  companionKnown: boolean;
  /** This browser's agent connection is this node's. */
  attached: boolean;
  /** The node flies, or has a flight controller linked. */
  fc: boolean;
  /** Attached, and the agent has answered: the agent stores are this node's. */
  agent: boolean;
  /** The node relays drones over its own radio. */
  ground: boolean;
  /** The node carries a capture sensor rig. */
  rig: boolean;
}

interface HomeModule {
  /** Also the key of its label, `nodeHome.modules.<id>`, unless it brings one. */
  id: string;
  /** An extension's own title, shown as written. */
  label?: string;
  icon: LucideIcon;
  when: (c: HomeContext) => boolean;
  render: (c: HomeContext) => ReactNode;
}

export interface HomeView extends HomeModule {
  /** Runs to the pane's edges; otherwise it scrolls. */
  bleed: boolean;
  /** Controls of its own in the pane header. */
  tools?: (c: HomeContext) => ReactNode;
}

export type HomePanel = HomeModule;
