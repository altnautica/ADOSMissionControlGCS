"use client";

/**
 * @module AgentConnectPanel
 * @description The ADOS Drone Agent pairing body, without modal chrome, so it
 * can be embedded as the "Companion Computer" column of the unified Connect
 * dialog AND reused inside the standalone PairingDialog. Hosts the Add-a-node
 * form (probe + claim) and the install strip.
 * @license GPL-3.0-only
 */

import { AddNodeForm } from "./disconnected/AddNodeForm";
import { InstallAgentStrip } from "./disconnected/InstallAgentStrip";

export interface AgentConnectPanelProps {
  /** Called with the paired node's id. Its address and key are already in the
   *  local-nodes store. */
  onPaired?: (deviceId: string) => void;
  /** Close the host surface (modal) after a successful pair. */
  onClose: () => void;
}

export function AgentConnectPanel({ onPaired, onClose }: AgentConnectPanelProps) {
  return (
    <div className="space-y-5">
      <AddNodeForm
        onPaired={(deviceId) => {
          onPaired?.(deviceId);
          onClose();
        }}
      />
      <InstallAgentStrip />
    </div>
  );
}
