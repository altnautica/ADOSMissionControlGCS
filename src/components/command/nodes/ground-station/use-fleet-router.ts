"use client";

/**
 * @module ground-station/use-fleet-router
 * @description The operator's router as one ground station reports it, polled,
 * and the save of its settings. A failed poll keeps the last answer, so a
 * station that restarts never clears a form that is being filled in.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { AgentHttpError, type ArmedOverrideOptions } from "@/lib/agent/agent-client/transport";
import type { FleetRouterUpdate, FleetRouterView } from "@/lib/api/ground-station-api";
import { fleetNetworkApi, type FleetNetworkApi } from "@/lib/api/ground-station/fleet-network-source";
import { isDemoMode } from "@/lib/utils";
import { fleetContext } from "@/stores/ground-station/fleet-members-store";
import type { NodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { useAgentPoll } from "./use-gs-poll";

const POLL_INTERVAL_MS = 2000;
/** How long after a save the station may be silent: on a personal computer its
 * control service restarts then. */
const RESTART_MS = 10_000;

interface Known {
  /** The station it was read from. */
  station: string;
  /** Null when the station has no such setting. */
  view: FleetRouterView | null;
  /** Warnings only the answer to the last save carried. */
  notes: readonly string[];
}

export interface FleetRouter {
  /** Null until the station has answered. */
  router: FleetRouterView | null;
  /** False when the station's software does not know the router. */
  supported: boolean;
  /** A save just landed, so a call that fails now says nothing. */
  restarting: boolean;
  /** Save the settings; rejects with the station's refusal. */
  save: (update: FleetRouterUpdate, opts?: ArmedOverrideOptions) => Promise<void>;
}

const noRoute = (err: unknown) => err instanceof AgentHttpError && (err.status === 404 || err.status === 501);

export function useFleetRouter(nodeDeviceId: string | null, direct: NodeDirectAgent | null): FleetRouter {
  // The demo's stations share one agent, so each is told apart by its own name.
  const demo = isDemoMode() && direct !== null && nodeDeviceId !== null;
  const agentUrl = demo ? (fleetContext(nodeDeviceId)?.baseUrl ?? null) : (direct?.agentUrl ?? null);
  const apiKey = direct?.apiKey ?? null;
  const api = useMemo(() => fleetNetworkApi(agentUrl, apiKey), [agentUrl, apiKey]);

  const [last, setLast] = useState<Known | null>(null);
  const [restarting, setRestarting] = useState(false);
  const restartTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(restartTimer.current), []);
  // Counts the saves begun and ended: a read that overlapped one is older than
  // what the save answered.
  const saves = useRef(0);

  const read = async (station: FleetNetworkApi, live: () => boolean) => {
    const before = saves.current;
    const current = () => live() && saves.current === before;
    try {
      const view = await station.getFleetRouter();
      if (!current()) return;
      setLast((was) => ({
        station: station.baseUrl,
        view,
        notes: was?.station === station.baseUrl ? was.notes.filter((note) => !view.warnings.includes(note)) : [],
      }));
    } catch (err) {
      if (current() && noRoute(err)) setLast({ station: station.baseUrl, view: null, notes: [] });
    }
  };
  useAgentPoll(agentUrl, apiKey, POLL_INTERVAL_MS, read, fleetNetworkApi);

  const save = async (update: FleetRouterUpdate, opts?: ArmedOverrideOptions) => {
    if (!api) throw new Error("The ground station has no address here");
    saves.current += 1;
    try {
      const view = await api.setFleetRouter(update, opts);
      setLast({ station: api.baseUrl, view, notes: view.warnings });
      setRestarting(true);
      clearTimeout(restartTimer.current);
      restartTimer.current = setTimeout(() => setRestarting(false), RESTART_MS);
    } finally {
      saves.current += 1;
    }
  };

  const known = api && last?.station === api.baseUrl ? last : null;
  const router = useMemo(() => {
    if (!known?.view) return null;
    return { ...known.view, warnings: [...new Set([...known.view.warnings, ...known.notes])] };
  }, [known]);
  return { router, supported: known === null || known.view !== null, restarting, save };
}
