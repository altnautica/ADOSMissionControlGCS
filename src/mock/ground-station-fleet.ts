/**
 * @module mock/ground-station-fleet
 * @description The demo ground stations and the drones they carry, with every
 * fleet call answered in memory, so focus, tiers, moves, rebalance, invites,
 * renames and removals act on them as on a real station. A drone with a poor
 * link does not answer its removal, so its slot is reserved.
 *
 * One station hosts the fleet: two hotspots, a router with two access points
 * and 12 drones, five of them on the router. They are the demo swarm's, on the
 * same slots, and their arm state is the flight simulation's. A few are on the
 * wrong hotspot, so Rebalance has work, and two have a poor link. The other
 * station carries no drone.
 * @license GPL-3.0-only
 */
// Exempt from 300 LOC soft rule: one in-memory station, its state and its routes.

import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import type {
  FleetInvite,
  FleetMember,
  FleetMembers,
  FocusResult,
  HotspotView,
  InviteNetwork,
  JoinFile,
  RebalanceResult,
  RemoveResult,
  ReservedSlot,
  VideoTier,
} from "@/lib/api/ground-station/fleet-members";
import type { FleetCall } from "@/lib/api/ground-station/fleet-request";
import { armedNow, batteryNow, readPolicy } from "./ground-station-fleet-readings";
import { CFG_BY_DEVICE_ID, BEACON_SLOTS } from "./swarm-fleet";
import { DEMO_GROUND_STATION, DEMO_GROUND_STATION_DIRECT } from "./drones";
import { DEMO_HOTSPOT_SSID, DEMO_ROUTER_APS, demoFleetRouter, demoRouterAt, type DemoRouter } from "./ground-station-router";
import { VISION_OFF_DEMO_DRONE } from "./mock-detections";

/** The demo station that carries the fleet. */
export const DEMO_FLEET_STATION_ID = DEMO_GROUND_STATION_DIRECT.deviceId;

const MAX_STATIONS = 13;
const HOTSPOTS = [
  { id: "a", iface: "wlan1", bssid: "02:00:00:00:0a:01", channel: 36 },
  { id: "b", iface: "wlan2", bssid: "02:00:00:00:0b:01", channel: 149 },
] as const;

/** The drones that start on the router. */
const ON_ROUTER: ReadonlySet<string> = new Set(["golf-7", "hotel-8", "india-9", "juliet-10", "kilo-11"]);
/** The slots from this one on are at the router's second access point. */
const SECOND_AP_FROM_SLOT = 8;

const TIER_KBPS: Record<VideoTier, number> = { thumb: 50, low: 600, grid: 800, main: 800 };
const MAIN_KBPS = 4000;
/** The tiers a drone without focus sends, from least to most. */
const GRID_TIERS: readonly VideoTier[] = ["thumb", "low", "grid"];

/** Drones that start on the other hotspot than their slot's. Charlie-03 is
 * flying, so Rebalance has to leave it. */
const MISPLACED: ReadonlySet<string> = new Set(["charlie-3", "echo-5", "november-14"]);
/** Drones with a poor link: signal in dBm and retry rate in percent. */
const POOR_LINK: Readonly<Record<string, { signal: number; retry: number }>> = {
  "november-14": { signal: -79, retry: 34 },
  "lima-12": { signal: -74, retry: 22 },
};

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** The demo station's public key: the same in every join file it makes. */
const DEMO_STATION_KEY = hex(crypto.getRandomValues(new Uint8Array(32)));

/** How long a drone's stream is gone when its video restarts. */
const VIDEO_RESTART_MS = 2500;
/** When after minting the drones that use a demo invite appear. */
const JOIN_AFTER_MS = [6000, 11_000];
/** The last two drones of the roster are set up again when nobody is missing. */
const REJOINING = BEACON_SLOTS.slice(-2).map((s) => s.deviceId);

interface DemoMember {
  slot: number;
  deviceId: string;
  name: string;
  /** The hotspot it is on, or was before the router. */
  apId: string;
  viaRouter: boolean;
  pin: Exclude<VideoTier, "main"> | null;
  /** Focus leases: holder → expiry, epoch ms. */
  leases: Map<string, number>;
  /** Holders whose place a later focus took: refused until they let go. */
  displaced: Map<string, number>;
  focusedAt: number;
  restartedAt: number;
}

interface DemoInvite {
  mintedAt: number;
  expiresAt: number;
  maxUses: number;
  revoked: boolean;
  network: InviteNetwork;
  joined: FleetInvite["joined"];
}

const homeAp = (slot: number) => HOTSPOTS[(slot - 1) % 2].id;
const routerAp = (slot: number) => DEMO_ROUTER_APS[slot < SECOND_AP_FROM_SLOT ? 0 : 1];

function refuse(status: number, error: string, detail: string): AgentHttpError {
  return new AgentHttpError(status, JSON.stringify({ error, detail }));
}

function newMember(slot: number, deviceId: string, viaRouter: boolean): DemoMember {
  return {
    slot,
    deviceId,
    name: CFG_BY_DEVICE_ID.get(deviceId)?.name ?? deviceId,
    apId: homeAp(slot),
    viaRouter,
    pin: null,
    leases: new Map(),
    displaced: new Map(),
    focusedAt: 0,
    restartedAt: 0,
  };
}

/** A slow wave between -1 and 1, different for each slot. */
const wave = (now: number, slot: number, periodS: number) => Math.sin(now / 1000 / periodS + slot * 1.7);

/** What one demo station is made of. */
interface DemoStation {
  deviceId: string;
  router: DemoRouter;
  roster: typeof BEACON_SLOTS;
}

export class DemoFleetHost {
  private members: DemoMember[];
  /** Drones removed since the demo started, first out first. */
  private removed: DemoMember[] = [];
  private reserved: ReservedSlot[] = [];
  private invite: DemoInvite | null = null;
  /** The drone the station's own controls are on. */
  private selected: string | null = null;
  private policy = readPolicy();

  constructor(private readonly station: DemoStation) {
    this.members = station.roster.map(({ slot, deviceId }) => {
      const member = newMember(slot, deviceId, ON_ROUTER.has(deviceId));
      if (MISPLACED.has(deviceId)) member.apId = homeAp(slot + 1);
      return member;
    });
  }

  /** Answer one call to the station's fleet routes. */
  answer(call: FleetCall): unknown {
    const now = Date.now();
    this.policy = readPolicy();
    this.settle(now);
    const [head, id, action] = call.path.split("/");
    const body = (call.body ?? {}) as Record<string, unknown>;
    if (head === "members" && id === undefined) return this.table(now);
    if (head === "members") {
      const member = this.member(decodeURIComponent(id));
      if (action === "move") return this.move(member, String(body.ap_id));
      if (action === "restart-video") {
        member.restartedAt = now;
        return { restarted: true };
      }
      if (call.method === "DELETE") return this.remove(member, call.query?.force === "true", now);
      member.name = String(body.name);
      return this.row(member, now);
    }
    if (head === "reserved") {
      const held = this.reserved.length;
      this.reserved = this.reserved.filter((r) => r.slot !== Number(id));
      return { released: this.reserved.length < held };
    }
    if (head === "focus" && call.method === "DELETE") {
      const member = this.member(call.query?.device_id ?? "");
      const holder = call.query?.holder ?? "";
      member.displaced.delete(holder);
      return { released: member.leases.delete(holder) };
    }
    if (head === "focus") {
      return this.focus(this.member(String(body.device_id)), String(body.holder), Number(body.ttl_s), now);
    }
    if (head === "tier") {
      const member = this.member(String(body.device_id));
      member.pin = body.tier as DemoMember["pin"];
      return this.row(member, now);
    }
    if (head === "select") {
      this.selected = body.device_id === null ? null : this.member(String(body.device_id)).deviceId;
      return { device_id: this.selected };
    }
    if (head === "rebalance") return this.rebalance();
    if (head === "invite" && call.method === "POST") {
      return this.mint(body.network as InviteNetwork, Number(body.hours), Number(body.max_uses), now);
    }
    if (head === "invite" && call.method === "DELETE") {
      const live = this.inviteLive(now);
      if (this.invite) this.invite.revoked = true;
      return { revoked: live };
    }
    return this.inviteState(now);
  }

  private member(deviceId: string): DemoMember {
    const found = this.members.find((m) => m.deviceId === deviceId);
    if (!found) throw refuse(404, "E_NOT_FOUND", "This drone is not in the fleet");
    return found;
  }

  private remove(member: DemoMember, force: boolean, now: number): RemoveResult {
    if (armedNow(member.deviceId) === true) {
      throw refuse(409, "E_DRONE_ARMED", "The drone is armed. Disarm it to remove it.");
    }
    const reason = "The drone does not answer.";
    const confirmed = !(member.deviceId in POOR_LINK);
    if (!confirmed && !force) throw refuse(409, "E_DRONE_NOT_HEARD", reason);
    this.members = this.members.filter((m) => m !== member);
    this.removed.push(member);
    if (confirmed) return { removed: true, confirmed, reason: null };
    const { slot, deviceId, name } = member;
    this.reserved.push({ slot, device_id: deviceId, name, reason, removed_at_ms: now });
    return { removed: true, confirmed, reason };
  }

  /** Let time pass: leases run out and invited drones arrive. */
  private settle(now: number): void {
    for (const { leases, displaced } of this.members) {
      for (const held of [leases, displaced]) {
        for (const [holder, until] of held) if (until <= now) held.delete(holder);
      }
    }
    const { invite } = this;
    if (!invite || !this.inviteLive(now)) return;
    while (invite.joined.length < Math.min(JOIN_AFTER_MS.length, invite.maxUses)) {
      const at = invite.mintedAt + JOIN_AFTER_MS[invite.joined.length];
      if (at > now) return;
      const back = this.removed.shift();
      if (back) {
        this.members = [...this.members, newMember(back.slot, back.deviceId, invite.network === "router")].sort((a, b) => a.slot - b.slot);
        this.reserved = this.reserved.filter((r) => r.device_id !== back.deviceId);
      }
      const member = back ?? this.members.find((m) => m.deviceId === REJOINING[invite.joined.length]);
      if (!member) return;
      invite.joined.push({ device_id: member.deviceId, name: member.name, slot: member.slot, at_ms: at });
    }
  }

  private stationsOn(apId: string): number {
    return this.hotspotSlots(apId).length;
  }

  /** The slots of the drones on one hotspot. */
  hotspotSlots(apId: string): number[] {
    return this.members.filter((m) => !m.viaRouter && m.apId === apId).map((m) => m.slot);
  }

  private move(member: DemoMember, apId: string): { moved: boolean; reason: string | null } {
    const no = (reason: string) => ({ moved: false, reason });
    if (armedNow(member.deviceId) === true) return no("The drone is armed");
    if (member.viaRouter) return no("The drone is on the router");
    if (!HOTSPOTS.some((h) => h.id === apId)) return no("There is no such hotspot");
    if (this.stationsOn(apId) >= MAX_STATIONS) return no("That hotspot is full");
    member.apId = apId;
    return { moved: true, reason: null };
  }

  private rebalance(): RebalanceResult {
    const away = this.members.filter((m) => !m.viaRouter && m.apId !== homeAp(m.slot));
    const [stay, go] = [
      away.filter((m) => armedNow(m.deviceId) !== false),
      away.filter((m) => armedNow(m.deviceId) === false),
    ];
    for (const member of go) member.apId = homeAp(member.slot);
    return { moved: go.map((m) => m.deviceId), skipped_armed: stay.map((m) => m.deviceId) };
  }

  private focus(member: DemoMember, holder: string, ttlS: number, now: number): FocusResult {
    const until = now + ttlS * 1000;
    const max = this.policy.max_focus;
    if (member.displaced.has(holder)) {
      member.displaced.set(holder, until);
      return {
        device_id: member.deviceId,
        granted: false,
        tier: this.tierOf(member),
        reason: `Another drone took this place; ${max} can be in focus at once`,
        released: [],
      };
    }
    const released: string[] = [];
    if (member.leases.size === 0) {
      const focused = this.members.filter((m) => m.leases.size > 0).sort((a, b) => a.focusedAt - b.focusedAt);
      for (const oldest of focused.slice(0, Math.max(0, focused.length + 1 - max))) {
        oldest.displaced = oldest.leases;
        oldest.leases = new Map();
        released.push(oldest.deviceId);
      }
      member.focusedAt = now;
    }
    member.leases.set(holder, until);
    return { device_id: member.deviceId, granted: true, tier: "main", reason: null, released };
  }

  private tierOf(member: DemoMember): VideoTier {
    if (member.leases.size > 0) return "main";
    if (member.pin) return member.pin;
    if (POOR_LINK[member.deviceId]?.retry > 30) return "low";
    const { grid_tier: tier } = this.policy;
    const down = member.viaRouter ? routerAp(member.slot).down : 0;
    return GRID_TIERS[Math.max(0, GRID_TIERS.indexOf(tier) - down)] ?? tier;
  }

  private mint(network: InviteNetwork, hours: number, maxUses: number, now: number): JoinFile {
    const router = this.station.router.view();
    if (network === "router" && !router.addr) {
      throw refuse(409, "E_ROUTER_NOT_READY", router.problem ?? "The router is switched off.");
    }
    const expiresAt = now + hours * 3_600_000;
    this.invite = { mintedAt: now, expiresAt, maxUses, revoked: false, network, joined: [] };
    return {
      v: 1,
      ssid: network === "router" ? router.ssid : DEMO_HOTSPOT_SSID,
      psk: "demo-passphrase",
      country: "IN",
      gs_device_id: this.station.deviceId,
      gs_addr: (network === "router" && router.addr) || "192.168.4.1",
      gs_key: DEMO_STATION_KEY,
      token: hex(crypto.getRandomValues(new Uint8Array(32))),
      expires_at: Math.floor(expiresAt / 1000),
      max_uses: maxUses,
    };
  }

  private inviteLive(now: number): boolean {
    const { invite } = this;
    return invite !== null && !invite.revoked && invite.expiresAt > now && invite.joined.length < invite.maxUses;
  }

  private inviteState(now: number): FleetInvite {
    const { invite } = this;
    return {
      active: this.inviteLive(now),
      expires_at: invite && Math.floor(invite.expiresAt / 1000),
      uses: invite?.joined.length ?? 0,
      max_uses: invite?.maxUses ?? 0,
      joined: invite ? [...invite.joined] : [],
    };
  }

  private table(now: number): FleetMembers {
    const members = this.members.map((m) => this.row(m, now));
    const onRouter = this.members.filter((m) => m.viaRouter);
    this.station.router.joined = onRouter.length;
    const router = this.station.router.view();
    return {
      v: 1,
      selected: this.members.some((m) => m.deviceId === this.selected) ? this.selected : null,
      summary: {
        drones: members.length,
        wifi: members.length,
        rtl: 0,
        offline: 0,
        focus_used: members.filter((m) => m.focus).length,
        focus_max: this.policy.max_focus,
      },
      hotspots: HOTSPOTS.map((h, i): HotspotView => {
        // Each stream takes airtime in proportion to its rate over its link's speed.
        const airtime = members
          .filter((m) => m.ap_id === h.id)
          .reduce((sum, m) => sum + ((m.video.grid_kbps ?? 0) + (m.video.main_kbps ?? 0)) / ((m.rx_mbps ?? 1) * 1000), 0);
        return {
          ...h,
          width_mhz: 80,
          standard: "ac",
          up: true,
          error: null,
          stations: this.stationsOn(h.id),
          max_stations: MAX_STATIONS,
          busy_pct: Math.min(99, Math.round(7 + airtime * 180 + wave(now, i, 6) * 2)),
        };
      }),
      router: router.enabled
        ? {
            ssid: router.ssid,
            addr: router.addr,
            problem: router.problem,
            aps: DEMO_ROUTER_APS.map((ap) => ({
              ...ap,
              drones: onRouter.filter((m) => routerAp(m.slot).id === ap.id).length,
            })).filter((ap) => ap.drones > 0),
          }
        : null,
      radio_groups: [],
      members,
      reserved: [...this.reserved],
    };
  }

  private row(member: DemoMember, now: number): FleetMember {
    const { slot, deviceId } = member;
    const poor = POOR_LINK[deviceId];
    const signal = Math.round((poor?.signal ?? -48 - ((slot * 5) % 17)) + wave(now, slot, 9) * 2);
    const focus = member.leases.size > 0;
    const tier = this.tierOf(member);
    const streaming = now - member.restartedAt > VIDEO_RESTART_MS;
    const rate = (kbps: number) => Math.round(kbps * (1 + wave(now, slot, 3) * 0.06));
    const path = `d${String(slot).padStart(2, "0")}`;
    return {
      slot,
      device_id: deviceId,
      name: member.name,
      bearer: "wifi",
      ap_id: member.viaRouter ? null : member.apId,
      via_router: member.viaRouter,
      group: null,
      link_note: null,
      moving: false,
      signal_dbm: signal,
      // What a one-antenna 5 GHz client gets at that signal.
      rx_mbps: Math.round(Math.max(15, 170 + (signal + 50) * 4.5)),
      retry_pct: Math.max(0, Math.round((poor?.retry ?? 2 + (slot % 4)) + wave(now, slot, 5) * 1.5)),
      tier,
      tier_pinned: member.pin !== null,
      focus,
      armed: armedNow(deviceId),
      battery_pct: batteryNow(deviceId),
      system_id: slot,
      system_id_conflict: false,
      detections_hz: deviceId === VISION_OFF_DEMO_DRONE ? null : Math.round((10 + wave(now, slot, 4) * 0.4) * 10) / 10,
      last_seen_ms: now,
      video: {
        grid_path: `${path}-grid`,
        main_path: `${path}-main`,
        grid_kbps: streaming ? rate(TIER_KBPS[tier]) : null,
        main_kbps: focus && streaming ? rate(MAIN_KBPS) : null,
        last_frame_age_ms: streaming ? 30 + ((slot * 13) % 40) : now - member.restartedAt,
      },
    };
  }
}

let hosts = new Map<string, DemoFleetHost>();

/** The slots of the drones on one hotspot of a demo station, now. */
export function demoHotspotSlots(stationId: string, apId: string): number[] {
  return hosts.get(stationId)?.hotspotSlots(apId) ?? [];
}

/** The demo's stations: the fleet's and the one without a drone. */
export function createDemoFleetStation(): (baseUrl: string, call: FleetCall) => unknown {
  demoFleetRouter.reset();
  const empty = DEMO_GROUND_STATION.deviceId;
  hosts = new Map([
    [
      DEMO_FLEET_STATION_ID,
      new DemoFleetHost({ deviceId: DEMO_FLEET_STATION_ID, router: demoFleetRouter, roster: BEACON_SLOTS }),
    ],
    [empty, new DemoFleetHost({ deviceId: empty, router: demoRouterAt(`mock://${empty}`), roster: [] })],
  ]);
  return (baseUrl, call) => {
    const host = hosts.get(baseUrl.replace("mock://", ""));
    if (!host) throw refuse(404, "E_NOT_FOUND", "This ground station carries no fleet");
    return host.answer(call);
  };
}
