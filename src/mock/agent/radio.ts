/**
 * @module mock/agent/radio
 * @description Demo WFB radio and CRSF / ExpressLRS control-lane blocks for
 * the demo agents' capability payloads. The radio blocks are the ones a real
 * agent emits: the `status/full` golden bodies its own tests write. The demo
 * ground station also carries a pilot + autonomy ELRS module pair.
 * @license GPL-3.0-only
 */

import type { RadioBlock } from "@/lib/agent/agent-api.generated";
import { normalizeRadioAdapters } from "@/lib/api/ground-station/radio-adapters";
import type { CrsfState, ElrsModule, RadioAdapter } from "@/lib/api/ground-station/types";
import { DEMO_GROUND_STATION_DIRECT } from "@/mock/drones";
import drone from "./status-full-drone.generated.json";
import groundStation from "./status-full-ground-station.generated.json";

/** The drone the fleet's ground station is linked to over the long-range radio. */
export const DEMO_RADIO_PEER = "alpha-1";

/** Demo air-side radio: a US-domain link locked on its home channel (so it
 * reads "pinned"), transmitting with a proven path, an injection-capable
 * adapter, and a healthy diagnosis backed by a flowing received-frame count. */
export const MOCK_RADIO: RadioBlock = {
  ...(drone.radio as RadioBlock),
  pairedWithDeviceId: DEMO_GROUND_STATION_DIRECT.deviceId,
};

/** Demo CRSF / ExpressLRS control-lane snapshot so the RC / ELRS Link tab
 * renders a populated, honest lane in `npm run demo`: a healthy 900 MHz link
 * transmitting handset RC channels through a relay role, with the transmit
 * proven (rfUnverified false) and the RC command path open (fcCommandDownGated
 * false — an RC lane's sticks reach the FC). Read loosely off the caps payload
 * by the normalizer (camelCase), like the radio block. */
export const MOCK_CRSF: Partial<CrsfState> = {
  state: "link_ok",
  rssiDbm: -62,
  lqUplink: 98,
  lqDownlink: 95,
  snrDb: 9,
  band: "900 MHz",
  packetRateHz: 150,
  txPowerMw: 250,
  txFramesPerS: 150,
  rxFramesPerS: 50,
  rfUnverified: false,
  flyable: true,
  mode: "crsf_rc",
  fcCommandDownGated: false,
  channelSource: "hid",
  pic: "claimed",
  relayRole: "repeater",
};

/** The demo ground station's radio block: a decoding link over three adapters. */
export const MOCK_GS_RADIO = groundStation.radio as RadioBlock;

/** Its receive adapters: one transmit-capable omni and two receive-only ones
 * feeding the diversity combiner. */
export const MOCK_GS_ADAPTERS: RadioAdapter[] = normalizeRadioAdapters(MOCK_GS_RADIO.adapters);

export const MOCK_GS_ELRS_MODULES: ElrsModule[] = [
  {
    id: "m0",
    port: "/dev/ttyACM1",
    role: "pilot",
    connected: true,
    rssiDbm: [-60, -62],
    lq: 100,
    snrDb: 8,
    txPowerMw: 250,
    rfMode: "500Hz",
    domain: "ISM2G4",
  },
  {
    id: "m1",
    port: "/dev/ttyACM2",
    role: "autonomy",
    connected: true,
    rssiDbm: [-71, -74],
    lq: 94,
    snrDb: 5,
    txPowerMw: 100,
    rfMode: "250Hz",
    // A 900 MHz module still on its factory FCC domain, so the LoRa tab's
    // ELRS-domain advisory has something to say under region IN.
    domain: "FCC915",
  },
];
