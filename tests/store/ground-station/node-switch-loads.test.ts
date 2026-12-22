/**
 * A late read from the previously shown ground station never lands on the
 * one now shown: the shared store tags the UI config, the paired Bluetooth
 * list and the load-once uplink slices with the node they were read from.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it } from "vitest";

import { useGroundStationStore } from "@/stores/ground-station-store";
import type { GroundStationApi, UiConfig } from "@/lib/api/ground-station-api";

function uiWithBrightness(brightness: number): UiConfig {
  return {
    oled: { brightness },
    buttons: {},
    screens: { order: [], enabled: [] },
  } as unknown as UiConfig;
}

/** An api fake whose reads resolve only when the test releases them. */
function deferredApi(baseUrl: string) {
  const ui = Promise.withResolvers<UiConfig>();
  const paired = Promise.withResolvers<{ devices: { mac: string; name: string }[] }>();
  const modem = Promise.withResolvers<{ enabled: boolean; apn: string }>();
  const api = {
    baseUrl,
    getUi: () => ui.promise,
    getPairedBluetooth: () => paired.promise,
    getModem: () => modem.promise,
  } as unknown as GroundStationApi;
  return { api, ui, paired, modem };
}

describe("ground-station store node switch", () => {
  beforeEach(() => {
    useGroundStationStore.getState().resetAll();
  });

  it("drops node A's late UI config after node B loaded", async () => {
    const a = deferredApi("http://192.168.1.50:8080");
    const b = deferredApi("http://192.168.1.51:8080");
    const store = useGroundStationStore.getState();

    const loadA = store.loadUi(a.api);
    const loadB = store.loadUi(b.api);
    b.ui.resolve(uiWithBrightness(40));
    expect((await loadB)?.oled.brightness).toBe(40);
    a.ui.resolve(uiWithBrightness(250));
    expect(await loadA).toBeNull();

    const s = useGroundStationStore.getState();
    expect(s.uiFor).toBe("http://192.168.1.51:8080");
    expect(s.ui?.oled.brightness).toBe(40);
  });

  it("drops node A's late paired-device list after switching to node B", async () => {
    const a = deferredApi("http://192.168.1.50:8080");
    const b = deferredApi("http://192.168.1.51:8080");
    const store = useGroundStationStore.getState();

    const loadA = store.loadPairedBluetooth(a.api);
    const loadB = store.loadPairedBluetooth(b.api);
    b.paired.resolve({ devices: [] });
    a.paired.resolve({ devices: [{ mac: "AA:BB:CC:DD:EE:FF", name: "pad" }] });
    await Promise.all([loadA, loadB]);

    const bt = useGroundStationStore.getState().bluetooth;
    expect(bt.pairedFor).toBe("http://192.168.1.51:8080");
    expect(bt.paired).toEqual([]);
  });

  it("drops node A's late modem read after switching to node B", async () => {
    const a = deferredApi("http://192.168.1.50:8080");
    const b = deferredApi("http://192.168.1.51:8080");
    const store = useGroundStationStore.getState();

    const loadA = store.loadModem(a.api);
    store.loadModem(b.api);
    a.modem.resolve({ enabled: true, apn: "node-a-apn" });
    await loadA;

    const s = useGroundStationStore.getState();
    expect(s.uplinkFor).toBe("http://192.168.1.51:8080");
    expect(s.modem).toBeNull();
  });

  it("shows nothing of node A's network under node B, before or after B answers", async () => {
    const network = (ssid: string) => ({
      ap: { ssid, passphrase: "", channel: 6, enabled: true },
      priority: [ssid],
      active_uplink: "ethernet",
    });
    const late = Promise.withResolvers<ReturnType<typeof network>>();
    let reads = 0;
    const a = {
      baseUrl: "http://192.168.1.50:8080",
      getNetwork: () => (reads++ === 0 ? Promise.resolve(network("node-a")) : late.promise),
    } as unknown as GroundStationApi;
    const b = {
      baseUrl: "http://192.168.1.51:8080",
      getNetwork: () => Promise.reject(new Error("no answer")),
    } as unknown as GroundStationApi;
    const store = useGroundStationStore.getState();

    await store.loadNetwork(a);
    expect(useGroundStationStore.getState().ap?.ssid).toBe("node-a");
    const lateA = store.loadNetwork(a);
    await store.loadNetwork(b);
    late.resolve(network("node-a"));
    await lateA;

    const s = useGroundStationStore.getState();
    expect(s.ap).toBeNull();
    expect(s.network).toBeNull();
    expect(s.uplink.active).toBeNull();
    expect(s.uplink.priority).toEqual([]);
    expect(s.lastError).toBe("no answer");
  });

  it("never lists node A's gamepads or peripherals under node B", async () => {
    const a = {
      baseUrl: "http://192.168.1.50:8080",
      listGamepads: async () => ({ devices: [{ device_id: "pad-a" }], primary_id: "pad-a" }),
      listPeripherals: async () => ({ peripherals: [{ id: "cam-a" }], count: 1 }),
    } as unknown as GroundStationApi;
    const b = {
      baseUrl: "http://192.168.1.51:8080",
      listGamepads: () => Promise.reject(new Error("no answer")),
      listPeripherals: () => Promise.reject(new Error("no answer")),
    } as unknown as GroundStationApi;
    const store = useGroundStationStore.getState();
    await store.loadGamepads(a);
    await store.loadPeripherals(a);
    await store.loadGamepads(b);
    await store.loadPeripherals(b);

    const s = useGroundStationStore.getState();
    expect(s.gamepads.devices).toEqual([]);
    expect(s.gamepads.primary_id).toBeNull();
    expect(s.peripherals.list).toEqual([]);
    expect(s.peripherals.error).toBe("no answer");
  });
});
