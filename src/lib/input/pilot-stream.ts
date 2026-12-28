/**
 * @module input/pilot-stream
 * @description The operator's link to the drone's flight pilot: one
 * `WS /api/v1/pilot/stream` per selected agent-connected drone, in the shared
 * client's frames (`./pilot-wire`). A drone carried by a ground station is
 * flown through the station's stream, and every frame names it; while it
 * cannot be named with certainty no stream is open and every action answers
 * with the reason. It carries stick `input` frames at 50 Hz,
 * `release` when the sticks stop, flight `action`s and the stick-session
 * handover, and it receives the pilot's state. The pairing key never reaches
 * the URL.
 *
 * Every frame carries this tab's `sid`, so the pilot runs one link-loss timer
 * per tab across reconnects; `bye` precedes a deliberate close; the 1 Hz `hb`
 * is timed by a Worker (see pilot-hb). With no RC transmitter declared and
 * the drone armed, leaving the stream ends in the pilot's link-loss action
 * unless another surface holds the sticks, so a leave is warned first.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

import { WS_TICKET_PROTOCOL } from "@/lib/api/ground-station/ws-ticket";
import { mintWsTicket } from "@/lib/api/ground-station/ws-ticket-mint";
import type { RequestContext } from "@/lib/api/ground-station/request";
import { openReconnectingSocket } from "@/lib/net/reconnecting-socket";
import { noRcLeaveText } from "@/lib/cockpit/no-rc-text";
import { startPilotHeartbeat, type PilotHeartbeat } from "./pilot-hb";
import {
  PILOT_CLOSED,
  PILOT_STREAM_PATH,
  PILOT_STREAM_SCOPE,
  PilotClient,
  coalescingSender,
  readPilotLeaveState,
  type PilotActionName,
  type PilotActionOutcome,
  type PilotAxes,
  type PilotControlMode,
  type PilotLeaveState,
  type PilotSender,
} from "./pilot-wire";

/** Stick frame rate on the pilot stream. */
export const PILOT_INPUT_HZ = 50;
export const PILOT_INPUT_PERIOD_MS = 1000 / PILOT_INPUT_HZ;
/** A pad whose own timestamp has not advanced for this long stops streaming. */
export const PAD_STALE_MS = 150;
/** The server sends a keepalive once a second; a stream quiet for this long is
 *  dead, and what is still queued in it must not reach the pilot later. */
export const PILOT_LIVENESS_TIMEOUT_MS = 3000;
/** The `src` this surface names itself with. */
export const PILOT_SRC = "mc";

/**
 * This tab's side of the stream, once per page load and kept in memory only (a
 * duplicated tab or a reload is a new instance). Its ids outlive a reconnect,
 * so the pilot's link-loss timer for this tab runs on across it.
 */
const pilot = new PilotClient(PILOT_SRC);
/** This tab's stick session. */
export const PILOT_SESSION_ID = pilot.session;
/** This tab's surface instance id. */
export const PILOT_SID = pilot.sid;

interface PilotLinkState {
  /** Drone the open stream belongs to, or null. */
  droneId: string | null;
  connected: boolean;
  /** True while this surface is streaming sticks (not released). */
  streaming: boolean;
  /** Frames sent since the stream opened (tests and the controls screen read it). */
  framesSent: number;
  /** The drone's `control.mode` as the pilot last reported it. */
  controlMode: PilotControlMode | null;
  /** The drone this surface reaches through its agent (the bridge holds a
   * pilot stream for it, open or reconnecting), or null for a direct link. */
  agentFor: string | null;
  /** Why nothing may be sent to `agentFor` (a refusal code), or null. */
  blocked: string | null;
  /** Raw pilot state the stream pushed, handed to `onPilotState` subscribers. */
  set: (patch: Partial<Omit<PilotLinkState, "set">>) => void;
}

export const usePilotLinkStore = create<PilotLinkState>((set) => ({
  droneId: null,
  connected: false,
  streaming: false,
  framesSent: 0,
  controlMode: null,
  agentFor: null,
  blocked: null,
  set: (patch) => set(patch),
}));

const stateListeners = new Set<(droneId: string, data: unknown) => void>();

/** What a deliberate leave depends on, from the last pilot state. */
let leaveState: PilotLeaveState | null = null;
/** The open stream's heartbeat, told whether this tab holds the sticks. */
let heartbeat: PilotHeartbeat | null = null;

/** Whether this tab holds the pilot's stick session. */
export function holdsPilotSession(): boolean {
  return pilot.holds(leaveState?.holder ?? null);
}

/** The warning a deliberate leave of the pilot stream needs, or null: what the
 *  pilot's link-loss action will do once this tab stops talking. */
export function pilotLeaveWarning(): string | null {
  return leaveState && pilot.leaveEndsInLinkLoss(leaveState) ? noRcLeaveText(leaveState) : null;
}

/** Subscribe to pilot state frames received on the stream. */
export function onPilotState(fn: (droneId: string, data: unknown) => void): () => void {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}

/** Route this tab's frames to `sender`, counting what it takes. */
function attach(sender: PilotSender | null): void {
  pilot.attach(
    sender &&
      ((frame) => {
        const ok = sender(frame);
        const s = usePilotLinkStore.getState();
        if (ok) s.set({ framesSent: s.framesSent + 1 });
        return ok;
      }),
  );
}

/** Install a frame sender directly (tests, demo mode). */
export function setPilotSender(next: PilotSender | null, droneId: string | null = null): void {
  attach(next);
  usePilotLinkStore.getState().set({ droneId, connected: next !== null, streaming: false });
}

/** Whether a pilot stream is open for `droneId`. */
export function pilotStreamOpen(droneId: string | null | undefined): boolean {
  const s = usePilotLinkStore.getState();
  return !!droneId && s.connected && s.droneId === droneId && pilot.attached;
}

/**
 * Whether `droneId` is flown by its ADOS pilot from this surface: an open
 * pilot stream and `control.mode == ados`. Sticks and built-ins then go to the
 * pilot instead of the flight controller.
 */
export function sticksRouteToPilot(droneId: string | null | undefined): boolean {
  return pilotStreamOpen(droneId) && usePilotLinkStore.getState().controlMode === "ados";
}

/**
 * Whether the sticks may go to the flight controller as MANUAL_CONTROL for
 * `droneId`: on a direct link always; on an agent-connected drone only while
 * its pilot reports `control_mode == fc_manual` (in `ados` they go to the
 * pilot, in `elrs` the ground station's radio flies, and while the stream is
 * down nothing is known, so nothing is sent).
 */
export function sticksRouteToFc(droneId: string | null | undefined): boolean {
  const s = usePilotLinkStore.getState();
  if (!droneId || s.agentFor !== droneId) return true;
  return pilotStreamOpen(droneId) && s.controlMode === "fc_manual";
}

/** Why nothing may be sent to `droneId` (a refusal code), or null. */
export function pilotStreamBlock(droneId: string | null | undefined): string | null {
  const s = usePilotLinkStore.getState();
  return droneId && s.agentFor === droneId ? s.blocked : null;
}

/** Send one stick frame. `axes` already carry deadzone and mode mapping. */
export function sendPilotInput(axes: PilotAxes, buttons: number): boolean {
  const ok = pilot.input(axes, buttons);
  if (ok && !usePilotLinkStore.getState().streaming) {
    usePilotLinkStore.getState().set({ streaming: true });
  }
  return ok;
}

/** Stop the sticks: the pilot brakes to a hold. Sent once per stop. */
export function sendPilotRelease(): boolean {
  if (!usePilotLinkStore.getState().streaming) return false;
  usePilotLinkStore.getState().set({ streaming: false });
  return pilot.release();
}

/**
 * Send a flight action and wait for the pilot's `action_result` carrying the
 * same id. A refusal, a closed stream or no answer in time resolves
 * `ok: false` with the reason.
 */
export function requestPilotAction(
  name: PilotActionName,
  args?: Record<string, unknown>,
  timeoutMs?: number,
): Promise<PilotActionOutcome> {
  return pilot.action(name, args, timeoutMs);
}

/** One heartbeat: keeps the pilot's link-loss failsafe counting this surface. */
export function sendPilotHeartbeat(): boolean {
  return pilot.heartbeat();
}

/** This tab is leaving the stream on purpose. Best effort: false when no
 *  stream is open. */
export function sendPilotBye(): boolean {
  return pilot.bye();
}

/** Take the stick session from another surface. */
export function takePilotSession(): boolean {
  return pilot.take();
}

/** Route one server frame. Exported for tests and the demo pilot. */
export function handlePilotServerFrame(droneId: string, frame: unknown): void {
  if (pilot.answer(frame) || typeof frame !== "object" || frame === null) return;
  const f = frame as Record<string, unknown>;
  if (f.kind !== "pilot") return;
  if (typeof f.data === "object" && f.data !== null) {
    const data = f.data as Record<string, unknown>;
    const mode = data.control_mode;
    if (
      (mode === "ados" || mode === "fc_manual" || mode === "elrs") &&
      usePilotLinkStore.getState().controlMode !== mode
    ) {
      usePilotLinkStore.getState().set({ controlMode: mode });
    }
    leaveState = readPilotLeaveState(data);
    heartbeat?.setHolder(holdsPilotSession());
  }
  for (const fn of stateListeners) fn(droneId, f.data);
}

export interface PilotStreamConnection {
  close: () => void;
}

/** Open the pilot stream for one drone. Closing releases the sticks and
 *  says `bye` first. `deviceId` names the drone on a ground station's stream;
 *  with `blocked` nothing is opened, and the reason answers every action. */
export function connectPilotStream(opts: {
  droneId: string;
  agentUrl: string;
  apiKey: string | null;
  deviceId?: string | null;
  blocked?: string | null;
}): PilotStreamConnection {
  const { droneId, agentUrl, apiKey, deviceId = null, blocked = null } = opts;
  if (typeof window === "undefined" || !agentUrl) return { close: () => {} };
  pilot.target = deviceId;
  pilot.blocked = blocked;
  if (blocked !== null) {
    usePilotLinkStore.getState().set({ agentFor: droneId, controlMode: null, blocked });
    return {
      close: () => {
        pilot.blocked = null;
        usePilotLinkStore.getState().set({ agentFor: null, blocked: null });
      },
    };
  }
  const ctx: RequestContext = { baseUrl: agentUrl, apiKey };
  const url = agentUrl.replace(/^http/, "ws") + PILOT_STREAM_PATH;
  let socket: WebSocket | null = null;
  // While not streaming sticks, a 1 Hz heartbeat keeps the pilot's link-loss
  // failsafe from counting this surface as gone. The Worker times it; see
  // pilot-hb for the send path and the session holder's liveness gate.
  heartbeat?.stop();
  const hb = startPilotHeartbeat(() => {
    if (!usePilotLinkStore.getState().streaming) sendPilotHeartbeat();
  });
  heartbeat = hb;
  hb.setHolder(holdsPilotSession());
  // The tab is going away (closed, reloaded, navigated off): release and say
  // `bye` while the socket is still open. Best effort: the page may be gone
  // before the frames leave.
  const onPageHide = () => {
    sendPilotRelease();
    sendPilotBye();
  };
  // Closing the tab with no RC while armed ends in the link-loss action:
  // the browser's own leave prompt asks first.
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    const text = pilotLeaveWarning();
    if (text === null) return;
    e.preventDefault();
    e.returnValue = text;
  };
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("beforeunload", onBeforeUnload);

  usePilotLinkStore.getState().set({ agentFor: droneId, controlMode: null });
  const teardown = openReconnectingSocket<WebSocket>({
    livenessTimeoutMs: PILOT_LIVENESS_TIMEOUT_MS,
    open: async (signal) => {
      const ticket = await mintWsTicket(ctx, PILOT_STREAM_SCOPE, signal);
      const ws = ticket ? new WebSocket(url, [WS_TICKET_PROTOCOL, ticket]) : new WebSocket(url);
      socket = ws;
      return ws;
    },
    onMessage: (data) => {
      let frame: unknown;
      try {
        frame = JSON.parse(String(data));
      } catch {
        return;
      }
      handlePilotServerFrame(droneId, frame);
    },
    onState: (state) => {
      const live = state === "connected";
      attach(live && socket ? coalescingSender(socket) : null);
      // A dropped stream forgets the control mode: until the pilot reports
      // it again, neither the pilot nor the FC route is taken.
      usePilotLinkStore.getState().set({
        droneId: live ? droneId : null,
        connected: live,
        ...(live ? {} : { streaming: false, controlMode: null }),
      });
      if (live) pilot.subscribe();
      if (!live) pilot.failPending(PILOT_CLOSED);
    },
  });

  return {
    close: () => {
      sendPilotRelease();
      sendPilotBye();
      attach(null);
      usePilotLinkStore.getState().set({
        droneId: null,
        connected: false,
        streaming: false,
        controlMode: null,
        agentFor: null,
      });
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
      hb.stop();
      if (heartbeat === hb) heartbeat = null;
      leaveState = null;
      pilot.target = null;
      pilot.failPending(PILOT_CLOSED);
      teardown();
      socket = null;
    },
  };
}
