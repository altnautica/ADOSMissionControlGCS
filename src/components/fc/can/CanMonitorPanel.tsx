"use client";

/**
 * @module CanMonitorPanel
 * @description Read-only CAN bus traffic monitor. Shows raw CAN frames
 * passing through the flight controller's CAN passthrough (MAVLink
 * CAN_FRAME message 386) for the selected drone; a drone switch ends the
 * capture. In demo mode it auto-enables and a synthetic
 * DroneCAN bus with 4 nodes (ESC, GPS, airspeed, power) is emitted from
 * `src/mock/mock-can-bus.ts`. Frames are labeled with friendly DroneCAN
 * hints from `src/lib/can/known-ids.ts`.
 * @license GPL-3.0-only
 */

import { useMemo, useEffect, useRef, useState, useCallback } from "react";
import { useTranslations } from "next-intl";
import { Activity, Power, Trash2, Cpu } from "lucide-react";
import { cn, isDemoMode } from "@/lib/utils";
import { useCanMonitorStore } from "@/stores/can-monitor-store";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import type { DroneProtocol } from "@/lib/protocol/types";
import { useClockTick } from "@/lib/agent/freshness";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { getCanIdHint } from "@/lib/can/known-ids";
// Type-only imports: the mock module itself is loaded lazily in the demo-gated
// effect below so it is never statically bundled into production builds.
import type { CanNodeSummary } from "@/mock/mock-can-bus";
import type * as MockCanBus from "@/mock/mock-can-bus";

/** Format a number as hex with the given digit width. */
function hex(n: number, digits: number): string {
  return n.toString(16).toUpperCase().padStart(digits, "0");
}

/** Format CAN data bytes as space-separated hex. */
function formatData(data: Uint8Array, len: number): string {
  const visible = Math.min(len, data.byteLength);
  const parts: string[] = [];
  for (let i = 0; i < visible; i++) {
    parts.push(hex(data[i], 2));
  }
  return parts.join(" ");
}

/** Source node ID from a 29-bit DroneCAN identifier (low 7 bits). */
function sourceNodeId(canId: number): number {
  return canId & 0x7f;
}

/** Refresh period for the FC-side forwarding request; ArduPilot times it out after 5 s. */
const CAN_FORWARD_REFRESH_MS = 2000;

export function CanMonitorPanel() {
  const tl = useTranslations("fcPanels.canMonitorPanel");
  // Subscribe to version so the UI re-renders on each frame
  const version = useCanMonitorStore((s) => s._version);
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const enabled = useCanMonitorStore((s) => droneId !== null && s.captureDroneId === droneId);
  const startCapture = useCanMonitorStore((s) => s.startCapture);
  const stopCapture = useCanMonitorStore((s) => s.stopCapture);
  const clear = useCanMonitorStore((s) => s.clear);
  const totalFrames = useCanMonitorStore((s) => s.totalFrames);
  const fps = useCanMonitorStore((s) => s.framesPerSecond);
  const lastTallyAt = useCanMonitorStore((s) => s._lastTallyAt);
  const sinceTally = useCanMonitorStore((s) => s._countSinceTally);
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const { toast } = useToast();
  const t = useTranslations("fcToasts.can");
  const [bus, setBus] = useState("1");
  const [starting, setStarting] = useState(false);
  // The protocol this panel holds CAN forwarding open on, so Stop, a drone
  // switch and unmount turn it off on the FC it was turned on at.
  const forwardingRef = useRef<DroneProtocol | null>(null);
  // The drone on screen, for an answer that arrives after a switch.
  const shownDroneRef = useRef<string | null>(null);

  // The rate is recomputed only when a frame arrives; once frames stop, the
  // last rate would stay on screen forever. Re-evaluate on the shared clock
  // and show 0 after two seconds without a tally. Until the first full second
  // is counted there is no rate to show.
  useClockTick();
  const silent = Date.now() - lastTallyAt > 2000;
  const counted = enabled && (silent || totalFrames > sinceTally);
  const liveFps = !counted ? "—" : silent ? 0 : fps;

  // ArduPilot emits CAN_FRAME only while a GCS has forwarding enabled on a
  // bus, so Start asks the FC for it and Capturing is shown only after the
  // FC acknowledged.
  const stopForwarding = useCallback(() => {
    const protocol = forwardingRef.current;
    forwardingRef.current = null;
    void protocol?.enableCanForward?.(0).catch(() => {});
  }, []);

  const toggleCapture = useCallback(async () => {
    if (droneId === null) return;
    if (enabled) {
      stopForwarding();
      stopCapture();
      return;
    }
    if (isDemoMode()) { startCapture(droneId); return; }
    const protocol = selectedProtocol;
    if (!protocol?.enableCanForward) {
      toast(t("forwardingUnavailable"), "error");
      return;
    }
    setStarting(true);
    try {
      const result = await protocol.enableCanForward(Number(bus));
      if (!result.success) {
        toast(t("forwardingRefused", { bus, message: result.message }), "error");
        return;
      }
      forwardingRef.current = protocol;
      if (shownDroneRef.current !== droneId) {
        stopForwarding();
        return;
      }
      startCapture(droneId);
    } catch {
      toast(t("forwardingRequestFailed"), "error");
    } finally {
      setStarting(false);
    }
  }, [droneId, enabled, bus, selectedProtocol, startCapture, stopCapture, stopForwarding, toast, t]);

  // ArduPilot drops forwarding once 5 s pass without a fresh
  // MAV_CMD_CAN_FORWARD from the client, so the request is repeated while
  // capturing. A refused refresh leaves the capture running; the frame rate
  // falling to 0 shows the loss.
  useEffect(() => {
    if (!enabled || isDemoMode()) return;
    const id = setInterval(() => {
      if (!forwardingRef.current || !selectedProtocol) return;
      forwardingRef.current = selectedProtocol;
      void selectedProtocol.enableCanForward?.(Number(bus)).catch(() => {});
    }, CAN_FORWARD_REFRESH_MS);
    return () => clearInterval(id);
  }, [enabled, bus, selectedProtocol]);

  // A capture belongs to the drone it was started on: leaving that drone, or
  // the page, ends it.
  useEffect(() => {
    shownDroneRef.current = droneId;
    return () => {
      shownDroneRef.current = null;
      if (droneId === null || useCanMonitorStore.getState().captureDroneId !== droneId) return;
      stopForwarding();
      stopCapture();
    };
  }, [droneId, stopForwarding, stopCapture]);

  const framesBuffer = useCanMonitorStore((s) => s.frames);
  const idCounts = useCanMonitorStore((s) => s.idCounts);

  // Auto-enable capture in demo mode so the synthetic DroneCAN bus is
  // visible without requiring the user to click "Start".
  useEffect(() => {
    if (isDemoMode() && !enabled && droneId !== null) {
      startCapture(droneId);
    }
  }, [droneId, enabled, startCapture]);

  // Poll node summaries from the mock CAN bus in demo mode. The mock module
  // is loaded dynamically (never statically imported into a production build)
  // and its reference is held in a ref until the effect tears down.
  const mockBusRef = useRef<typeof MockCanBus | null>(null);
  const [nodeSummaries, setNodeSummaries] = useState<CanNodeSummary[]>([]);
  useEffect(() => {
    if (!isDemoMode()) return;
    void import("@/mock/mock-can-bus").then((mod) => {
      mockBusRef.current = mod;
    });
    const id = setInterval(() => {
      if (!mockBusRef.current) return;
      setNodeSummaries(mockBusRef.current.mockCanBus.getNodeSummaries());
    }, 500);
    return () => clearInterval(id);
  }, []);

  // Get last 50 frames for display
  const recentFrames = useMemo(() => {
    return framesBuffer.last(50).reverse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [framesBuffer, version]);

  // Top 5 most active CAN IDs
  const topIds = useMemo(() => {
    const entries = Array.from(idCounts.entries());
    entries.sort((a, b) => b[1] - a[1]);
    return entries.slice(0, 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idCounts, version]);

  const demo = isDemoMode();
  const showNodes = demo && nodeSummaries.length > 0;
  const hasSide = showNodes || topIds.length > 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-text-primary">{tl("canBusMonitor")}</h2>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" icon={<Trash2 size={12} />} onClick={clear} disabled={!enabled || totalFrames === 0} title={tl("clearFrames")}>
            {tl("clear")}
          </Button>
          {!demo && (
            <div className="w-24">
              <Select
                compact
                value={bus}
                onChange={setBus}
                disabled={enabled || starting}
                options={["1", "2"].map((n) => ({ value: n, label: tl("busN", { n }) }))}
              />
            </div>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={<Power size={12} />}
            onClick={toggleCapture}
            disabled={starting}
            className={cn(enabled && "border-transparent! bg-status-success/20! text-status-success!")}
          >
            {tl(enabled ? "stop" : starting ? "starting" : "start")}
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="border border-border-default rounded-lg p-3 bg-bg-secondary">
          <div className="flex items-center gap-1.5 text-text-tertiary mb-1">
            <Activity size={11} />
            <span className="text-2xs uppercase tracking-wider font-medium">{tl("totalFrames")}</span>
          </div>
          <p className="text-lg font-mono font-semibold text-text-primary">{totalFrames.toLocaleString()}</p>
        </div>
        <div className="border border-border-default rounded-lg p-3 bg-bg-secondary">
          <div className="flex items-center gap-1.5 text-text-tertiary mb-1">
            <Activity size={11} />
            <span className="text-2xs uppercase tracking-wider font-medium">{tl("framesSec")}</span>
          </div>
          <p className="text-lg font-mono font-semibold text-text-primary">{liveFps}</p>
        </div>
        <div className="border border-border-default rounded-lg p-3 bg-bg-secondary">
          <div className="flex items-center gap-1.5 text-text-tertiary mb-1">
            <Activity size={11} />
            <span className="text-2xs uppercase tracking-wider font-medium">{tl("distinctIDs")}</span>
          </div>
          <p className="text-lg font-mono font-semibold text-text-primary">{idCounts.size}</p>
        </div>
      </div>

      <div className={cn("grid grid-cols-1 gap-3", hasSide && "@min-[900px]:grid-cols-[260px_minmax(0,1fr)]")}>
        {/* Nodes and top IDs: side by side above the table, stacked beside it */}
        {hasSide && <div className="grid content-start gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))]">
          {/* Detected nodes — demo mode shows the simulated bus topology */}
          {showNodes && (
            <div className="border border-border-default rounded-lg p-3 bg-bg-secondary">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary mb-2 flex items-center gap-1.5">
                <Cpu size={11} />
                {tl("detectedNodes")}
              </h3>
              <div className="space-y-2">
                {nodeSummaries.map((node) => (
                  <div
                    key={node.nodeId}
                    className="flex items-start justify-between gap-2 pb-2 border-b border-border-default last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-text-primary break-words">{node.name}</p>
                      <p className="text-2xs text-text-tertiary font-mono">
                        {tl("nodeLine", { id: node.nodeId, category: node.category })}
                      </p>
                    </div>
                    <span className="text-2xs font-mono text-accent-primary shrink-0">
                      {tl("fps", { count: node.framesPerSecond })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Top IDs */}
          {topIds.length > 0 && (
            <div className="border border-border-default rounded-lg p-3 bg-bg-secondary">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary mb-2">
                {tl("mostActiveIDs")}
              </h3>
              <div className="space-y-1">
                {topIds.map(([id, count]) => {
                  const hint = getCanIdHint(id);
                  return (
                    <div key={id} className="flex items-center justify-between gap-2 text-2xs font-mono">
                      <div className="min-w-0">
                        <div className="text-text-primary truncate">0x{hex(id, 8)}</div>
                        {hint && (
                          <div className="text-accent-primary truncate">{hint.label}</div>
                        )}
                      </div>
                      <span className="text-text-tertiary shrink-0">{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>}

        {/* Right column: Frames table */}
        <div className="min-w-0 border border-border-default rounded-lg bg-bg-secondary overflow-hidden">
          <div className="px-3 py-2 border-b border-border-default">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              {recentFrames.length > 0 ? tl("recentFramesCount", { count: recentFrames.length }) : tl("recentFrames")}
            </h3>
          </div>
          {!enabled ? (
            <div className="text-center px-4 py-12">
              <p className="text-xs text-text-tertiary">{tl("clickStartToBeginCapturing")}</p>
            </div>
          ) : recentFrames.length === 0 ? (
            <div className="text-center px-4 py-12">
              <p className="text-xs text-text-tertiary">{tl("waitingForCANFrames")}</p>
              <p className="text-2xs text-text-tertiary mt-1">
                {tl("needsDriver")}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[480px]">
              <table className="w-full whitespace-nowrap text-xs">
                <thead className="sticky top-0 bg-bg-secondary">
                  <tr className="border-b border-border-default text-text-tertiary">
                    <th className="text-left py-1.5 px-3 font-medium">{tl("time")}</th>
                    <th className="text-left py-1.5 pr-3 font-medium">{tl("bus")}</th>
                    <th className="text-left py-1.5 pr-3 font-medium">{tl("node")}</th>
                    <th className="text-left py-1.5 pr-3 font-medium">{tl("canId")}</th>
                    <th className="text-left py-1.5 pr-3 font-medium">{tl("label")}</th>
                    <th className="text-left py-1.5 pr-3 font-medium">{tl("length")}</th>
                    <th className="text-left py-1.5 pr-3 font-medium">{tl("data")}</th>
                  </tr>
                </thead>
                <tbody>
                  {recentFrames.map((frame, i) => {
                    const time = new Date(frame.timestamp).toLocaleTimeString("en-IN", {
                      hour12: false,
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    });
                    const ms = String(frame.timestamp % 1000).padStart(3, "0");
                    const hint = getCanIdHint(frame.id);
                    const node = sourceNodeId(frame.id);
                    return (
                      <tr key={`${frame.timestamp}-${i}`} className="border-b border-border-default last:border-b-0 hover:bg-bg-primary/40">
                        <td className="py-1 px-3 font-mono text-text-tertiary text-2xs">
                          {time}.{ms}
                        </td>
                        <td className="py-1 pr-3 font-mono text-text-secondary">
                          {frame.bus}
                        </td>
                        <td className="py-1 pr-3 font-mono text-text-secondary">
                          {node}
                        </td>
                        <td className="py-1 pr-3 font-mono text-accent-primary">
                          0x{hex(frame.id, 8)}
                        </td>
                        <td className="py-1 pr-3 text-text-primary">
                          {hint ? hint.label : <span className="text-text-tertiary">—</span>}
                        </td>
                        <td className="py-1 pr-3 font-mono text-text-secondary">
                          {frame.len}
                        </td>
                        <td className="py-1 pr-3 font-mono text-text-secondary">
                          {formatData(frame.data, frame.len)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
