/**
 * @module agent/agent-client/diagnostics
 * @description Readers for the agent's video-path check and radio link
 * history. Both throw on failure, so the caller can say why there is no answer.
 * @license GPL-3.0-only
 */

import { AGENT_ROUTES } from "../agent-api.generated";
import { parseLinkHistory, parseVideoReport, type LinkSample, type VideoReport } from "../video-diagnosis";
import { agentRequest, type RequestContext } from "./transport";

/** The agent samples its counters 2 s apart and probes its media server around
 * each sample before it answers. A relay client's own longer default applies. */
const VIDEO_DIAGNOSTICS_TIMEOUT_MS = 12_000;

export async function getVideoDiagnostics(ctx: RequestContext): Promise<VideoReport> {
  const route = AGENT_ROUTES.getDiagVideo;
  const body = await agentRequest(ctx, route.path, {
    schema: route.response,
    timeoutMs: Math.max(VIDEO_DIAGNOSTICS_TIMEOUT_MS, ctx.defaultTimeoutMs ?? 0),
  });
  return parseVideoReport(body);
}

/** Radio samples of the last `seconds` (the agent serves 300 at most). */
export async function getLinkHistory(ctx: RequestContext, seconds: number): Promise<LinkSample[]> {
  return parseLinkHistory(await agentRequest<unknown>(ctx, `${AGENT_ROUTES.getWfbHistory.path}?seconds=${seconds}`));
}
