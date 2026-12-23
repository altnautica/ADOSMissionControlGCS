/**
 * Error normaliser for ground-station REST + WebSocket consumers.
 *
 * Every catch site in the ground-station store routes through this helper
 * so the UI sees a consistent shape regardless of whether the failure was
 * a thrown string, a native Error, a network failure, or an
 * AgentHttpError carrying a JSON body.
 *
 * @license GPL-3.0-only
 */

import type { GroundStationRole } from "@/lib/api/ground-station/types";
import { AgentArmedRefusal, AgentHttpError, agentRefusal, serviceAbsent } from "@/lib/agent/agent-client/transport";
import { refusalText } from "@/lib/hud/refusal";

/** The agent's machine-readable error code, when its answer names one. */
export function errorCode(err: unknown): string | null {
  return err instanceof AgentHttpError ? (agentRefusal(err.body)?.code ?? null) : null;
}

export function errorMessage(err: unknown): { message: string; status: number | null } {
  if (err instanceof AgentHttpError) {
    const refusal = agentRefusal(err.body);
    // A pilot-side 409 names a plain code (`bad_state`): the operator reads it
    // through the shared refusal text.
    if (err.status === 409 && refusal?.code && !refusal.code.startsWith("E_")) {
      return { message: refusalText(refusal.code), status: err.status };
    }
    if (serviceAbsent(err.status, refusal)) return { message: err.message, status: err.status };
    return { message: refusal?.message ?? refusal?.code ?? (err.body || err.message), status: err.status };
  }
  if (err instanceof Error) return { message: err.message, status: null };
  return { message: "Unknown error", status: null };
}

/**
 * The ONE code → operator-guidance table for a failed role switch. The
 * agent's fixable refusal codes become instructions the operator can act
 * on; anything else falls back to the decoded message. Every surface that
 * writes a role (the mesh store, the fleet board's relay cell) goes through
 * this so the same failure never reads as raw JSON on one surface and as
 * guidance on another.
 */
export function roleSwitchErrorMessage(
  err: unknown,
  role: GroundStationRole,
): string {
  const { message } = errorMessage(err);
  // An armed refusal is not a missing invite: name the actual cause.
  if (err instanceof AgentArmedRefusal) return message;
  switch (errorCode(err)) {
    case "E_MESH_NOT_CAPABLE":
      return "This node is not mesh-capable: mesh roles need two RTL8812-class radios. Plug in a second adapter; the agent detects it automatically.";
    case "E_NOT_PAIRED":
      // The invite flow only exists for the relay role.
      return role === "relay"
        ? "Relay role needs an approved invite bundle first. Pair with the receiver from the OLED, then retry."
        : message;
    default:
      return message;
  }
}
