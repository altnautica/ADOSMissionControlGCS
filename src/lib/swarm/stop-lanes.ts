/**
 * @module lib/swarm/stop-lanes
 * @description How a swarm stop, a Pause and a resume reach one node.
 *
 * The stop and the resume are the swarm bus's own routes, so they go to an
 * agent: the node's own, or a relayed drone's through its ground station. The
 * Pause goes to the same agent, which hands it to the pilot, and over the live
 * flight-controller session of a relayed drone whose agent does not answer.
 *
 * @license GPL-3.0-only
 */

import { nodeIdForDevice } from "@/lib/agent/node-id";
import { agentRequest, type RequestContext } from "@/lib/agent/agent-client/transport";
import { parseSwarmStopAnswer } from "@/lib/hud/swarm-stop";
import { sendOverLan } from "@/lib/nodes/command-lanes";
import { reachableAgent, type NodeCommandSinkOptions } from "@/lib/nodes/command-sink";
import { resolveDirectFcProtocol } from "@/lib/nodes/direct-fc-protocol";
import { describeNodeReach } from "@/lib/nodes/node-reach";
import { relayProxyBaseUrl, resolveRelayReach } from "@/lib/nodes/relay-reach";
import { targetRoute } from "@/lib/nodes/target-reach";
import type { CommandResult } from "@/lib/protocol/types";
import { activate, buildSkillContextForNode } from "@/lib/skills";
import { holdInPlace } from "@/lib/skills/builtins/pause";
import { vehicleRefused } from "@/lib/skills/superseded";
import type { SwarmMember } from "./swarm-members";

/** How long a node has to answer. Past it the slot is not confirmed anyway. */
export const SWARM_STOP_TIMEOUT_MS = 8_000;

export interface SwarmStopAnswer {
  epoch: number;
  /** The node's radio spread it to the fleet. */
  onAir: boolean;
}

export type SwarmVerb = "stop" | "resume";

export interface SwarmCommandResult {
  ok: boolean;
  /** Why not, when it did not take. */
  message: string;
}

/** Each lane is null when nothing here can carry it to the node. */
export interface SwarmLanes {
  post: ((verb: SwarmVerb) => Promise<SwarmStopAnswer>) | null;
  pause: (() => Promise<SwarmCommandResult>) | null;
  /** Hand the drone the operator paused back to its swarm. */
  handBack: (() => Promise<SwarmCommandResult>) | null;
}

const NO_LANES: SwarmLanes = { post: null, pause: null, handBack: null };

async function postSwarm(ctx: RequestContext, verb: SwarmVerb): Promise<SwarmStopAnswer> {
  const body = await agentRequest<unknown>(ctx, `/api/swarm/${verb}`, {
    method: "POST",
    body: "{}",
    timeoutMs: SWARM_STOP_TIMEOUT_MS,
  });
  const answer = parseSwarmStopAnswer(body);
  if (!answer) throw new Error("The node gave no swarm answer");
  return answer;
}

function agentFor(member: SwarmMember, options: NodeCommandSinkOptions): (RequestContext & { apiKey: string }) | null {
  if (member.deviceId === null) return null;
  const own = reachableAgent(member.deviceId, options.originIsHttps);
  if (own) return { baseUrl: own.agentUrl, apiKey: own.apiKey };
  const relay = resolveRelayReach({
    agentDeviceId: null,
    reachedVia: member.node?.reachedVia,
    droneDeviceId: member.deviceId,
  });
  if (!relay || targetRoute(relay.baseUrl, { pageSecure: options.originIsHttps }) === "blocked") return null;
  return { baseUrl: relayProxyBaseUrl(relay), apiKey: relay.apiKey, relay: true };
}

/** Put an armed drone whose flight controller refused the pause (it has none
 *  inside a mission) into its holding mode. Null when nothing can carry it. */
async function hold(node: SwarmMember["node"], options: NodeCommandSinkOptions): Promise<CommandResult | null> {
  if (!node) return null;
  const ctx = buildSkillContextForNode(node, options);
  return ctx.protocol && ctx.armState === "armed" ? holdInPlace(ctx, ctx.protocol) : null;
}

/** The lanes to one swarm member. */
export function memberLanes(member: SwarmMember, options: NodeCommandSinkOptions): SwarmLanes {
  const { deviceId, node } = member;
  if (deviceId === null) return NO_LANES;
  const { simulate } = options;
  const resume = node ? (describeNodeReach(node, options).sink?.resumeSwarm ?? null) : null;
  const handBack = resume && (async () => {
    const result = await resume();
    return { ok: result.success, message: result.message };
  });
  if (simulate) {
    return {
      // DEMO-MODE BRANCH: the simulated bus, loaded on demand.
      post: async (verb) => (await import("@/mock/swarm-stop")).demoSwarmPost(verb, deviceId),
      pause: async () => {
        (await import("@/mock/swarm-stop")).demoSwarmReach(deviceId);
        await simulate(deviceId, "pauseMission", []);
        return { ok: true, message: "" };
      },
      handBack,
    };
  }

  const agent = agentFor(member, options);
  const fcPause =
    node && resolveDirectFcProtocol(nodeIdForDevice(deviceId))
      ? async (): Promise<SwarmCommandResult> => {
          const result = await activate("pause", {
            ...buildSkillContextForNode(node, options),
            confirm: async () => true,
            notify: () => {},
          });
          return result.ok ? { ok: true, message: "" } : { ok: false, message: result.reason ?? "" };
        }
      : null;
  if (!agent) return { post: null, pause: fcPause, handBack };
  return {
    post: (verb) => postSwarm(agent, verb),
    pause: async () => {
      const sent = await sendOverLan(
        { agentUrl: agent.baseUrl, apiKey: agent.apiKey, relay: agent.relay },
        "pauseMission",
        [],
        SWARM_STOP_TIMEOUT_MS,
      );
      if (!sent.answered && fcPause) return fcPause();
      const result = vehicleRefused(sent.result) ? ((await hold(node, options)) ?? sent.result) : sent.result;
      return { ok: result.success, message: result.message };
    },
    handBack,
  };
}

/** Posts a stop or a resume to one paired ground station, or null when this
 * page cannot reach it. */
export function stationLane(deviceId: string, options: NodeCommandSinkOptions): SwarmLanes["post"] {
  if (options.simulate) {
    // DEMO-MODE BRANCH: the simulated bus, loaded on demand.
    return async (verb) => (await import("@/mock/swarm-stop")).demoSwarmPost(verb, null);
  }
  const agent = reachableAgent(deviceId, options.originIsHttps);
  return agent && ((verb) => postSwarm({ baseUrl: agent.agentUrl, apiKey: agent.apiKey }, verb));
}
