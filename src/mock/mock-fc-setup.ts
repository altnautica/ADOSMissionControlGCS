/**
 * @module mock/mock-fc-setup
 * @description Demo stand-in for a drone agent's flight-controller setup
 * engine (`/api/v1/fc-setup`), so the aircraft setup wizard and the
 * agent-routed calibration panels work without a drone. It plays the steps the
 * agent sends for the drone's vehicle (`mock-fc-setup-vehicle.ts`). The ground
 * wizard starts interrupted (the agent restarted mid-run) on the frame step;
 * the air wizard waits on it. A vehicle the agent does not set up (a rover,
 * boat or submarine, Betaflight, iNav) reads blocked.
 */

import { fcSetupUrls, SetupRequestError, type SetupTransport } from "@/lib/fc-setup/client";
import { parseFrame } from "@/lib/fc-setup/parse";
import type { SetupFrame } from "@/lib/fc-setup/types";
import { create, doAction, enter, fail, nextStep, refuseBlocked, statusOf, tick, wizardOf, type DemoState, type WizardId } from "./mock-fc-setup-engine";
import type { Json } from "./mock-fc-setup-vehicle";
import { demoFcProfile } from "./mock-pilot-wire";

const engines = new Map<string, DemoState>();

function engine(deviceId: string): DemoState {
  let e = engines.get(deviceId);
  if (!e) {
    e = create(deviceId);
    engines.set(deviceId, e);
  }
  return e;
}

function parsePath(path: string): string[] {
  return path.slice(fcSetupUrls.status().length).split("/").filter(Boolean).map(decodeURIComponent);
}

const asWizard = (w: string): WizardId => {
  if (w !== "ground" && w !== "air") throw new SetupRequestError(422, "setup.err.not_found", "unknown wizard");
  return w;
};

/** The demo setup transport for one demo drone. */
export function demoSetupTransport(deviceId: string): SetupTransport {
  const e = engine(deviceId);
  return {
    get: async () => statusOf(e),
    post: async (path, body) => {
      const parts = parsePath(path);
      if (parts[0] === "revert") {
        // The demo's restore ends as the agent's does: written, checked, and
        // the aircraft not set up.
        const snapshot = String((body as Json)?.snapshot ?? "");
        e.wizards = create(deviceId).wizards;
        e.wizards.ground.state = "not_started";
        e.revert = { snapshot, state: "done", failed: [] };
        return { ok: true, writes: 42, snapshot };
      }
      const wizard = asWizard(parts[0]);
      if (parts[1] === "start") {
        refuseBlocked(e, wizard);
        e.wizards[wizard] = { state: "running", completed_at: null };
        e.single = null;
        const first = e.order[wizard].find((id) => e.steps[`${wizard}/${id}`].state !== "done");
        if (first) enter(e, wizard, first);
        return { ok: true, wizard: wizardOf(e, wizard) };
      }
      if (parts[1] === "resume") {
        refuseBlocked(e, wizard);
        // Like the agent: only an interrupted run resumes, from its first
        // unfinished step, keeping every step record.
        if (e.wizards[wizard].state !== "interrupted") throw new SetupRequestError(409, "not_interrupted", "not interrupted");
        e.wizards[wizard] = { state: "running", completed_at: null };
        const next = nextStep(e, wizard);
        if (next && e.steps[`${wizard}/${next}`].state === "pending") enter(e, wizard, next);
        return { ok: true, wizard: wizardOf(e, wizard) };
      }
      if (parts[1] === "abort") {
        // Like the agent: the step in progress stops and reads Cancelled.
        for (const id of e.order[wizard]) {
          const s = e.steps[`${wizard}/${id}`];
          if (s.state === "running" || s.state === "waiting_user") fail(s, "setup.blocker.cancelled");
        }
        if (e.single?.wizard === wizard) e.single = null;
        if (e.wizards[wizard].state === "running") e.wizards[wizard] = { state: "aborted", completed_at: null };
        return { ok: true, wizard: wizardOf(e, wizard) };
      }
      const step = parts[2];
      if (parts[1] !== "steps" || !step || !e.steps[`${wizard}/${step}`]) {
        throw new SetupRequestError(422, "setup.err.not_found", "unknown step");
      }
      if (parts[3] === "run") {
        refuseBlocked(e, wizard, step);
        const s = enter(e, wizard, step);
        if (e.wizards[wizard].state !== "running") e.single = { wizard, step };
        return { ok: true, step: s };
      }
      if (parts[3] === "actions" && parts[4]) {
        const args = ((body as Json)?.args as Json) ?? {};
        return { ok: true, step: doAction(e, wizard, step, parts[4], args) };
      }
      throw new SetupRequestError(422, "setup.err.not_found", "unknown route");
    },
    openStream: (onFrame, onOpen) => {
      // The same parser the agent stream goes through.
      const listener = (raw: Json) => {
        const frame: SetupFrame | null = parseFrame(raw);
        if (frame) onFrame(frame);
      };
      e.listeners.add(listener);
      if (!e.timer) e.timer = setInterval(() => tick(e), 500);
      queueMicrotask(() => onOpen?.());
      return () => {
        e.listeners.delete(listener);
        if (e.listeners.size === 0 && e.timer) {
          clearInterval(e.timer);
          e.timer = null;
        }
      };
    },
  };
}

/** Test seam: drop every demo engine. */
export function resetDemoSetup(): void {
  for (const e of engines.values()) clearInterval(e.timer ?? undefined);
  engines.clear();
  demoFcProfile.applied = false;
}
