"use client";

/**
 * @module use-plugin-skill-egress
 * @description Polls the selected drone's installed plugins for their latest
 * published state and feeds it into the two GCS-side seams so the cockpit
 * Skill Bar state ring and a plugin's iframe both reflect the plugin's own
 * reported state, live.
 *
 * The agent's plugin host writes each plugin's latest event per topic into a
 * state sidecar the native control front serves at
 * `GET /api/plugins/{id}/state`. For the selected drone this hook reads the
 * locally-installed plugins (`useLocalAgentPlugins`), polls each plugin's
 * state over the LAN every {@link POLL_INTERVAL_MS}, and:
 *
 *   1. for every topic a plugin's flight skills declare, maps the payload to a
 *      {@link PluginSkillReportedState} and pushes it to
 *      `usePluginSkillHostStore` so the Skill Bar's `getState` reads the
 *      plugin's true state (never optimistic GCS state); and
 *   2. republishes each new report (a new agent `ts_ms`) on the GCS plugin
 *      event bus, with that `ts_ms` on the payload, under the plugin's own
 *      agent-state origin, which the plugin's iframe host on this drone
 *      forwards to the iframe (`ctx.events.subscribe(topic)`).
 *
 * A drone reached only through its ground station's radio relay is polled for
 * the plugins that declare a flight skill, every {@link RELAY_POLL_INTERVAL_MS}:
 * the Skill Bar then reads the plugin's true state there too. The source hook
 * is inert in demo and for a drone this browser holds no path to, so this hook
 * polls only when there is a real agent to reach. It stops on unmount.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";

import { useLocalAgentPlugins } from "@/hooks/use-local-agent-plugins";
import { PluginAgentClient } from "@/lib/agent/plugin-client";
import { pluginClientForReach, resolveNodeAgentReach } from "@/lib/plugins/node-agent-reach";
import {
  agentStateOrigin,
  agentStatePayload,
  publishPluginEvent,
} from "@/lib/plugins/event-bus";
import {
  usePluginSkillHostStore,
  type PluginSkillReportedState,
} from "@/lib/skills/plugin-skill-host-store";
import { startPoll } from "@/lib/poll";
import { hasSpecString, specString } from "@/lib/cockpit/spec-strings";
import type { FollowPhase } from "@/lib/hud/nav-types";
import { holdReasonWord } from "@/lib/vision/target-format";

/** How often to poll each plugin's published state, in ms. */
export const POLL_INTERVAL_MS = 750;
/** The same over a ground station's radio relay. */
export const RELAY_POLL_INTERVAL_MS = 3000;

/** Skill Bar badge per follow phase; empty = no badge. */
const PHASE_BADGE: Readonly<Record<FollowPhase, string>> = {
  idle: "",
  acquiring: "ACQ",
  following: "",
  holding: "HOLD",
  predicting: "PRED",
  repositioning: "MOVE",
  searching: "SRCH",
  "holding-await-operator": "WAIT",
};

/** A mapped state plus the optional badge / reason the bar overlays. */
interface MappedState {
  state: PluginSkillReportedState;
  badge?: string;
  reason?: string;
}

/**
 * Map a plugin's published state payload to the discrete reported state the
 * Skill Bar reads. Honest by construction: a skill is "active" only when the
 * plugin reports it is actively engaged.
 *
 * A Follow-Me payload with a `phase` maps: `idle`, or any phase with
 * `active: false` -> idle; `following` -> active; `acquiring` / `holding` /
 * `predicting` / `repositioning` / `searching` / `holding-await-operator` ->
 * active with a badge (`ACQ`, `HOLD`, `PRED`, `MOVE`, `SRCH`, `WAIT`; a hold
 * carries its reason as `reason`, in the spec's words while it waits for the
 * operator).
 *
 * An older Follow-Me payload (`{ active, lock_state, commanding }`, no
 * `phase`) maps:
 *   - `active: false`                       -> idle
 *   - `active: true` + `commanding: true`   -> active (locked + emitting)
 *   - `active: true`, not commanding        -> active with a badge naming the
 *     lock state (engaged but holding — uncertain / lost / coasting), so the
 *     operator sees it is on but not currently steering.
 *
 * A payload that carries an explicit `state` string ("active"/"idle"/
 * "disabled") is honoured directly (a generic plugin contract). Anything
 * unrecognised, or a non-object payload, is treated as idle.
 */
export function mapReportedState(payload: unknown): MappedState {
  if (typeof payload !== "object" || payload === null) {
    return { state: "idle" };
  }
  const p = payload as Record<string, unknown>;

  // Explicit state string wins (a generic plugin reporting its own verdict).
  if (
    p.state === "active" ||
    p.state === "idle" ||
    p.state === "disabled"
  ) {
    const badge = typeof p.badge === "string" ? p.badge : undefined;
    const reason = typeof p.reason === "string" ? p.reason : undefined;
    return { state: p.state, badge, reason };
  }

  // Follow-Me phase (`follow.state.phase`): the authoritative verdict when
  // present. Following steers with no badge; every other engaged phase is
  // active with a short badge naming it. An older follow-me's `coasting`
  // reads as predicting and its `lost` as holding, as `parseFollowState` does.
  const rawPhase = p.phase === "coasting" ? "predicting" : p.phase === "lost" ? "holding" : p.phase;
  if (typeof rawPhase === "string" && Object.hasOwn(PHASE_BADGE, rawPhase)) {
    const phase = rawPhase as FollowPhase;
    if (phase === "idle" || p.active === false) return { state: "idle" };
    const badge = PHASE_BADGE[phase];
    const held = typeof p.hold_reason === "string" ? p.hold_reason : null;
    // Holding for the operator names its reason in the spec's words.
    const reason =
      phase === "holding-await-operator" && held && hasSpecString(`follow.hold_reason.${held}`)
        ? specString(`follow.hold_reason.${held}`)
        : phase === "holding" || phase === "holding-await-operator"
          ? holdReasonWord(held)
          : null;
    return {
      state: "active",
      ...(badge ? { badge } : {}),
      ...(reason ? { reason } : {}),
    };
  }

  // Legacy Follow-Me-style active/commanding/lock_state shape (no phase).
  if (typeof p.active === "boolean") {
    if (!p.active) return { state: "idle" };
    if (p.commanding === true) return { state: "active" };
    // Engaged but holding: active with a short badge from the lock state.
    const lock = typeof p.lock_state === "string" ? p.lock_state : undefined;
    const badge = lockBadge(lock);
    return badge ? { state: "active", badge } : { state: "active" };
  }

  return { state: "idle" };
}

/** A short (<= ~4 char) badge for a non-commanding lock state, or undefined. */
function lockBadge(lock: string | undefined): string | undefined {
  switch (lock) {
    case "uncertain":
      return "?";
    case "lost":
      return "!";
    default:
      return undefined;
  }
}

/**
 * Poll the selected drone's installed plugins for their published state and
 * feed it to the Skill Bar store + the plugin event bus. No-op when this
 * browser has no path to the drone (the source hook returns null), in demo, or
 * when no drone is selected.
 *
 * @param droneId The selected drone's device id, or null/undefined.
 */
export function usePluginSkillEgress(droneId: string | null | undefined): void {
  const localPlugins = useLocalAgentPlugins(droneId ?? null);

  // Hold the latest plugin set without re-arming the interval on every render;
  // the interval reads it through the ref each tick. Synced in an effect (not
  // during render) so the latest value is mirrored after each commit.
  const pluginsRef = useRef(localPlugins);
  const droneRef = useRef(droneId);
  useEffect(() => {
    pluginsRef.current = localPlugins;
    droneRef.current = droneId;
  });

  useEffect(() => {
    // Only poll when there is a drone and a local-first plugin set to read.
    if (!droneId || !localPlugins || localPlugins.length === 0) return;

    // The source hook re-reads its rows when the relay changes.
    const reach = resolveNodeAgentReach(droneId);
    const relay = reach?.peerDeviceId ? reach : null;

    // The agent `ts_ms` last republished per drone, plugin and topic.
    const lastPublished = new Map<string, number>();

    const sweep = async (signal: AbortSignal) => {
      const id = droneRef.current;
      const plugins = pluginsRef.current;
      if (!id || !plugins) return;

      await Promise.all(
        plugins.map(async (plugin) => {
          // The topics this plugin's flight skills declare feed the Skill Bar.
          const skillTopics = new Set(
            plugin.flightSkills
              .map((s) => s.stateTopic)
              .filter((t): t is string => typeof t === "string" && t.length > 0),
          );
          // State comes from the agent that hosts the plugin: its own address,
          // or the relay for a plugin with a skill to show. A fleet / archive
          // plugin has no agent to poll, so it is skipped here.
          const client =
            plugin.bundle?.kind === "agent"
              ? new PluginAgentClient(plugin.bundle.agentUrl, plugin.bundle.apiKey)
              : relay && skillTopics.size > 0
                ? pluginClientForReach(relay)
                : null;
          if (!client) return;
          const state = await client.getState(plugin.pluginId);
          if (signal.aborted || !state) return;

          const origin = agentStateOrigin(plugin.pluginId, id);
          for (const [topic, entry] of Object.entries(state)) {
            const payload = entry.payload;

            // (1) Feed the Skill Bar store so getState reads the true state.
            if (skillTopics.has(topic)) {
              const mapped = mapReportedState(payload);
              usePluginSkillHostStore.getState().pushPluginSkillState(id, topic, {
                state: mapped.state,
                ...(mapped.badge !== undefined ? { badge: mapped.badge } : {}),
                ...(mapped.reason !== undefined ? { reason: mapped.reason } : {}),
              });
            }

            // (2) Republish a topic onto the plugin event bus under the
            // plugin's own agent-state origin, only when the agent recorded a
            // new report: the sidecar keeps the last payload, and sending it
            // again would make a silent plugin look live. The agent's `ts_ms`
            // rides on the payload so the iframe can age the report. The
            // plugin's iframe host on this drone forwards it
            // (ctx.events.subscribe(topic)).
            const seenKey = `${id}\u0000${plugin.pluginId}\u0000${topic}`;
            if (lastPublished.get(seenKey) === entry.ts_ms) continue;
            lastPublished.set(seenKey, entry.ts_ms);
            publishPluginEvent(topic, agentStatePayload(payload, entry.ts_ms), origin);
          }
        }),
      );
    };

    // The first sweep is immediate, so the bar lights up without a wait.
    return startPoll({ fn: sweep, intervalMs: relay ? RELAY_POLL_INTERVAL_MS : POLL_INTERVAL_MS });
    // Re-arm on drone switch or when the local plugin set changes identity
    // (the source hook memoizes its array). The refs carry the live values
    // between re-arms.
  }, [droneId, localPlugins]);
}
