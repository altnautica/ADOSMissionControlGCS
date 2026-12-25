// HDMI display, Bluetooth scan/pair/forget, gamepads, and the generic peripheral plugin manager.

import type {
  BluetoothForgetResult,
  BluetoothPairedList,
  BluetoothPairResult,
  BluetoothScanResult,
  DisplayConfig,
  DisplayUpdate,
  GamepadList,
  GroundInputState,
  PeripheralDetail,
  PeripheralListResponse,
} from "./types";
import { BLUETOOTH_PAIR_TIMEOUT_MS, BLUETOOTH_SCAN_MARGIN_MS } from "@/lib/agent/agent-client/timeout";
import { withForceQuery, type ArmedOverrideOptions } from "@/lib/agent/agent-client/transport";
import type { RcSettings } from "@/lib/input/rc-transmitter";
import { gsRequest, type RequestContext } from "./request";

// --- Display ---

export function getDisplay(ctx: RequestContext): Promise<DisplayConfig> {
  return gsRequest<DisplayConfig>(ctx, "/api/v1/ground-station/display");
}

export function setDisplay(ctx: RequestContext, update: DisplayUpdate): Promise<DisplayConfig> {
  return gsRequest<DisplayConfig>(ctx, "/api/v1/ground-station/display", {
    method: "PUT",
    body: JSON.stringify(update),
  });
}

// --- Bluetooth ---

export function scanBluetooth(
  ctx: RequestContext,
  durationS = 10,
): Promise<BluetoothScanResult> {
  return gsRequest<BluetoothScanResult>(
    ctx,
    "/api/v1/ground-station/bluetooth/scan",
    { method: "POST", body: JSON.stringify({ duration_s: durationS }) },
    durationS * 1000 + BLUETOOTH_SCAN_MARGIN_MS,
  );
}

export function pairBluetooth(ctx: RequestContext, mac: string): Promise<BluetoothPairResult> {
  return gsRequest<BluetoothPairResult>(
    ctx,
    "/api/v1/ground-station/bluetooth/pair",
    { method: "POST", body: JSON.stringify({ mac }) },
    BLUETOOTH_PAIR_TIMEOUT_MS,
  );
}

/** Refused with `AgentArmedRefusal` while the carried vehicle is armed unless
 * `opts.force` is set, as are the two input writes below. */
export function forgetBluetooth(
  ctx: RequestContext,
  mac: string,
  opts?: ArmedOverrideOptions,
): Promise<BluetoothForgetResult> {
  const path = `/api/v1/ground-station/bluetooth/${encodeURIComponent(mac)}`;
  return gsRequest<BluetoothForgetResult>(ctx, withForceQuery(path, opts), { method: "DELETE" });
}

export function getPairedBluetooth(ctx: RequestContext): Promise<BluetoothPairedList> {
  return gsRequest<BluetoothPairedList>(ctx, "/api/v1/ground-station/bluetooth/paired");
}

// --- Gamepads ---

export function listGamepads(ctx: RequestContext): Promise<GamepadList> {
  return gsRequest<GamepadList>(ctx, "/api/v1/ground-station/gamepads");
}

/** Select the primary gamepad (ados-control `gs_gamepad_write.rs`
 * GamepadPrimaryUpdate: a required, non-empty `device_id`; there is no clear
 * operation). The reply is `{primary_id, result}` and carries no device list,
 * so callers reload the list with `listGamepads`. */
export function setPrimaryGamepad(
  ctx: RequestContext,
  deviceId: string,
  opts?: ArmedOverrideOptions,
): Promise<{ primary_id: string; result: unknown }> {
  return gsRequest(ctx, withForceQuery("/api/v1/ground-station/gamepads/primary", opts), {
    method: "PUT",
    body: JSON.stringify({ device_id: deviceId }),
  });
}

/** The station's native pad input: its controller, the RC transmitter setup
 * (`rc`) and why the radio's arm switch is refused (`rc_arm_block`). */
export function getGroundInput(ctx: RequestContext): Promise<GroundInputState> {
  return gsRequest<GroundInputState>(ctx, "/api/v1/ground-station/input");
}

/** Store the station's RC transmitter setup. A setup the station refuses is
 * a 422 whose `detail.error.message` names the rule it broke. */
export function setGroundRc(
  ctx: RequestContext,
  rc: RcSettings,
  opts?: ArmedOverrideOptions,
): Promise<{ ok: true; rc: RcSettings }> {
  return gsRequest(ctx, withForceQuery("/api/v1/ground-station/input/rc", opts), {
    method: "PUT",
    body: JSON.stringify(rc),
  });
}

// --- Peripheral Manager ---

/**
 * Lists all registered peripheral plugins.
 * Empty-state response is {peripherals: [], count: 0} when no plugins are registered.
 */
export function listPeripherals(ctx: RequestContext): Promise<PeripheralListResponse> {
  return gsRequest<PeripheralListResponse>(ctx, "/api/v1/peripherals");
}

export function getPeripheral(ctx: RequestContext, id: string): Promise<PeripheralDetail> {
  return gsRequest<PeripheralDetail>(
    ctx,
    `/api/v1/peripherals/${encodeURIComponent(id)}`,
  );
}
