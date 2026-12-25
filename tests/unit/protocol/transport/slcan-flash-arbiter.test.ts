import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { enterSlcanMode, matchReenumeratedPort } from "@/lib/fc/slcan-flash-arbiter";
import { createTranslator } from "next-intl";
import messages from "../../../../locales/en.json";
import type { Words } from "@/lib/i18n/words";
import { useSlcanModeStore } from "@/stores/slcan-mode-store";
import type { DroneProtocol, Transport } from "@/lib/protocol/types";
import { MAVLinkAdapter } from "@/lib/protocol/mavlink-adapter";
import { useDroneManager } from "@/stores/drone-manager";
import { testProtocolEnv } from "../../../helpers/protocol-env";

// ── Mocks for the WebSerial + SLCAN transports ─────────────────────

const mockSlcanOpen = vi.fn(async (_opts: { bitrate: number }) => undefined);
const mockSlcanClose = vi.fn(async () => undefined);
const mockByteConnect = vi.fn(async (_port: unknown) => undefined);

let openShouldThrow: Error | null = null;

vi.mock("@/lib/protocol/transport/slcan", () => {
  return {
    SlcanTransport: class {
      constructor(_byte: unknown, _owns: boolean) {
        void _byte;
        void _owns;
      }
      async open(opts: { bitrate: number }) {
        if (openShouldThrow) {
          const e = openShouldThrow;
          openShouldThrow = null;
          throw e;
        }
        return mockSlcanOpen(opts);
      }
      async close() {
        return mockSlcanClose();
      }
      getState() {
        return "open" as const;
      }
      getStats() {
        return { txCount: 0, rxCount: 0, txErrors: 0, rxErrors: 0 };
      }
      send() {
        return Promise.resolve();
      }
      onFrame() {
        return () => {};
      }
      onState() {
        return () => {};
      }
    },
  };
});

vi.mock("@/lib/protocol/transport/webserial", () => {
  return {
    WebSerialTransport: class {
      readonly type = "webserial" as const;
      isConnected = false;
      async connectToPort(port: unknown, _baud: number) {
        void _baud;
        await mockByteConnect(port);
        this.isConnected = true;
      }
      async disconnect() {
        this.isConnected = false;
      }
      getPort() {
        return null;
      }
      on() {}
      off() {}
      send() {}
    },
  };
});

// ── Serial ports ────────────────────────────────────────────────────

function makePort(usbVendorId?: number, usbProductId?: number): SerialPort {
  return { getInfo: () => ({ usbVendorId, usbProductId }) } as unknown as SerialPort;
}

const fcPort = makePort(0x1209, 0x5741);

function installSerialStub(ports: () => SerialPort[]) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      ...((globalThis as { navigator?: unknown }).navigator ?? {}),
      serial: {
        getPorts: async () => ports(),
        requestPort: async () => fcPort,
      },
    },
  });
}

/** The byte transport of a drone on this computer's USB port. */
const fcTransport = { type: "webserial", getPort: () => fcPort } as unknown as Transport;

// ── Fake DroneProtocol ─────────────────────────────────────────────

function makeFakeProtocol(opts: { currentCport?: number } = {}) {
  const ok = { success: true, resultCode: 0, message: "ok" };
  const calls: string[] = [];
  const setParam = vi.fn(async (name: string, value?: number) => {
    calls.push(`set ${name}=${value}`);
    return ok;
  });
  const getParam = vi.fn(async (name: string) => ({
    name, value: opts.currentCport ?? 0, type: 9, index: 0, count: 1,
  }));
  const reboot = vi.fn(async () => { calls.push("reboot"); return ok; });
  const enableCanForward = vi.fn(async (_bus: number) => ok);
  const commit = vi.fn(async () => { calls.push("commit"); return ok; });
  const disconnect = vi.fn(async () => { calls.push("disconnect"); });
  const connect = vi.fn(async () => { calls.push("connect"); return {}; });
  const protocol = {
    isConnected: true,
    protocolName: "mavlink",
    facets: {},
    setParameter: setParam,
    getParameter: getParam,
    commitParamsToFlash: commit,
    reboot,
    enableCanForward,
    disconnect,
    connect,
    getVehicleInfo: () => ({ boardId: 1013 }),
    getCapabilities: () => ({}),
    getFirmwareHandler: () => null,
  } as unknown as DroneProtocol;

  return { protocol, calls, setParam, reboot, enableCanForward, commit, disconnect, connect };
}

beforeEach(() => {
  useSlcanModeStore.getState().reset();
  mockSlcanOpen.mockClear();
  mockSlcanClose.mockClear();
  mockByteConnect.mockClear();
  openShouldThrow = null;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  installSerialStub(() => [fcPort]);
});

afterEach(() => {
  vi.useRealTimers();
});

const words = createTranslator({ locale: "en", messages, namespace: "canConfig.bridgeError" }) as Words;

describe("enterSlcanMode", () => {
  it("applies a changed CPORT with a reboot and writes SERNUM last, after MAVLink is back", async () => {
    const { protocol, calls, enableCanForward } = makeFakeProtocol({ currentCport: 0 });
    const promise = enterSlcanMode({ protocol, transport: fcTransport, droneId: "d", bus: 1, bitrate: 1_000_000, timeoutSec: 120, words });
    await vi.advanceTimersByTimeAsync(10_000);
    const session = await promise;

    expect(session.slcanTransport).toBeTruthy();
    expect(calls.indexOf("set CAN_SLCAN_CPORT=1")).toBeLessThan(calls.indexOf("set CAN_SLCAN_TIMOUT=120"));
    expect(calls.indexOf("set CAN_SLCAN_TIMOUT=120")).toBeLessThan(calls.indexOf("reboot"));
    expect(calls.indexOf("reboot")).toBeLessThan(calls.indexOf("connect"));
    expect(calls.indexOf("connect")).toBeLessThan(calls.indexOf("set CAN_SLCAN_SERNUM=0"));
    expect(enableCanForward).not.toHaveBeenCalled();
    expect(useSlcanModeStore.getState().state).toBe("SLCAN_ACTIVE");
  });

  it("skips the reboot when CPORT already routes the requested bus", async () => {
    const { protocol, calls, reboot } = makeFakeProtocol({ currentCport: 2 });
    const promise = enterSlcanMode({ protocol, transport: fcTransport, droneId: "d", bus: 2, bitrate: 500_000, timeoutSec: 30, words });
    await vi.advanceTimersByTimeAsync(3_000);
    await promise;

    expect(reboot).not.toHaveBeenCalled();
    expect(calls.at(-2)).toBe("set CAN_SLCAN_SERNUM=0");
    expect(useSlcanModeStore.getState().state).toBe("SLCAN_ACTIVE");
  });

  it("starts on a real MAVLink adapter, and swaps the drone's own transport", async () => {
    const ok = { success: true, resultCode: 0, message: "ok" };
    const protocol = new MAVLinkAdapter(testProtocolEnv);
    vi.spyOn(protocol, "getParameter").mockResolvedValue({ name: "CAN_SLCAN_CPORT", value: 1, type: 9, index: 0, count: 1 });
    vi.spyOn(protocol, "setParameter").mockResolvedValue(ok);
    vi.spyOn(protocol, "commitParamsToFlash").mockResolvedValue(ok);
    vi.spyOn(protocol, "connect").mockResolvedValue({} as Awaited<ReturnType<typeof protocol.connect>>);
    const swap = vi.spyOn(useDroneManager.getState(), "swapTransport");
    const entered = enterSlcanMode({ protocol, transport: fcTransport, droneId: "drone-7", bus: 1, bitrate: 1_000_000, timeoutSec: 5, words });
    await vi.advanceTimersByTimeAsync(3_000);
    const { exitFn } = await entered;
    expect(mockByteConnect).toHaveBeenCalledWith(fcPort);
    await exitFn();
    expect(swap).toHaveBeenCalledWith("drone-7", expect.objectContaining({ type: "webserial" }));
    swap.mockRestore();
  });

  it("an SLCAN handshake failure rolls back CPORT and marks ERROR", async () => {
    const { protocol, setParam } = makeFakeProtocol({ currentCport: 1 });
    openShouldThrow = new Error("SLCAN adapter returned BEL");
    const promise = enterSlcanMode({ protocol, transport: fcTransport, droneId: "d", bus: 1, bitrate: 1_000_000, timeoutSec: 120, words });
    const rejection = expect(promise).rejects.toThrow(/CAN bridge did not answer/);
    await vi.advanceTimersByTimeAsync(3_000);
    await rejection;

    expect(useSlcanModeStore.getState().state).toBe("ERROR");
    expect(setParam).toHaveBeenCalledWith("CAN_SLCAN_CPORT", 0);
  });

  it("brings MAVLink back before clearing CPORT when the handshake fails", async () => {
    const { protocol, calls } = makeFakeProtocol({ currentCport: 1 });
    openShouldThrow = new Error("BEL");
    const rejection = expect(
      enterSlcanMode({ protocol, transport: fcTransport, droneId: "d", bus: 1, bitrate: 1_000_000, timeoutSec: 5, words }),
    ).rejects.toThrow(/CAN bridge did not answer/);
    await vi.advanceTimersByTimeAsync(3_000);
    await rejection;
    expect(calls.lastIndexOf("connect")).toBeGreaterThan(-1);
    expect(calls.lastIndexOf("connect")).toBeLessThan(calls.lastIndexOf("set CAN_SLCAN_CPORT=0"));
  });

  it("says CPORT is still set when the rollback write fails", async () => {
    const { protocol, setParam } = makeFakeProtocol();
    setParam.mockImplementation(async (name: string, value?: number) =>
      name === "CAN_SLCAN_TIMOUT" || value === 0
        ? { success: false, resultCode: 1, message: "refused" }
        : { success: true, resultCode: 0, message: "ok" },
    );
    await expect(
      enterSlcanMode({ protocol, transport: fcTransport, droneId: "d", bus: 1, bitrate: 1_000_000, timeoutSec: 120, words }),
    ).rejects.toThrow(/CAN_SLCAN_CPORT was not cleared/);
  });

  it("throws when transport is not WebSerial-compatible", async () => {
    const { protocol } = makeFakeProtocol();
    const transport = { type: "websocket" } as unknown as Transport;
    await expect(
      enterSlcanMode({ protocol, transport, droneId: "d", bus: 1, bitrate: 1_000_000, timeoutSec: 120, words }),
    ).rejects.toThrow(/on this computer's USB port/);
  });

  it("a param write the FC refuses aborts the entry before any reboot or port switch", async () => {
    const { protocol, setParam, reboot } = makeFakeProtocol();
    setParam.mockImplementation(async (name: string) =>
      name === "CAN_SLCAN_TIMOUT"
        ? { success: false, resultCode: 1, message: "value out of range" }
        : { success: true, resultCode: 0, message: "ok" },
    );
    await expect(
      enterSlcanMode({ protocol, transport: fcTransport, droneId: "d", bus: 1, bitrate: 1_000_000, timeoutSec: 120, words }),
    ).rejects.toThrow(/CAN_SLCAN_TIMOUT/);
    expect(reboot).not.toHaveBeenCalled();
    expect(setParam).not.toHaveBeenCalledWith("CAN_SLCAN_SERNUM", expect.anything());
    expect(setParam).toHaveBeenCalledWith("CAN_SLCAN_CPORT", 0);
    expect(useSlcanModeStore.getState().state).toBe("ERROR");
  });

  it("refuses a timeout CAN_SLCAN_TIMOUT cannot hold, including 0 (never revert)", async () => {
    const { protocol, setParam } = makeFakeProtocol();
    for (const timeoutSec of [300, 0]) {
      await expect(
        enterSlcanMode({ protocol, transport: fcTransport, droneId: "d", bus: 1, bitrate: 1_000_000, timeoutSec, words }),
      ).rejects.toThrow(/from 1 to 127/);
    }
    expect(setParam).not.toHaveBeenCalled();
  });
});

describe("SLCAN exit", () => {
  it("retries MAVLink until the FC's SLCAN timeout hands the port back, then clears CPORT", async () => {
    const { protocol, connect, setParam, commit } = makeFakeProtocol({ currentCport: 1 });
    const promise = enterSlcanMode({ protocol, transport: fcTransport, droneId: "d", bus: 1, bitrate: 1_000_000, timeoutSec: 5, words });
    await vi.advanceTimersByTimeAsync(3_000);
    const session = await promise;
    setParam.mockClear();
    commit.mockClear();

    // The FC is still in SLCAN for the first two attempts.
    connect
      .mockRejectedValueOnce(new Error("No heartbeat received within 10 seconds"))
      .mockRejectedValueOnce(new Error("No heartbeat received within 10 seconds"));
    const exit = session.exitFn();
    await vi.advanceTimersByTimeAsync(5_000);
    await exit;

    expect(connect).toHaveBeenCalledTimes(3);
    expect(setParam).toHaveBeenCalledWith("CAN_SLCAN_CPORT", 0);
    expect(commit).toHaveBeenCalled();
    expect(useSlcanModeStore.getState().state).toBe("IDLE");
  });
});

describe("matchReenumeratedPort", () => {
  const info = fcPort.getInfo();

  it("finds the FC by USB id, not by its position in the granted list", () => {
    const radio = makePort(0x0403, 0x6015);
    const reenumerated = makePort(0x1209, 0x5741);
    expect(matchReenumeratedPort(fcPort, info, [radio, reenumerated], words)).toBe(reenumerated);
  });

  it("prefers the same port object when it is still present", () => {
    const twin = makePort(0x1209, 0x5741);
    expect(matchReenumeratedPort(fcPort, info, [twin, fcPort], words)).toBe(fcPort);
  });

  it("returns null while the FC has not come back", () => {
    expect(matchReenumeratedPort(fcPort, info, [makePort(0x0403, 0x6015)], words)).toBeNull();
  });

  it("refuses to guess between two matching devices", () => {
    expect(() =>
      matchReenumeratedPort(fcPort, info, [makePort(0x1209, 0x5741), makePort(0x1209, 0x5741)], words),
    ).toThrow(/More than one/);
  });
});
