"use client";

/**
 * @module overview/NodeNotReady
 * @description Stands in for an overview whose cards have nothing to read:
 * this browser's agent connection is another node's, or this node's agent has
 * never answered. Names what the browser knows about why.
 * @license GPL-3.0-only
 */

import { Page } from "@/components/ui/page";
import { AgentDisconnectedPage } from "../AgentDisconnectedPage";
import { NodeReachBlock } from "../shared/NodeReachBlock";
import { NodeNotAttachedNotice } from "./NodeNotAttachedNotice";

export function NodeNotReady({
  nodeDeviceId,
  attached,
}: {
  nodeDeviceId: string | null;
  /** The agent connection is this node's, but nothing has come over it. */
  attached: boolean;
}) {
  return (
    <Page variant="wide">
      <NodeReachBlock deviceId={nodeDeviceId} />
      {attached ? <AgentDisconnectedPage /> : <NodeNotAttachedNotice />}
    </Page>
  );
}
