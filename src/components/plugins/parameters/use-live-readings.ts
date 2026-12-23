"use client";

/**
 * @module plugins/parameters/use-live-readings
 * @description The readings that mark a drawing: a number out of a topic the
 * plugin's agent half publishes, taken from the state feed its own page uses.
 * A reading is dropped three seconds after it arrived, so a mark never shows a
 * position the vehicle has stopped reporting.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useState } from "react";

import { acquireAgentStateFeed } from "@/lib/plugins/agent-state-feed";
import { agentStateOrigin, subscribePluginEvent } from "@/lib/plugins/event-bus";
import type { SettingsSection } from "@/lib/plugins/parameters/plugin-settings";
import type { LiveReading } from "@/lib/plugins/parameters/settings";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";

export const LIVE_READING_MS = 3000;

/** Readings by `<section id>.<role>`. */
export type LiveReadings = Readonly<Record<string, number>>;

/** The number at a dotted `field` of a payload, or undefined. */
function readField(payload: unknown, field: string): number | undefined {
  let at: unknown = payload;
  for (const name of field.split(".")) {
    if (typeof at !== "object" || at === null || !Object.hasOwn(at, name)) return undefined;
    at = (at as Record<string, unknown>)[name];
  }
  return typeof at === "number" && Number.isFinite(at) ? at : undefined;
}

export function useLiveReadings(
  droneId: string | undefined,
  pluginId: string | undefined,
  sections: readonly SettingsSection[],
): LiveReadings {
  const wanted = useMemo<[string, LiveReading][]>(
    () =>
      sections.flatMap(({ id, visual }) =>
        visual && "live" in visual && visual.live
          ? Object.entries(visual.live).map(([role, reading]): [string, LiveReading] => [`${id}.${role}`, reading])
          : [],
      ),
    [sections],
  );
  const [readings, setReadings] = useState<LiveReadings>({});

  useEffect(() => {
    if (!droneId || !pluginId || wanted.length === 0) return;
    const deviceId = deviceIdFromNodeId(droneId) ?? droneId;
    const origin = agentStateOrigin(pluginId, deviceId);
    const expiry = new Map<string, ReturnType<typeof setTimeout>>();
    const drop = (name: string) =>
      setReadings((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== name)));
    const off = subscribePluginEvent("*", pluginId, (payload, topic, from) => {
      if (from !== origin) return;
      for (const [name, reading] of wanted) {
        if (reading.topic !== topic) continue;
        const value = readField(payload, reading.field);
        clearTimeout(expiry.get(name));
        if (value === undefined) {
          drop(name);
          continue;
        }
        expiry.set(name, setTimeout(drop, LIVE_READING_MS, name));
        setReadings((now) => (now[name] === value ? now : { ...now, [name]: value }));
      }
    });
    const release = acquireAgentStateFeed(pluginId, deviceId);
    return () => {
      off();
      release();
      for (const timer of expiry.values()) clearTimeout(timer);
      setReadings({});
    };
  }, [droneId, pluginId, wanted]);

  return readings;
}
