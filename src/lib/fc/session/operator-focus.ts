/**
 * @module fc/session/operator-focus
 * @description Whether the operator has just opened a node, which connects one
 * they had disconnected. Opening it counts once: the node staying open, or its
 * link flapping, is no new act of theirs.
 * @license GPL-3.0-only
 */

import { useAgentConnectionStore } from "@/stores/agent-connection";

export class OperatorFocus {
  /** The focused agent (device id, else URL), whether or not its link is up:
   * the link flag flips with no operator action. */
  private key: string | null = null;
  private fresh = false;

  /** Note a change of focus. Call before the links that read it. */
  observe(): void {
    const { nodeDeviceId, agentUrl } = useAgentConnectionStore.getState();
    const key = nodeDeviceId ?? agentUrl ?? null;
    if (key === this.key) return;
    this.key = key;
    this.fresh = key !== null;
  }

  /** Whether the focused node was opened since this was last asked. */
  spend(): boolean {
    const { fresh } = this;
    this.fresh = false;
    return fresh;
  }
}
