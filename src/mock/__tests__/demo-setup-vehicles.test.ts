/**
 * @license GPL-3.0-only
 *
 * The demo setup engine plays the steps the agent sends for each vehicle:
 * every supported demo drone runs both wizards to their end, with texts and
 * pictures the spec has, and the others read blocked.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fcSetupUrls, fetchSetupStatus, rerunStep, runStepAction, setupErrorKey, startWizard } from "@/lib/fc-setup/client";
import { SETUP_IMAGES } from "@/lib/fc-setup/setup-images";
import { hasSetupText, setupRefusalText } from "@/lib/fc-setup/strings";
import type { SetupStep } from "@/lib/fc-setup/types";
import { DEMO_DRONES, DEMO_PACK_CELLS, demoPackVoltage } from "../drones";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { detected } from "../mock-fc-detected";
import { demoSetupTransport, resetDemoSetup } from "../mock-fc-setup";
import { demoReadiness } from "../mock-pilot-readiness";

/** Runs both wizards as an operator who agrees with every step; every step view seen. */
async function play(deviceId: string): Promise<SetupStep[]> {
  const t = demoSetupTransport(deviceId);
  const seen: SetupStep[] = [];
  const stop = t.openStream((f) => {
    if (f.kind === "step") seen.push(f.data);
  });
  for (const wizard of ["ground", "air"] as const) {
    seen.push(...(await startWizard(t, wizard)).steps);
    for (let guard = 0; guard < 400; guard++) {
      const status = await fetchSetupStatus(t);
      const view = status.wizards.find((w) => w.id === wizard)!;
      if (view.state === "done") break;
      const step = view.steps.find((s) => s.step === status.running!.step)!;
      seen.push(step);
      if (step.state === "running") vi.advanceTimersByTime(500);
      else await runStepAction(t, wizard, step.step, step.actions[0].id);
    }
  }
  stop();
  const { wizards } = await fetchSetupStatus(t);
  expect(wizards.map((w) => w.state)).toEqual(["done", "done"]);
  return seen;
}

/** Every text key and picture a step names, inputs included. */
function named(step: SetupStep): { keys: string[]; images: string[] } {
  const question = step.live.question_key;
  return {
    keys: [
      step.title_key,
      step.body_key,
      ...step.actions.map((a) => a.label_key),
      ...step.inputs.flatMap((i) => [i.label_key, ...(i.kind === "enum" ? i.options.map((o) => `${i.label_key}.${o.value}`) : [])]),
      ...step.blockers,
      ...(typeof question === "string" ? [question] : []),
    ],
    images: [...(step.image ? [step.image] : []), ...step.inputs.flatMap((i) => Object.values(i.images))],
  };
}

const imagesOf = (steps: SetupStep[]) => new Set(steps.flatMap((s) => named(s).images));
/** The outputs asked about, in order: motors by their number on the picture, surfaces by channel. */
const questions = (steps: SetupStep[]) => [
  ...new Set(steps.flatMap((s) => (s.step === "outputs" && s.live.question_key ? [`${s.live.output_kind} ${s.live.motor_number ?? s.live.output_index}`] : []))),
];

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  resetDemoSetup();
  vi.useRealTimers();
});

describe("demo setup per vehicle", () => {
  const flown = DEMO_DRONES.filter((d) => detected(d.id).setup && d.firmware !== "ardupilot-heli");

  it.each(flown.map((d) => [d.name, d.id]))("%s runs to the end with texts and pictures the spec has", async (_name, id) => {
    const steps = await play(id);
    const missing = steps.flatMap((s) => {
      const { keys, images } = named(s);
      return [...keys.filter((k) => !hasSetupText(k)), ...images.filter((i) => !(i in SETUP_IMAGES))];
    });
    expect([...new Set(missing)]).toEqual([]);
  });

  it.each(flown.map((d) => [d.name, d.id, d.batteryStart]))("%s is asked about the pack it flies", async (_name, id, charge) => {
    const t = demoSetupTransport(id);
    const { wizards } = await fetchSetupStatus(t);
    const frame = wizards[0].steps.find((s) => s.step === "frame")!;
    expect(frame.inputs.find((i) => i.name === "cells")!.value).toBe(DEMO_PACK_CELLS);
    const battery = await rerunStep(t, "ground", "battery");
    expect(battery.inputs.find((i) => i.name === "measured_v")!.value).toBeCloseTo(demoPackVoltage(charge), 1);
  });

  it("proposes the voltage the drone's telemetry shows now", async () => {
    const spy = vi.spyOn(useNodeRegistryStore.getState(), "getEntry").mockReturnValue({ fc: { battery: { voltage: 21.456 } } } as never);
    const battery = await rerunStep(demoSetupTransport("echo-5"), "ground", "battery");
    spy.mockRestore();
    expect(battery.inputs.find((i) => i.name === "measured_v")!.value).toBe(21.46);
  });

  it("offers a plane its wing and surfaces, never a quad's frame, motors or pictures", async () => {
    const steps = await play("echo-5");
    expect([...imagesOf(steps)].filter((i) => /^(motor_order_|accel_(?!plane_)|compass_rotate$)/.test(i))).toEqual([]);
    expect(steps.flatMap((s) => s.inputs.map((i) => i.name))).not.toContain("frame_class");
    const frame = steps.find((s) => s.step === "frame")!;
    expect(frame.inputs.map((i) => i.name)).toEqual(["wing", "cells"]);
    expect(questions(steps)).toEqual(["surface 1", "surface 2", "surface 4"]);
    expect(steps.find((s) => s.step === "initial_params" && s.inputs.length)!.inputs.map((i) => i.name)).toEqual([
      "airspeed_min",
      "airspeed_max",
      "airspeed_cruise",
      "trim_throttle",
    ]);
    expect(steps.find((s) => s.wizard === "air")!.step).toBe("first_flight");
    expect(steps.find((s) => s.step === "ados_profile" && s.params.length)!.body_key).toBe("setup.ados_profile.body.plane");
  });

  it("tests a VTOL's lift motors, then its surfaces; a tailsitter picks no wing", async () => {
    const tilt = await play("hotel-8");
    // A quad X in its test order: clockwise from the front right.
    expect(questions(tilt)).toEqual(["motor 1", "motor 4", "motor 2", "motor 3", "surface 1", "surface 2", "surface 4"]);
    expect(tilt.find((s) => s.live.motor_number === 4)).toMatchObject({ args: { n: 4 }, live: { output_index: 2 } });
    expect(tilt.find((s) => s.step === "frame")!.inputs.map((i) => i.name)).toEqual(expect.arrayContaining(["frame_class", "wing"]));
    const tail = await play("golf-7");
    // Its two elevons, one on each side.
    expect(questions(tail)).toEqual(["motor 1", "motor 2", "surface 1", "surface 2"]);
    expect(tail.find((s) => s.live.motor_number === 2)!.live.output_index).toBe(3);
    expect(tail.flatMap((s) => s.inputs.map((i) => i.name))).not.toContain("wing");
  });

  it("follows the wing the operator chose", async () => {
    const t = demoSetupTransport("echo-5");
    await runStepAction(t, "ground", "frame", "apply", { wing: "elevon", cells: 6 });
    await rerunStep(t, "ground", "outputs");
    const step = await runStepAction(t, "ground", "outputs", "test");
    expect(step.image).toBe("surfaces_elevon");
    expect(step.live.question_key).toBe("setup.question.surface_elevon_left_up");
  });

  it("asks PX4 for its airframe and writes PX4's own parameters", async () => {
    const steps = await play("charlie-3");
    expect(steps.find((s) => s.step === "frame")!.inputs.map((i) => i.name)).toEqual(["sys_autostart", "prop_in", "motor_kv", "cells"]);
    const profile = steps.find((s) => s.step === "ados_profile" && s.params.length)!;
    expect(profile.params.map((p) => p.name)).toEqual(["COM_OF_LOSS_T", "COM_OBL_RC_ACT", "NAV_DLL_ACT", "COM_DL_LOSS_T"]);
    expect(profile.body_key).toBe("setup.ados_profile.body.px4");
  });

  it.each(["india-9", "juliet-10", "mike-13", "kilo-11", "november-14"])("%s reads not supported and nothing starts", async (id) => {
    const t = demoSetupTransport(id);
    const { wizards } = await fetchSetupStatus(t);
    for (const w of wizards) {
      expect(w).toMatchObject({ state: "not_started", available: false, blockers: ["setup.blocker.unsupported_firmware"] });
      expect(new Set(w.steps.map((s) => s.state))).toEqual(new Set(["pending"]));
    }
    const refused = await startWizard(t, "ground").catch((err: unknown) => err);
    expect(setupErrorKey(refused)).toBe("setup.blocker.unsupported_firmware");
  });

  it("does not call a helicopter a multirotor and refuses its frame", async () => {
    const t = demoSetupTransport("lima-12");
    const status = await fetchSetupStatus(t);
    expect(status.vehicle_class).toBeNull();
    expect(status.wizards[0].steps.find((s) => s.step === "frame")!.image).toBeNull();
    const refused = await t.post(fcSetupUrls.action("ground", "frame", "apply"), {}).catch((err: unknown) => err);
    expect(setupRefusalText(setupErrorKey(refused)!)).toBe("This frame is not supported");
  });
});

describe("demo pilot readiness per vehicle", () => {
  const params = (id: string) => demoReadiness(id).flatMap((r) => ((r.params as { name: string }[] | undefined) ?? []).map((p) => p.name));

  it("names only parameters the flight controller has", () => {
    expect(params("alpha-1")).toContain("FS_GCS_ENABLE");
    expect(params("charlie-3")).toEqual(["COM_OBL_RC_ACT", "NAV_DLL_ACT"]);
    expect(params("echo-5")).toEqual(["MAV_GCS_SYSID", "FS_LONG_TIMEOUT", "RC_OVERRIDE_TIME"]);
    expect(params("india-9")).toEqual([]);
  });
});
