/**
 * @module agent/agent-client/system
 * @description Agent config read/write and service restarts.
 * @license GPL-3.0-only
 */

import {
  AGENT_ROUTES,
  agentPath,
  type ServiceRestart,
  type SupervisorRestart,
} from "../../agent-api.generated";
import {
  AgentHttpError,
  AgentWriteRefusal,
  agentRequest,
  withForceQuery,
  type ArmedOverrideOptions,
  type RequestContext,
} from "../transport";
import {
  configWriteFailure,
  configWriteRefusalBody,
  type ConfigChange,
  type ConfigWriteResult,
} from "@/lib/agent/config-write";

export function getConfig(ctx: RequestContext): Promise<Record<string, unknown>> {
  return agentRequest<Record<string, unknown>>(ctx, AGENT_ROUTES.getConfig.path);
}

/** The config schema document. A base that rides a ground station's radio relay
 * asks the ground station itself: the document describes every profile, and it
 * is larger than one relayed answer can be. */
export function getConfigSchema(ctx: RequestContext): Promise<unknown> {
  const baseUrl = ctx.baseUrl.replace(/\/api\/v1\/ground-station\/relay-proxy\/[^/]+\/?$/, "");
  return agentRequest<unknown>({ ...ctx, baseUrl }, AGENT_ROUTES.getConfigSchema.path);
}

/**
 * Write a single config value via the agent's PUT /api/config endpoint.
 * Dot-separated key paths are supported by the agent
 * (e.g. `ground_station.display.type`). The agent coerces the string
 * value to the underlying field type, so the caller hands in a plain string.
 * Returns the agent's answer, including its refusal bodies (the 500 persist
 * failure, the 422 `E_INVALID` / `E_VALIDATION`), so `configWriteFailure`
 * names the node's own reason. A flight-affecting key (the `mavlink.*`
 * transport and identity) is refused with `AgentArmedRefusal` while armed
 * unless `opts.force` is set.
 */
export async function setConfigValue(
  ctx: RequestContext,
  key: string,
  value: string,
  opts?: ArmedOverrideOptions,
): Promise<ConfigWriteResult> {
  return putConfig(ctx, opts?.force ? { key, value, force: true } : { key, value });
}

/** Write several values as one: the agent judges all of them together, then
 * stores all or none. Refusals read as in {@link setConfigValue}. */
export async function setConfigValues(
  ctx: RequestContext,
  changes: readonly ConfigChange[],
  opts?: ArmedOverrideOptions,
): Promise<ConfigWriteResult> {
  return putConfig(ctx, opts?.force ? { changes, force: true } : { changes });
}

async function putConfig(ctx: RequestContext, body: Record<string, unknown>): Promise<ConfigWriteResult> {
  try {
    return await agentRequest<ConfigWriteResult>(ctx, AGENT_ROUTES.putConfig.path, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof AgentHttpError) {
      let answer: unknown = null;
      try {
        answer = JSON.parse(err.body);
      } catch {
        throw err;
      }
      const failure = configWriteRefusalBody(answer);
      if (failure) return failure;
    }
    throw err;
  }
}

/** The single-unit restart runs `systemctl restart` (up to 30 s) and then
 * waits up to ~5 s for a fresh MainPID before it answers, so the request
 * deadline sits above both. */
export const SERVICE_RESTART_TIMEOUT_MS = 40_000;

/** Restart one agent unit. The agent answers HTTP 200 for every outcome, so
 * a `status:"error"` body (unknown unit, failed or unconfirmed restart) is
 * thrown with the agent's message. A flight-critical unit is refused with
 * `AgentArmedRefusal` while armed unless `opts.force` is set. */
export async function restartService(
  ctx: RequestContext,
  name: string,
  opts?: ArmedOverrideOptions,
): Promise<ServiceRestart> {
  const route = AGENT_ROUTES.postServicesByNameRestart;
  const res = await agentRequest(ctx, withForceQuery(agentPath(route.path, { name }), opts), {
    method: "POST",
    schema: route.response,
    timeoutMs: SERVICE_RESTART_TIMEOUT_MS,
  });
  if (res.status !== "ok") throw new AgentWriteRefusal(res.message);
  return res;
}

/** Restart the node itself. The agent answers first and restarts a moment later;
 * `ok:false` means it did not schedule it and is thrown with its message.
 * Refused with `AgentArmedRefusal` while armed unless `opts.force` is set. */
export async function rebootNode(ctx: RequestContext, opts?: ArmedOverrideOptions): Promise<void> {
  const res = await agentRequest<{ ok?: boolean; message?: string }>(
    ctx,
    withForceQuery("/api/v1/setup/reboot", opts),
    { method: "POST" },
  );
  if (res.ok === false) throw new AgentWriteRefusal(res.message ?? "The node did not schedule the restart");
}

/** Restart the supervisor, which cycles every agent service. The agent
 * schedules the restart and answers at once; `ok:false` means it could not
 * schedule it and is thrown with the agent's message. Refused with
 * `AgentArmedRefusal` while armed unless `opts.force` is set. */
export async function restartSupervisor(
  ctx: RequestContext,
  opts?: ArmedOverrideOptions,
): Promise<SupervisorRestart> {
  const route = AGENT_ROUTES.postV1SystemRestartSupervisor;
  const res = await agentRequest(ctx, withForceQuery(route.path, opts), {
    method: "POST",
    schema: route.response,
  });
  if (!res.ok) throw new Error(res.message);
  return res;
}
