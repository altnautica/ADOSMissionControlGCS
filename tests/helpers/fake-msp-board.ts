/**
 * A flight controller on the other end of a byte transport. It answers MSP v1
 * and v2 requests from a table, refuses what is not in it as a real board does,
 * and records every request, so a test drives a page through the real adapter.
 *
 * @license GPL-3.0-only
 */

import { MSPAdapter } from "@/lib/protocol/msp-adapter";
import { encodeResponseV1, encodeResponseV2 } from "@/lib/protocol/msp/msp-codec";
import { MSP } from "@/lib/protocol/msp/msp-constants";
import { INAV_MSP } from "@/lib/protocol/msp/msp-decoders-inav";
import type { Transport, TransportEventMap, VehicleInfo } from "@/lib/protocol/types";
import { useDroneStore } from "@/stores/drone-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { TEST_DRONE_ID, selectTestProtocol } from "./selected-drone";

/** What the board answers: bytes, `null` for a refusal, `undefined` for silence. */
type Answer = ArrayLike<number> | null | undefined;
type Reply = ArrayLike<number> | ((payload: Uint8Array) => Answer);

export const ascii = (s: string) => new TextEncoder().encode(s);
export const u16 = (v: number) => [v & 0xff, (v >> 8) & 0xff];
export const u32 = (v: number) => [...u16(v), ...u16(v >>> 16)];

export class FakeMspBoard implements Transport {
  readonly type = "webserial" as const;
  readonly canCommand = true;
  isConnected = true;
  readonly sent: { command: number; payload: number[] }[] = [];
  private handlers: { [K in keyof TransportEventMap]: Array<(data: TransportEventMap[K]) => void> } = { data: [], close: [], error: [] };

  constructor(readonly replies: Map<number, Reply>) {}

  async connect(): Promise<void> {}
  async disconnect(): Promise<void> { this.isConnected = false; }

  on<K extends keyof TransportEventMap>(event: K, handler: (data: TransportEventMap[K]) => void): void {
    this.handlers[event].push(handler);
  }

  off<K extends keyof TransportEventMap>(event: K, handler: (data: TransportEventMap[K]) => void): void {
    const list = this.handlers[event] as Array<(data: TransportEventMap[K]) => void>;
    const i = list.indexOf(handler);
    if (i >= 0) list.splice(i, 1);
  }

  send(frame: Uint8Array): void {
    // `$M<` size cmd … (v1) or `$X<` flag cmdLo cmdHi sizeLo sizeHi … (v2).
    if (frame[0] !== 0x24 || frame[2] !== 0x3c) return;
    const v2 = frame[1] === 0x58;
    const command = v2 ? frame[4] | (frame[5] << 8) : frame[4];
    const payload = v2 ? frame.slice(8, 8 + (frame[6] | (frame[7] << 8))) : frame.slice(5, 5 + frame[3]);
    this.sent.push({ command, payload: [...payload] });
    const reply = this.replies.get(command) ?? null;
    const answer = typeof reply === "function" ? reply(payload) : reply;
    if (answer === undefined) return;
    const bytes = (v2 ? encodeResponseV2 : encodeResponseV1)(command, Uint8Array.from(answer ?? []), answer === null);
    queueMicrotask(() => {
      for (const handler of this.handlers.data) handler(bytes);
    });
  }

  /** The payloads sent with `command`. */
  payloads(command: number): number[][] {
    return this.sent.filter((s) => s.command === command).map((s) => s.payload);
  }
}

/** MSP_STATUS_EX of a disarmed board on these profiles. */
export const statusEx = (pid = 0, rate = 0) => [...u16(250), 0, 0, 0, 0, ...u32(0), pid, 0, 0, 4, rate, 0, 0, ...u32(0), 0];

interface BoardOptions {
  /** MSP API minor version; 46 is Betaflight 4.5. */
  api?: number;
  version?: readonly [number, number, number];
  replies?: Iterable<readonly [number, Reply]>;
}

/** Connect the real adapter to a board with these answers, and select it. */
export async function connectBoard(variant: "BTFL" | "INAV", { api = 46, version = [9, 1, 0], replies = [] }: BoardOptions = {}) {
  const board = new FakeMspBoard(new Map<number, Reply>([
    [MSP.MSP_API_VERSION, [0, variant === "INAV" ? 2 : 1, variant === "INAV" ? 5 : api]],
    [MSP.MSP_FC_VARIANT, ascii(variant)],
    [MSP.MSP_FC_VERSION, version],
    [MSP.MSP_BOARD_INFO, [...ascii("TEST"), 0, 0, 0]],
    [MSP.MSP_BOXNAMES, ascii("ARM;ANGLE;BEEPER;")],
    [MSP.MSP_BOXIDS, [0, 1, 13]],
    [MSP.MSP_STATUS_EX, statusEx()],
    [MSP.MSP_EEPROM_WRITE, []],
    [INAV_MSP.MSP2_INAV_MIXER, [0, 0, 0, 0, 0, 0, 0, 12, 18]],
    ...replies,
  ]));
  const adapter = new MSPAdapter();
  const vehicleInfo: VehicleInfo = await adapter.connect(board);
  board.sent.length = 0;
  selectTestProtocol(adapter, { vehicleInfo });
  useNodeRegistryStore.getState().attachFc(TEST_DRONE_ID, TEST_DRONE_ID);
  useNodeRegistryStore.getState().updateFcTelemetry(TEST_DRONE_ID, { armState: "disarmed" });
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
  useParamSafetyStore.getState().clear();
  return { adapter, board, vehicleInfo };
}

/** MSP2_COMMON_SETTING_INFO of a one-byte iNav setting; `profile` is the active one of three, for a setting that has them. */
export function settingInfo(name: string, value: number, { min = 0, max = 255, profile, labels }: { min?: number; max?: number; profile?: number; labels?: readonly string[] } = {}): number[] {
  const lookup = labels ? 1 << 6 : 0;
  return [
    ...ascii(name), 0, 0, 0, 0, 0, lookup, ...u32(min), ...u32(labels ? min + labels.length - 1 : max), 0, 0,
    profile ?? 0, profile === undefined ? 0 : 3, ...(labels ?? []).flatMap((label) => [...ascii(label), 0]), value,
  ];
}

/** The settings of an iNav board by name; one it lacks is refused, and so is a request by number. */
export function settingReplies(settings: () => Readonly<Record<string, number[]>>): (payload: Uint8Array) => number[] | null {
  return (payload) => settings()[new TextDecoder().decode(payload.slice(0, payload.indexOf(0)))] ?? null;
}
