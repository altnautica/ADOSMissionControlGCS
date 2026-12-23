/**
 * Every parameter a configuration page reads must exist on the vehicle that
 * shows the page. The pages are mounted exactly as the Setup tab mounts them,
 * once per demo vehicle, and every name they ask the flight controller for is
 * checked against the bundled firmware metadata. A name that is in neither the
 * metadata, the rename table nor PX4's board-generated families is a mistake:
 * the page would show it as "not present" on every aircraft.
 *
 * A page made of a spec is also checked field by field, so a name behind a
 * condition the demo vehicle does not meet is caught too.
 *
 * @license GPL-3.0-only
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { act, cleanup, render } from "@testing-library/react";
import { ungzip } from "pako";
import { Suspense, lazy, type ComponentType } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { IntlWrapper } from "../helpers/intl-wrapper";
import messages from "../../locales/en.json";

vi.mock("next/dynamic", () => ({
  default: (load: () => Promise<{ default: ComponentType<object> } | ComponentType<object>>) => {
    const Page = lazy(() => load().then((loaded) => ("default" in loaded ? loaded : { default: loaded })));
    return function DynamicPage(props: object) {
      return <Suspense fallback={null}><Page {...props} /></Suspense>;
    };
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { FC_PAGES, visiblePages, type FcPageEntry } from "@/components/fc/pages";
import { resolvePage } from "@/components/fc/workbench/resolve-page";
import { firmwareFamily, type GateVehicle } from "@/components/fc/workbench/vehicle-gate";
import { COPTER_PRESETS } from "@/components/fc/pid/pid-presets";
import { OLDER_RELEASE_PARAMS } from "@/lib/fc/older-release-params";
import { PARAM_RENAMES } from "@/lib/fc/param-renames";
import { isPx4BoardParam } from "@/lib/fc/px4-board-params";
import { VIRTUAL_PARAMS } from "@/lib/protocol/msp/virtual-params";
import type { DroneProtocol, FirmwareType, VehicleClass } from "@/lib/protocol/types";
import type { ParameterReadOptions } from "@/lib/protocol/types/protocol";
import { INavMockProtocol } from "@/mock/inav-mock-protocol";
import type { MockFirmware } from "@/mock/mock-firmware";
import { MockProtocol } from "@/mock/mock-protocol";
import { useDroneManager } from "@/stores/drone-manager";

const VEHICLES: readonly MockFirmware[] = [
  "ardupilot-copter", "ardupilot-heli", "ardupilot-plane", "ardupilot-plane-tailsitter", "ardupilot-plane-tiltrotor",
  "ardupilot-rover", "ardupilot-boat", "ardupilot-sub", "px4", "px4-vtol", "betaflight",
];

/** Pages that talk to the companion or read no flight-controller parameter. */
const NOT_PARAMETER_PAGES: Record<string, true> = {
  "aircraft-setup": true, "fc-source": true, firmware: true, mavlink: true, logs: true, cli: true,
  "sensor-graphs": true, diagnostics: true, debug: true, signing: true,
};

/** Pages that show the same setting on purpose, because each needs it beside its own. */
const SHARED_PAGES = new Set([
  "ap-motors+outputs", "ap-esc+outputs", "failsafe+receiver", "ports+radio", "failsafe+power", "failsafe+geofence", "notch+pid",
  "frame+vtol", "airspeed+tecs", "airspeed+tecs+vtol", "ap-plane-flight+vtol", "ap-rover-drive+pid", "ap-speeds+ap-sub-pilot",
  "px4-estimator+sensors", "px4-flight-behavior+px4-safety", "px4-attitude+px4-flight-behavior", "bf-filters+bf-motors",
]);

const previousNames = new Set(PARAM_RENAMES.map((r) => r.previous));
const currentNames = new Set(PARAM_RENAMES.map((r) => r.current));

function metadataNames(firmware: string): Set<string> {
  const file = path.resolve(__dirname, `../../public/param-metadata/${firmware}.json.gz`);
  const snapshot = JSON.parse(ungzip(readFileSync(file), { to: "string" })) as { params: { name: string }[] };
  return new Set(snapshot.params.map((p) => p.name));
}

const knownByFirmware = new Map<FirmwareType, Set<string>>();

/** Names the vehicle cannot have, as `NAME` or `canonical -> NATIVE`. */
function unknownNames(protocol: DroneProtocol, names: Iterable<string>): string[] {
  const firmware = protocol.getVehicleInfo()!.firmwareType;
  const known = knownByFirmware.get(firmware)!;
  const handler = protocol.getFirmwareHandler()!;
  const bad: string[] = [];
  for (const name of names) {
    const native = handler.mapParameterName(name);
    if (known.has(native) || (firmware === "px4" && isPx4BoardParam(native))) continue;
    // A previous spelling is asked for only beside its current one, and a dropped one only of a vehicle that has it.
    if (firmware.startsWith("ardupilot") && (previousNames.has(native) || native in OLDER_RELEASE_PARAMS)) continue;
    bad.push(native === name ? name : `${name} -> ${native}`);
  }
  return bad.sort();
}

function gateVehicle(protocol: DroneProtocol): GateVehicle {
  const info = protocol.getVehicleInfo()!;
  return {
    supports: (cap) => !!protocol.getCapabilities()[cap],
    hasFacet: (facet) => !!protocol.facets[facet],
    firmwareType: info.firmwareType,
    vehicleClass: info.vehicleClass as VehicleClass,
    vehicleType: info.vehicleType,
  };
}

const shownPages = (protocol: DroneProtocol) => visiblePages(gateVehicle(protocol));

/** The names one vehicle's version of a spec page asks for, and the groups that match nothing it has. */
async function specNames(entry: FcPageEntry, protocol: DroneProtocol, has: Set<string>) {
  const info = protocol.getVehicleInfo()!;
  const vehicle = { family: firmwareFamily(info.firmwareType), vehicleClass: info.vehicleClass, metadata: new Map() };
  const spec = await entry.spec!();
  const named = resolvePage(spec, { ...vehicle, names: null });
  const resolved = resolvePage(spec, { ...vehicle, names: has });
  return {
    resolved: resolved.flatMap((g) => g.fields.map((f) => f.param)),
    names: named.flatMap((g) => g.fields.map((f) => f.param)),
    empty: resolved.filter((g) => g.spec.match && g.fields.length === 0).map((g) => g.spec.id),
  };
}

/** Mount one page and return every parameter name it asked the vehicle for. */
async function namesReadBy(page: FcPageEntry, protocol: MockProtocol | INavMockProtocol): Promise<Set<string>> {
  const asked = new Set<string>();
  const real = protocol.getParameter.bind(protocol) as DroneProtocol["getParameter"];
  protocol.getParameter = (name: string, opts?: ParameterReadOptions) => {
    asked.add(name);
    return real(name, opts);
  };
  if (protocol instanceof INavMockProtocol) {
    const { getSetting, getSettingInfo } = protocol.settings;
    protocol.settings.getSetting = (name) => {
      asked.add(name);
      return getSetting(name);
    };
    protocol.settings.getSettingInfo = (name) => {
      asked.add(name);
      return getSettingInfo(name);
    };
  }
  await act(async () => {
    render(
      <IntlWrapper>
        <page.component droneId="d1" droneName="Drone" nodeDeviceId={null} />
      </IntlWrapper>,
    );
  });
  // The page module loads, then its parameters.
  await vi.waitFor(() => expect(document.body.textContent).not.toBe(""), { timeout: 10_000 });
  await act(async () => { await sleep(30); });
  return asked;
}

function select(protocol: MockProtocol | INavMockProtocol): void {
  useDroneManager.setState({
    drones: new Map([["d1", { id: "d1", name: "Drone", protocol, vehicleInfo: protocol.getVehicleInfo()! } as never]]),
    selectedDroneId: "d1",
  });
}

beforeAll(() => {
  for (const fw of ["ardupilot-copter", "ardupilot-plane", "ardupilot-rover", "ardupilot-sub", "px4"] as const) {
    knownByFirmware.set(fw, metadataNames(fw));
  }
  // Betaflight has no named parameters over MSP; these are the ones the adapter defines.
  knownByFirmware.set("betaflight", new Set(VIRTUAL_PARAMS.keys()));
  vi.stubGlobal("fetch", async (url: string) => {
    if (!String(url).startsWith("/param-metadata/")) throw new Error("offline");
    return new Response(readFileSync(path.resolve(__dirname, `../../public${url}`)));
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
});

describe("rename table", () => {
  it("names only current parameters as current", () => {
    const all = new Set([...knownByFirmware.values()].flatMap((names) => [...names]));
    expect([...currentNames].filter((n) => !all.has(n))).toEqual([]);
  });
});

describe.each(VEHICLES)("%s", (firmware) => {
  it("carries only parameters its firmware has in the demo", async () => {
    const protocol = new MockProtocol(firmware);
    expect(unknownNames(protocol, protocol.getCachedParameterNames())).toEqual([]);
  });

  const pages = shownPages(new MockProtocol(firmware)).filter((entry) => !NOT_PARAMETER_PAGES[entry.id]);
  it.each(pages)("$id asks only for parameters the vehicle has", async (page) => {
    const protocol = new MockProtocol(firmware);
    select(protocol);
    const asked = await namesReadBy(page, protocol);
    expect(unknownNames(protocol, asked), `${page.id} on ${firmware}`).toEqual([]);
  }, 20_000);
});

describe("inav", () => {
  const settingNames = metadataNames("inav");
  const pages = shownPages(new INavMockProtocol({ vehicleClass: "plane" })).filter((entry) => !NOT_PARAMETER_PAGES[entry.id]);

  it.each(pages)("$id asks only for settings iNav has", async (page) => {
    const protocol = new INavMockProtocol({ vehicleClass: "plane" });
    await protocol.connect(null as never);
    select(protocol);
    const asked = await namesReadBy(page, protocol);
    expect([...asked].filter((name) => !settingNames.has(name)).sort(), page.id).toEqual([]);
  }, 20_000);
});

describe("PID starting points", () => {
  it("set only gains the copter has", () => {
    const names = COPTER_PRESETS.flatMap((preset) => Object.keys(preset.values));
    expect(unknownNames(new MockProtocol("ardupilot-copter"), names)).toEqual([]);
  });
});

describe("page specs", () => {
  const specPages = FC_PAGES.filter((entry) => entry.spec);

  it("name only parameters a PX4 rover has", async () => {
    const known = knownByFirmware.get("px4")!;
    const spec = await FC_PAGES.find((entry) => entry.id === "px4-rover")!.spec!();
    const groups = resolvePage(spec, { family: "px4", vehicleClass: "rover", metadata: new Map(), names: known });
    const named = spec.groups.flatMap((g) => g.fields ?? []).map((f) => f.param);
    expect(named.filter((name) => !known.has(name))).toEqual([]);
    expect(groups.filter((g) => g.fields.length === 0).map((g) => g.spec.id)).toEqual([]);
  });

  it.each(VEHICLES)("name only parameters %s has", async (firmware) => {
    const protocol = new MockProtocol(firmware);
    const known = knownByFirmware.get(protocol.getVehicleInfo()!.firmwareType)!;
    for (const entry of shownPages(protocol).filter((e) => e.spec)) {
      const { names, empty } = await specNames(entry, protocol, known);
      expect(unknownNames(protocol, names), entry.id).toEqual([]);
      expect(names.filter((name, i) => names.indexOf(name) !== i), `${entry.id} names a parameter twice`).toEqual([]);
      expect(empty, `${entry.id} has groups that match nothing`).toEqual([]);
    }
  });

  it.each(VEHICLES)("offer each setting of %s on one page, apart from pages known to share", async (firmware) => {
    const protocol = new MockProtocol(firmware);
    const known = knownByFirmware.get(protocol.getVehicleInfo()!.firmwareType)!;
    const pagesOf = new Map<string, string[]>();
    for (const entry of shownPages(protocol).filter((e) => e.spec)) {
      const { resolved } = await specNames(entry, protocol, known);
      for (const name of resolved) pagesOf.set(name, [...(pagesOf.get(name) ?? []), entry.id]);
    }
    const shared = [...pagesOf].map(([name, ids]) => ({ name, pages: ids.sort().join("+") }))
      .filter(({ pages }) => pages.includes("+") && !SHARED_PAGES.has(pages));
    expect(shared).toEqual([]);
  });

  it("offer every Betaflight setting the adapter reads", async () => {
    // Left to the full list: board wiring, debugging, a gain that needs compass hold. The blackbox page has a control of its own.
    const elsewhere = /^BF_(PID_MAG_|MOTOR_PWM_INVERSION|GYRO_TO_USE|DEBUG_MODE|BLACKBOX_(RATE|P_DENOM))/;
    const offered = new Set<string>();
    for (const entry of specPages) for (const group of (await entry.spec!()).groups) for (const field of group.fields ?? []) offered.add(field.param);
    expect([...VIRTUAL_PARAMS.keys()].filter((name) => !offered.has(name) && !elsewhere.test(name))).toEqual([]);
  });

  it.each(["copter", "plane"] as const)("offer each iNav setting on one page of a %s", async (vehicleClass) => {
    const protocol = new INavMockProtocol({ vehicleClass });
    const pagesOf = new Map<string, string[]>();
    for (const entry of shownPages(protocol).filter((e) => e.spec)) {
      const { resolved } = await specNames(entry, protocol, metadataNames("inav"));
      for (const name of resolved) pagesOf.set(name, [...(pagesOf.get(name) ?? []), entry.id]);
    }
    // The braking curve is drawn against the lean the vehicle is allowed.
    expect([...pagesOf].filter(([name, ids]) => ids.length > 1 && name !== "nav_mc_bank_angle")).toEqual([]);
    const wanted = [
      "platform_type", "mixer_automated_switch", "mixer_switch_trans_timer", "servo_protocol", "servo_pwm_rate", "looptime",
      "align_board_roll", "align_board_pitch", "align_board_yaw", "align_mag", "baro_hardware", "mag_hardware", "pitot_hardware", "rangefinder_hardware", "opflow_hardware",
      "safehome_usage_mode", "safehome_max_distance", "throttle_scale", "telemetry_inverted", "mavlink_sysid",
      ...[...metadataNames("inav")].filter((name) => name.startsWith("geozone_") && !(name === "geozone_mr_stop_distance" && vehicleClass === "plane")),
      ...(vehicleClass === "copter" ? ["nav_mc_pos_deceleration_time"] : ["nav_fw_control_smoothness"]),
    ];
    expect(wanted.filter((name) => !pagesOf.has(name))).toEqual([]);
  });

  it("name only settings iNav has", async () => {
    const settingNames = metadataNames("inav");
    const protocol = new INavMockProtocol({ vehicleClass: "plane" });
    for (const entry of shownPages(protocol).filter((e) => e.spec)) {
      const { names, empty } = await specNames(entry, protocol, settingNames);
      expect(names.filter((name) => !settingNames.has(name)), entry.id).toEqual([]);
      expect(empty, entry.id).toEqual([]);
    }
  });

  it("carry the id they are registered under, with every text in the locale file", async () => {
    for (const entry of specPages) {
      const spec = await entry.spec!();
      expect(spec.id).toBe(entry.id);
      const missing = [
        ...[spec.title, spec.help].filter((k) => !(k in messages.fcPages)),
        ...spec.groups.flatMap((g) => [g.title, g.help]).filter((k) => k && !(k in messages.fcGroups)),
        ...spec.groups.flatMap((g) => g.fields ?? []).flatMap((f) => f.label ?? []).filter((k) => !(k in messages.fcFields)),
        ...spec.groups.flatMap((g) => (g.table ? [g.table.row, ...g.table.columns.map((c) => c.label)] : [])).filter((k) => !(k in messages.fcFields)),
      ];
      expect(missing, entry.id).toEqual([]);
    }
  });
});
