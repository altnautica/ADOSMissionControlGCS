/**
 * @module mock/mock-fc-setup-engine
 * @description The demo setup engine of one drone: its wizards and step
 * records, the steps that run on their own (accelerometer on PX4, compass,
 * autotune) and what each action does. `mock-fc-setup.ts` serves it over the
 * setup routes.
 */

import { SetupRequestError } from "@/lib/fc-setup/client";
import type { Wizard } from "@/lib/fc-setup/types";
import { resolveNodeId, useNodeRegistryStore } from "@/stores/node-registry";
import { DEMO_DRONES, demoPackVoltage } from "./drones";
import { detected } from "./mock-fc-detected";
import { ACCEL_POSE_COUNT, accelImage, action, baseStep, enterStep, frameDefaults } from "./mock-fc-setup-steps";
import { frameSupported, outputTests, SETUP_VEHICLES, type Json, type SetupVehicle } from "./mock-fc-setup-vehicle";
import { demoFcProfile } from "./mock-pilot-wire";

export type WizardId = "ground" | "air";

export interface DemoState {
  deviceId: string;
  vehicle: SetupVehicle;
  /** The frame chosen so far: the later steps follow it. */
  frame: Json;
  wizards: Record<WizardId, { state: Wizard["state"]; completed_at: string | null }>;
  steps: Record<string, Json>;
  order: Record<WizardId, readonly string[]>;
  snapshots: { file: string; ts: string }[];
  /** Stream subscribers; frames are wire-shaped, as the agent sends them. */
  listeners: Set<(frame: Json) => void>;
  timer: ReturnType<typeof setInterval> | null;
  /** One step run on its own while its wizard is not running, as the agent
   *  reports it in the status's top-level `running`. */
  single: { wizard: WizardId; step: string } | null;
  /** The last parameter restore, as the status reports it. */
  revert: Json | null;
}

/** What an air step measured, where it is more than a pass. */
const MEASURED: Record<string, Json> = {
  first_hover: { vibration: "pass" },
  first_flight: { trim_throttle: 47 },
  airspeed_cal: { arspd_ratio: 2.04 },
  tecs_measure: { tecs_clmb_max: 4.6, tecs_sink_min: 1.8, tecs_sink_max: 5.2 },
};

export function create(deviceId: string): DemoState {
  const fc = detected(deviceId);
  // On a vehicle it does not set up, the agent lists a copter's steps, blocked.
  const vehicle = SETUP_VEHICLES[fc.setup ?? "copter"];
  const frame = frameDefaults(vehicle);
  const steps: Record<string, Json> = {};
  for (const s of vehicle.ground) steps[`ground/${s}`] = baseStep("ground", s);
  for (const s of vehicle.air) steps[`air/${s}`] = baseStep("air", s);
  if (fc.setup) {
    Object.assign(steps["ground/detect"], {
      state: "done",
      result: { firmware: `${fc.firmware} ${fc.version}`, ...(fc.vehicleClass && { vehicle_class: fc.vehicleClass }) },
    });
    // The run was interrupted on the frame step: it keeps its operator state.
    enterStep(steps["ground/frame"], vehicle, frame, packVolts(deviceId));
  }
  return {
    deviceId,
    vehicle,
    frame,
    wizards: { ground: { state: fc.setup ? "interrupted" : "not_started", completed_at: null }, air: { state: "not_started", completed_at: null } },
    steps,
    order: { ground: vehicle.ground, air: vehicle.air },
    snapshots: [],
    listeners: new Set(),
    timer: null,
    single: null,
    revert: null,
  };
}

/** The demo drone's arm state, as the mock flight engine mirrors it into the registry. */
function isArmed(e: DemoState): boolean {
  return useNodeRegistryStore.getState().getEntry(resolveNodeId(e.deviceId))?.fc.armState === "armed";
}

/** The pack voltage the demo drone's telemetry shows, to the hundredth; before
 *  any arrives, the one it starts with. */
function packVolts(deviceId: string): number {
  const live = useNodeRegistryStore.getState().getEntry(resolveNodeId(deviceId))?.fc.battery?.voltage;
  const start = DEMO_DRONES.find((d) => d.id === deviceId)?.batteryStart ?? 100;
  return Number((live ?? demoPackVoltage(start)).toFixed(2));
}

/** Why a wizard cannot start now. Like the agent, an armed aircraft blocks the
 *  ground wizard (its calibrations). */
function blockersOf(e: DemoState, id: WizardId): string[] {
  if (!detected(e.deviceId).setup) return ["setup.blocker.unsupported_firmware"];
  if (id === "air") return e.wizards.ground.state === "done" ? [] : ["setup.blocker.ground_required"];
  return isArmed(e) ? ["setup.blocker.armed"] : [];
}

/** Refuse a start, resume or step run as the agent does. */
export function refuseBlocked(e: DemoState, id: WizardId, step?: string): void {
  const [first] = blockersOf(e, id);
  // The agent refuses calibrations on an armed aircraft with `armed`.
  if (first) throw new SetupRequestError(409, first === "setup.blocker.armed" ? "armed" : first, "blocked");
  if (step === "outputs") requireFrame(e.frame);
}

/** The engine refuses a frame it has no motor layout for (a helicopter's). */
function requireFrame(frame: Json): void {
  if (!frameSupported(frame)) throw new SetupRequestError(409, "unsupported_frame", "unsupported frame");
}

export function wizardOf(e: DemoState, id: WizardId): Json {
  const blockers = blockersOf(e, id);
  return {
    id,
    state: e.wizards[id].state,
    available: blockers.length === 0,
    blockers,
    completed_at: e.wizards[id].completed_at,
    steps: e.order[id].map((s) => e.steps[`${id}/${s}`]),
  };
}

/** The first step of the wizard that is neither done nor skipped. */
export function nextStep(e: DemoState, id: WizardId): string | null {
  return e.order[id].find((s) => !["done", "skipped"].includes(e.steps[`${id}/${s}`].state as string)) ?? null;
}

export function statusOf(e: DemoState): Json {
  const fc = detected(e.deviceId);
  const running = (["ground", "air"] as const).find((w) => e.wizards[w].state === "running");
  const current = running ? nextStep(e, running) : null;
  const results: Record<string, Json> = {};
  for (const [k, s] of Object.entries(e.steps)) if (s.result) results[k.split("/")[1]] = s.result as Json;
  return {
    v: 1,
    uid: "demo-0042",
    firmware: fc.firmware,
    firmware_version: fc.version,
    vehicle_class: fc.vehicleClass,
    running: running && current ? { wizard: running, step: current } : e.single,
    wizards: [wizardOf(e, "ground"), wizardOf(e, "air")],
    report: { date: e.wizards.ground.completed_at, firmware: fc.firmware, firmware_version: fc.version, vehicle_class: fc.vehicleClass, steps: results, snapshots: e.snapshots },
    revert: e.revert,
  };
}

function emit(e: DemoState, step: Json): void {
  for (const fn of e.listeners) fn({ kind: "step", ts_ms: Date.now(), data: step });
}

function emitWizard(e: DemoState, id: WizardId): void {
  for (const fn of e.listeners) fn({ kind: "wizard", ts_ms: Date.now(), data: wizardOf(e, id) });
}

/** Make `step` the wizard's current one. */
export function enter(e: DemoState, wizard: WizardId, step: string): Json {
  const s = e.steps[`${wizard}/${step}`];
  enterStep(s, e.vehicle, e.frame, packVolts(e.deviceId));
  return s;
}

function finish(e: DemoState, s: Json, result: Json): void {
  const { wizard, step } = s as { wizard: WizardId; step: string };
  const args = { ...(s.args as Json) };
  delete args.inputs;
  Object.assign(s, { state: "done", progress: null, actions: [], live: {}, args, result });
  emit(e, s);
  if (e.single?.wizard === wizard && e.single.step === step) e.single = null;
  if (e.wizards[wizard].state !== "running") return;
  const next = nextStep(e, wizard);
  if (next) {
    emit(e, enter(e, wizard, next));
  } else {
    e.wizards[wizard] = { state: "done", completed_at: new Date().toISOString() };
    emitWizard(e, wizard);
    // Completing the ground wizard unlocks the air wizard: push its new
    // availability too, as the agent's fresh view does.
    if (wizard === "ground") emitWizard(e, "air");
  }
}

/** Stop a step: it reads why, and offers Retry. */
export function fail(s: Json, blocker: string): void {
  Object.assign(s, { state: "failed", progress: null, actions: [action("retry")], blockers: [blocker] });
}

/** Move the steps that run on their own. */
export function tick(e: DemoState): void {
  for (const s of Object.values(e.steps)) {
    if (s.state !== "running") continue;
    const from = (s.progress as number) ?? 0;
    if (s.step === "accel") {
      // Each side is held for a second.
      const p = Math.round(from * ACCEL_POSE_COUNT * 2 + 1) / (ACCEL_POSE_COUNT * 2);
      if (p >= 1) {
        finish(e, s, { pass: true });
        continue;
      }
      const pose = Math.floor(p * ACCEL_POSE_COUNT);
      Object.assign(s, { progress: p, image: accelImage(e.vehicle, pose), live: { pose: pose + 1 } });
    } else if (s.step === "compass") {
      const p = Math.min(1, from + 0.1);
      if (p >= 1) {
        finish(e, s, { compass_fitness: 9.4 });
        continue;
      }
      Object.assign(s, { progress: p, live: { compass_pct: Math.round(p * 100), attempt: 1 } });
    } else if (s.step === "autotune") {
      // About 50 s in all.
      const p = Math.min(1, from + 0.01);
      const { stages, before, after } = e.vehicle.tune;
      if (p >= 1) {
        finish(e, s, { gains_before: before, gains_after: after });
        continue;
      }
      const stage = stages.find((t) => p < t.until) ?? stages[stages.length - 1];
      Object.assign(s, {
        progress: p,
        body_key: `setup.autotune.body.${stage.variant}`,
        live: {
          autotune_axis: stage.axis,
          phase: "twitch",
          altitude_m: stage.altitude_m,
          wind_mps: 2.1,
          battery_pct: Math.round(92 - p * 30),
          last_text: stage.text,
        },
      });
    } else continue;
    emit(e, s);
  }
}

/** Ask about output `n` of the outputs step, or finish after the last. */
function askOutput(e: DemoState, s: Json, n: number): void {
  const test = outputTests(e.vehicle, e.frame)[n];
  if (!test) {
    finish(e, s, { pass: true });
    return;
  }
  Object.assign(s, {
    image: test.image,
    args: { n: test.motor ?? test.index },
    live: { output_kind: test.kind, output_index: test.index, ...(test.motor && { motor_number: test.motor }), question_key: test.question },
    actions: [action("answer_yes"), action("answer_no", "secondary")],
  });
  emit(e, s);
}

export function doAction(e: DemoState, wizard: WizardId, step: string, id: string, args: Json): Json {
  const s = e.steps[`${wizard}/${step}`];
  switch (`${step}:${id}`) {
    case "accel:next_pose": {
      const done = ((s.live as Json).pose as number) ?? 1;
      if (done >= ACCEL_POSE_COUNT) {
        finish(e, s, { pass: true });
      } else {
        Object.assign(s, { image: accelImage(e.vehicle, done), progress: done / ACCEL_POSE_COUNT, live: { pose: done + 1 } });
        emit(e, s);
      }
      break;
    }
    case "frame:apply": {
      const chosen = Object.fromEntries(Object.keys(e.frame).map((name) => [name, args[name] ?? e.frame[name]]));
      requireFrame(chosen);
      e.frame = chosen;
      finish(e, s, chosen);
      break;
    }
    case "outputs:test":
      askOutput(e, s, 0);
      break;
    case "outputs:answer_yes":
    case "outputs:answer_no": {
      const { output_kind, output_index } = s.live as Json;
      askOutput(e, s, outputTests(e.vehicle, e.frame).findIndex((t) => t.kind === output_kind && t.index === output_index) + 1);
      break;
    }
    case "battery:apply": {
      const { capacity, multiplier } = e.vehicle.battery;
      const reported = packVolts(e.deviceId);
      const measured = typeof args.measured_v === "number" ? args.measured_v : reported;
      finish(e, s, {
        capacity_mah: args.capacity_mah ?? capacity,
        batt_volt_mult: Number(((multiplier * measured) / reported).toFixed(3)),
      });
      break;
    }
    case "ados_profile:apply": {
      const now = new Date().toISOString();
      e.snapshots = [...e.snapshots, { file: `${now.replace(/[:.]/g, "-")}.param`, ts: now }];
      // The demo pilot's fc_profile row reads OK from now on.
      demoFcProfile.applied = true;
      finish(e, s, { pass: true });
      break;
    }
    case "ados_intro:use_ados":
    case "ados_intro:keep_fc":
      finish(e, s, { control_mode: id === "use_ados" ? "ados" : "fc_manual" });
      break;
    case "ados_intro:use_ados_no_rc":
      finish(e, s, { control_mode: "ados", rc_receiver: "absent" });
      break;
    case "autotune:start":
      Object.assign(s, { state: "running", progress: 0, actions: [action("abort", "danger", "hold")] });
      emit(e, s);
      break;
    default:
      if (id === "cancel" || id === "abort") {
        fail(s, id === "cancel" ? "setup.blocker.cancelled" : "setup.abort.operator");
        emit(e, s);
      } else if (id === "retry") {
        emit(e, enter(e, wizard, step));
      } else {
        finish(e, s, MEASURED[step] ?? { pass: true });
      }
  }
  return s;
}
