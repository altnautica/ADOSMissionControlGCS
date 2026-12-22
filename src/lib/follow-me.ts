/**
 * Follow-me controller.
 *
 * Streams this device's position to one drone as MAV_CMD_DO_REPOSITION, up to
 * 4 Hz, at the one height above home the operator confirmed. Each location fix
 * is sent once: with no new fix nothing goes out, so the drone holds at the
 * last target it was given.
 * The session is bound to the drone it was started on and reads that drone's
 * own state from the node registry, never the selected-drone telemetry store,
 * which follows the operator's selection.
 *
 * Only the reposition that starts the session asks the autopilot to change
 * into its guided mode. Every later one is sent without that flag, so a mode
 * the pilot, a failsafe or another command picks is never overridden, and
 * leaving the guided mode ends the session.
 *
 * The session ends by itself when any of these holds for the followed drone:
 * it left the guided mode after the first accepted reposition (or never
 * entered it), it disarmed, it was removed or its link dropped, its altitude
 * report is stale, another drone was selected, ADOS Pilot took control, three
 * repositions in a row were not accepted, the location fix is stale, or
 * location access was taken away.
 *
 * Every reason is an i18n key under `skills.followDevice`, which the notifier
 * translates.
 *
 * @module follow-me
 * @license GPL-3.0-only
 */

import { useGcsLocationStore, type GcsPosition } from "@/stores/gcs-location-store";
import { useFollowMeStore } from "@/stores/follow-me-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { startHeartbeatTimer } from "@/lib/protocol/mavlink-adapter/heartbeat-timer";
import { sticksRouteToPilot } from "@/lib/input/pilot-stream";
import { isFresh } from "@/lib/telemetry/freshness";
import { notifySkill, useSkillRegistry } from "@/lib/skills/registry";
import type { DroneProtocol } from "@/lib/protocol/types/protocol";
import type { CommandResult } from "@/lib/protocol/types/core";
import type { FlightMode } from "@/lib/types";

const SEND_INTERVAL_MS = 250;        // 4 Hz
const GPS_TIMEOUT_MS = 5000;         // a GCS fix older than this is not a target
/** Age at which a new fix is asked for: a browser watch may stay silent while
 *  the device stands still. */
const FIX_REFRESH_MS = 2000;

/** The lowest height above home a session flies at, metres. */
export const FOLLOW_MIN_ALTITUDE_M = 10;

const refuse = (key: string) => ({ ok: false as const, reason: `skills.followDevice.refused.${key}` });

/**
 * Reported horizontal accuracy above which a browser fix is not a position
 * this may fly an aircraft to. A Wi-Fi or IP-fallback fix routinely reports
 * hundreds to thousands of metres while being fresh.
 */
const MAX_ACCURACY_M = 50;

/** Consecutive non-accepted repositions that end the session. */
const MAX_REFUSED_IN_A_ROW = 3;

/**
 * How long after the first accepted reposition the vehicle may take to report
 * the guided mode. The ack arrives before the next heartbeat shows the mode.
 */
const MODE_SETTLE_MS = 3000;

interface FollowSession {
  droneId: string;
  protocol: DroneProtocol;
  /** The mode a reposition puts this autopilot in. */
  followMode: FlightMode;
  /** Height above home the operator confirmed, metres. */
  altitudeM: number;
  startedAt: number;
  /** When the first reposition was accepted, or null before that. */
  acceptedAt: number | null;
  /** The vehicle has reported `followMode` since the first acceptance. */
  sawFollowMode: boolean;
  /** A reposition is awaiting its ack; the next one waits for it. */
  inFlight: boolean;
  refusedInARow: number;
  /** Timestamp of the last fix sent, so one fix is one reposition. */
  sentFixAt: number | null;
  /** A fresh fix has been asked for and not answered yet. */
  askingFix: boolean;
  /** The session started the location watch, so it also ends it. */
  ownsWatch: boolean;
  /** Stops the send timer, which keeps its rate while the page is hidden. */
  stopTimer: () => void;
}

let session: FollowSession | null = null;
let starting = false;

function endSession(reason: string | null): void {
  if (!session) return;
  session.stopTimer();
  if (session.ownsWatch) useGcsLocationStore.getState().stopWatching();
  session = null;
  useFollowMeStore.getState().deactivate();
  if (reason) notifySkill(`skills.followDevice.stopped.${reason}`, "warning");
}

/** Why the session must end now, or null to keep following. */
function endReason(s: FollowSession, now: number): string | null {
  const manager = useDroneManager.getState();
  const drone = manager.drones.get(s.droneId);
  if (!drone || drone.protocol !== s.protocol) return "disconnected";
  if (!s.protocol.isConnected) return "linkLost";
  if (manager.selectedDroneId !== s.droneId) return "otherDrone";

  if (sticksRouteToPilot(s.droneId)) return "pilotControl";

  const fc = useNodeRegistryStore.getState().getEntry(s.droneId)?.fc;
  if (fc?.armState === "disarmed") return "disarmed";
  if (!fc?.position || !isFresh(fc.position.timestamp, now) || fc.position.relativeAlt === undefined) {
    return "altitudeStale";
  }

  if (s.acceptedAt !== null) {
    if (fc.flightMode === s.followMode) {
      s.sawFollowMode = true;
    } else if (s.sawFollowMode) {
      return "modeChanged";
    } else if (now - s.acceptedAt > MODE_SETTLE_MS) {
      return "modeRefused";
    }
  }

  const { position: fix, permission } = useGcsLocationStore.getState();
  if (permission === "denied" || permission === "unavailable") return "locationOff";
  // Only a fix taken after the session started counts: a stored fix from an
  // earlier probe may be hours and kilometres away.
  const newest = fix && fix.timestamp >= s.startedAt ? fix.timestamp : s.startedAt;
  if (now - newest > GPS_TIMEOUT_MS) return "fixStale";
  return null;
}

function onReply(s: FollowSession, result: CommandResult): void {
  if (session !== s) return;
  s.inFlight = false;
  if (result.success) {
    if (s.acceptedAt === null) s.acceptedAt = Date.now();
    s.refusedInARow = 0;
    useFollowMeStore.getState().updateTimestamp();
    return;
  }
  s.refusedInARow += 1;
  // The target did not get through: the same fix may go out again.
  s.sentFixAt = null;
  if (s.refusedInARow >= MAX_REFUSED_IN_A_ROW) endSession("refused");
}

function sendReposition(s: FollowSession, lat: number, lon: number, alt: number): void {
  s.inFlight = true;
  let reply: Promise<CommandResult>;
  try {
    reply = s.protocol.guidedGoto(lat, lon, alt, { changeMode: s.acceptedAt === null });
  } catch (err) {
    reply = Promise.resolve({ success: false, resultCode: -1, message: String(err) });
  }
  reply.then(
    (result) => onReply(s, result),
    (err: unknown) => onReply(s, { success: false, resultCode: -1, message: String(err) }),
  );
}

function tick(s: FollowSession): void {
  const now = Date.now();
  const reason = endReason(s, now);
  if (reason) {
    endSession(reason);
    return;
  }
  const { position: fix, requestPermission } = useGcsLocationStore.getState();
  if (!s.askingFix && now - Math.max(fix?.timestamp ?? 0, s.startedAt) > FIX_REFRESH_MS) {
    s.askingFix = true;
    void requestPermission().finally(() => {
      s.askingFix = false;
    });
  }
  if (s.inFlight) return;
  if (!fix || fix.timestamp < s.startedAt) return; // waiting for a current fix

  const store = useFollowMeStore.getState();
  store.updateAccuracy(Number.isFinite(fix.accuracy) ? fix.accuracy : null);
  if (!accurate(fix)) {
    // An imprecise fix is not a flight target. Hold where the drone is rather
    // than leave it flying to the last target, and resume when it improves.
    if (!store.isPaused) {
      store.pause();
      if (s.acceptedAt !== null) {
        // endReason proved the position is present and fresh.
        const at = useNodeRegistryStore.getState().getEntry(s.droneId)!.fc.position!;
        sendReposition(s, at.lat, at.lon, s.altitudeM);
      }
    }
    return;
  }
  if (store.isPaused) store.resume();
  if (fix.timestamp === s.sentFixAt) return;
  s.sentFixAt = fix.timestamp;
  sendReposition(s, fix.lat, fix.lon, s.altitudeM);
}

/** Whether a fix is precise enough to fly an aircraft to. */
function accurate(fix: GcsPosition): boolean {
  return Number.isFinite(fix.accuracy) && fix.accuracy <= MAX_ACCURACY_M;
}

/** What a session would hold, or why none can start. */
export type FollowMeReadiness = { ok: true; altitudeM: number } | { ok: false; reason: string };

/**
 * Check, before the operator is asked to confirm, that `droneId` could follow
 * this device: its height is known, and a new location fix can be read and is
 * precise enough. Asks the browser for location access when it has none.
 */
export async function checkFollowMe(droneId: string): Promise<FollowMeReadiness> {
  if (session || starting) return refuse("running");
  const position = useNodeRegistryStore.getState().getEntry(droneId)?.fc.position;
  if (!position || !isFresh(position.timestamp, Date.now()) || position.relativeAlt === undefined) {
    return refuse("altitude");
  }
  const permission = await useGcsLocationStore.getState().requestPermission();
  if (permission === "denied") return refuse("permission");
  if (permission === "unavailable") return refuse("unavailable");
  const fix = useGcsLocationStore.getState().position;
  if (permission !== "granted" || !fix || Date.now() - fix.timestamp > GPS_TIMEOUT_MS) return refuse("noFix");
  if (!accurate(fix)) return refuse("accuracy");
  return { ok: true, altitudeM: Math.max(Math.round(position.relativeAlt), FOLLOW_MIN_ALTITUDE_M) };
}

/** Outcome of {@link startFollowMe}: a refusal names its reason for the operator. */
export type FollowMeStart = { ok: true } | { ok: false; reason: string };

/**
 * Start following the GCS with drone `droneId`.
 * @param droneId - drone-manager id of the drone to command
 * @param altitudeM - height above home to hold, metres; {@link checkFollowMe} proposes it
 * @returns a refusal with its reason when a session is running, the drone is
 *   not connected and armed, an extension's motion skill is steering it, or
 *   the GCS location cannot be read.
 */
export async function startFollowMe(droneId: string, altitudeM: number): Promise<FollowMeStart> {
  if (session || starting) return refuse("running");
  const drone = useDroneManager.getState().drones.get(droneId);
  if (!drone?.protocol.isConnected) return refuse("notConnected");
  if (useNodeRegistryStore.getState().getEntry(droneId)?.fc.armState !== "armed") {
    return refuse("notArmed");
  }
  // A motion skill and this follow both steer the drone; the operator stops
  // the skill first rather than having two senders fight.
  const registry = useSkillRegistry.getState();
  const motion = [...registry.skills.values()].find(
    (s) => s.motion === true && registry.getState(droneId, s.id).kind === "active",
  );
  if (motion) return refuse("motionSkill");

  starting = true;
  try {
    const startedAt = Date.now();
    const gcsStore = useGcsLocationStore.getState();
    if (gcsStore.permission !== "granted") {
      const perm = await gcsStore.requestPermission();
      if (perm !== "granted") {
        return refuse("permission");
      }
    }
    const ownsWatch = useGcsLocationStore.getState().watchId === null;
    gcsStore.startWatching();

    const protocol = drone.protocol;
    const s: FollowSession = {
      droneId,
      protocol,
      // PX4 answers a reposition by entering Hold, which reads as LOITER.
      followMode: protocol.getVehicleInfo()?.firmwareType === "px4" ? "LOITER" : "GUIDED",
      altitudeM: Math.max(altitudeM, FOLLOW_MIN_ALTITUDE_M),
      startedAt,
      acceptedAt: null,
      sawFollowMode: false,
      inFlight: false,
      refusedInARow: 0,
      sentFixAt: null,
      askingFix: false,
      ownsWatch,
      stopTimer: startHeartbeatTimer(() => tick(s), SEND_INTERVAL_MS),
    };
    session = s;
    useFollowMeStore.getState().activate(droneId, drone.name);
    return { ok: true };
  } catch {
    return refuse("noFix");
  } finally {
    starting = false;
  }
}

/** Stop follow-me. The operator's stop, so nothing is announced. */
export function stopFollowMe(): void {
  endSession(null);
}
