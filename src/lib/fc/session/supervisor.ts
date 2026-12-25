/**
 * @module fc/session/supervisor
 * @description Keeps one session open to each flight controller this GCS
 * should reach, whatever link carries it: direct, behind an agent, or relayed
 * by a ground station. It is the one place that decides to dial, redial, stop
 * and give up. A link kind only names its links, dials one, and says what
 * counts as evidence that an open session must end (`link.ts`).
 *
 * Each vehicle is in one state:
 *
 *   idle      nothing to dial with now
 *   dialling  a dial is in flight
 *   waiting   the last dial failed, or the link dropped: next try is timed
 *   open      the drone manager holds its session
 *   refused   dialling this link again cannot help (its agent needs pairing)
 *   stopped   the operator disconnected it
 *
 * A session that dropped is dialled again with no cap (`redial.ts`); one that
 * went silent first has its socket replaced in place (`silent-link.ts`). An
 * operator's disconnect lasts until they open the node afresh or pair it
 * again: the next check, a changed address, leaving the node's page and the
 * agent's own link flapping all leave it down. A direct link has no node to
 * open, so one the operator let go is forgotten.
 * @license GPL-3.0-only
 */

import { sameEndpoint } from "@/lib/connection-meta";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useReconnectStore, type ReconnectRecord } from "@/stores/reconnect-store";
import { onSessionEvent, type SessionEvent } from "@/stores/session-events";
import { useSettingsStore } from "@/stores/settings-store";
import { directLink, logRedial } from "./direct-link";
import type { FcLink, FcLinkKind, OpenedLink } from "./link";
import { OperatorFocus } from "./operator-focus";
import { REDIAL_MS, redial } from "./redial";
import { redialSilentLink } from "./silent-link";

type LinkState = "idle" | "dialling" | "waiting" | "open" | "refused" | "stopped";

interface LinkRecord {
  /** Null for a direct link, which no store names. */
  kind: FcLinkKind | null;
  link: FcLink;
  state: LinkState;
  /** Dials since the link was last up. */
  attempts: number;
  /** Ends the dialling. */
  cancel: () => void;
  /** The pairing the operator disconnected it under. */
  stoppedWith: string | null;
}

/** What the operator is told about a direct link: it has no node row to say so. */
export interface DirectLinkNotice {
  type: "redialling" | "reconnected" | "needsOperator";
  id: string;
  name: string;
}

/** States in which another kind may take the vehicle over. */
const INACTIVE: Partial<Record<LinkState, true>> = { idle: true, refused: true, stopped: true };

export class FcSessionSupervisor {
  private readonly records = new Map<string, LinkRecord>();
  private readonly queued = new Set<FcLinkKind>();
  private readonly focus = new OperatorFocus();
  private running = false;

  constructor(
    private readonly kinds: readonly FcLinkKind[],
    private readonly notify: (notice: DirectLinkNotice) => void,
  ) {}

  /** Start supervising. The returned stop ends all dialling; open sessions
   * stay up, and the next start takes them over. */
  start(): () => void {
    this.running = true;
    const offs = [
      onSessionEvent((event) => this.onSession(event)),
      ...this.kinds.map((kind) => kind.subscribe(() => this.queue(kind))),
    ];
    const timer = setInterval(() => this.tick(), REDIAL_MS);
    this.kinds.forEach((kind) => this.queue(kind));
    return () => {
      this.running = false;
      clearInterval(timer);
      offs.forEach((off) => off());
      this.forgetAll();
    };
  }

  /** The operator lets `id` go. */
  release(id: string): void {
    const record = this.records.get(id);
    if (!record) return;
    if (record.kind === null) {
      this.drop(id);
      return;
    }
    record.cancel();
    record.state = "stopped";
    record.stoppedWith = record.link.pairKey;
    // Spends any focus the operator had given the node before this.
    this.focus.observe();
    this.focus.spend();
  }

  private onSession(event: SessionEvent): void {
    switch (event.type) {
      case "opened":
        return this.opened(event.drone);
      case "lost":
        return this.lost(event.drone);
      case "released":
        return this.release(event.id);
      case "cleared":
        return this.forgetAll();
    }
  }

  private opened(drone: ManagedDrone): void {
    drone.unsubscribers.push(redialSilentLink(drone.protocol));
    const reached = drone.connectionMeta;
    for (const [id, { state, link }] of this.records) {
      if (state === "open") continue;
      // The operator reached this vehicle themselves: dialling it as well
      // would land a second session for it.
      if (id === drone.id || (reached && link.direct && sameEndpoint(link.direct.endpoint, reached))) this.drop(id);
    }
  }

  private lost(drone: ManagedDrone): void {
    const record = this.records.get(drone.id);
    if (record) {
      if (record.link.want === "dial") this.dial(record, REDIAL_MS);
      else record.state = "idle";
      if (record.kind) this.queue(record.kind);
      return;
    }
    if (!useSettingsStore.getState().autoReconnect) return;
    const link = directLink(drone);
    if (!link) return;
    if (link === "operator") {
      this.notify({ type: "needsOperator", id: drone.id, name: drone.name });
      return;
    }
    this.dial(this.track(null, link, "idle"), REDIAL_MS);
    this.notify({ type: "redialling", id: link.id, name: drone.name });
  }

  private tick(): void {
    for (const kind of this.kinds) {
      kind.tick?.([...this.heldBy(kind).keys()]);
      this.queue(kind);
    }
  }

  /** Read `kind`'s links once the change being made has finished. Each kind has
   * a turn of its own, so one that throws stops nothing else. */
  private queue(kind: FcLinkKind): void {
    if (this.queued.has(kind)) return;
    this.queued.add(kind);
    queueMicrotask(() => {
      this.queued.delete(kind);
      if (this.running) this.reconcile(kind);
    });
  }

  private reconcile(kind: FcLinkKind): void {
    this.focus.observe();
    const links = kind.links(this.heldBy(kind));
    if (!links) return;
    for (const link of links) this.apply(kind, link);
    const named = new Set(links.map((link) => link.id));
    for (const [id, record] of [...this.records]) {
      if (record.kind !== kind || named.has(id) || record.state === "stopped") continue;
      if (record.state === "open") this.end(record);
      else this.drop(id);
    }
  }

  private apply(kind: FcLinkKind, link: FcLink): void {
    let record = this.records.get(link.id);
    // Another kind is on it. Its own turn ends that first when it must.
    if (record && record.kind !== kind && !INACTIVE[record.state]) return;
    const refocused = link.focused && this.focus.spend();

    if (!record || record.kind !== kind) {
      const attached = useDroneManager.getState().drones.has(link.id);
      if (!attached && link.want !== "dial") return;
      record = this.track(kind, link, attached ? "open" : "idle");
    }
    const changed = record.link.key !== link.key;
    record.link = link;

    if (record.state === "open") {
      if (link.want === "lose") useDroneManager.getState().loseDrone(link.id);
      else if (link.want === "end") this.end(record);
      return;
    }
    if (record.state === "stopped") {
      if (!refocused && record.stoppedWith === link.pairKey) return;
      record.state = "idle";
    }
    if (link.want !== "dial") {
      record.cancel();
      record.state = "idle";
    } else if (record.state === "idle" || changed) {
      this.dial(record);
    }
  }

  private track(kind: FcLinkKind | null, link: FcLink, state: LinkState): LinkRecord {
    const record: LinkRecord = { kind, link, state, attempts: 0, cancel: () => {}, stoppedWith: null };
    this.records.set(link.id, record);
    return record;
  }

  /** Dial until the link is up, now or `after` a wait. */
  private dial(record: LinkRecord, after = 0): void {
    record.cancel();
    record.attempts = 0;
    record.state = after > 0 ? "waiting" : "dialling";
    record.cancel = redial((cancelled) => this.attempt(record, cancelled), { after });
    this.publish();
  }

  /** One dial. True when there is no more to do for this link. */
  private async attempt(record: LinkRecord, cancelled: () => boolean): Promise<boolean> {
    record.state = "dialling";
    record.attempts++;
    const { id, direct } = record.link;
    if (direct) logRedial({ id, name: direct.name }, direct.endpoint, record.attempts);
    this.publish();

    let opened: OpenedLink | "refused" | null = null;
    try {
      opened = await record.link.dial(cancelled);
    } catch (err) {
      // An unplugged board fails like this every few seconds, by design.
      if (record.kind && !cancelled()) console.warn(`[fc-session] ${id}: dial failed:`, err);
    }
    if (cancelled()) {
      if (opened && opened !== "refused") {
        await opened.protocol.disconnect().catch(() => {});
        await opened.transport.disconnect().catch(() => {});
      }
      return true;
    }
    if (opened === "refused") {
      record.state = "refused";
      return true;
    }
    if (!opened) {
      record.state = "waiting";
      this.publish();
      return false;
    }
    this.attach(record, opened);
    return true;
  }

  private attach(record: LinkRecord, opened: OpenedLink): void {
    const { id, session } = record.link;
    record.state = "open";
    const { name, protocol, transport, vehicleInfo, meta } = opened;
    useDroneManager.getState().addDrone(id, name, protocol, transport, vehicleInfo, meta, session);
    if (record.kind !== null) return;
    // Known again from its session, should that drop.
    this.drop(id);
    this.notify({ type: "reconnected", id, name });
  }

  /** Close an open session on evidence that it must end. */
  private end({ kind, link }: LinkRecord): void {
    // Off the books first: this is no operator's disconnect.
    this.records.delete(link.id);
    useDroneManager.getState().disconnectDrone(link.id);
    kind?.ended?.(link.id);
    // Another kind may reach the vehicle now.
    this.kinds.forEach((other) => this.queue(other));
  }

  private drop(id: string): void {
    this.records.get(id)?.cancel();
    this.records.delete(id);
    this.publish();
  }

  private forgetAll(): void {
    for (const record of this.records.values()) record.cancel();
    this.records.clear();
    this.publish();
  }

  private heldBy(kind: FcLinkKind): Map<string, FcLink> {
    const held = new Map<string, FcLink>();
    for (const [id, record] of this.records) {
      if (record.kind === kind && record.state === "open") held.set(id, record.link);
    }
    return held;
  }

  /** The direct links being dialled, for the fleet list. */
  private publish(): void {
    const entries = new Map<string, ReconnectRecord>();
    for (const [id, { link, attempts }] of this.records) {
      if (link.direct) entries.set(id, { droneId: id, droneName: link.direct.name, attempts });
    }
    if (entries.size > 0 || useReconnectStore.getState().entries.size > 0) useReconnectStore.setState({ entries });
  }
}
