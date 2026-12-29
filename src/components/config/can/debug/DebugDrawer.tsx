"use client";

/**
 * @module DebugDrawer
 * @description Right-side debug drawer for the DroneCAN flash page and the
 * CAN configuration page. Composes the state-machine ribbon, frame log, byte
 * counter, RPC trace, node status timeline and bus health gauges. The page
 * holds the open state and the button that opens it.
 *
 * Behavior:
 *  - mode="flash"  → state ribbon always rendered.
 *  - mode="config" → state ribbon hidden unless an OTA is mid-flight (state
 *                    not IDLE).
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ChevronRight, Activity } from "lucide-react";
import { useClockTick } from "@/lib/agent/freshness";
import { useDroneCanFlashStore, useDroneCanBusStore } from "@/stores/dronecan";
import { StateMachineRibbon } from "./StateMachineRibbon";
import { FrameLogPanel } from "./FrameLogPanel";
import { FlashByteCounter } from "./FlashByteCounter";
import { RpcTraceTable } from "./RpcTraceTable";
import { NodeStatusTimeline } from "./NodeStatusTimeline";
import { BusHealthGauges } from "./BusHealthGauges";

export interface DebugDrawerProps {
  /**
   * Render mode. "flash" surfaces the ribbon at all times; "config" hides
   * the ribbon unless an OTA is in progress.
   */
  mode: "flash" | "config";
  open: boolean;
  onOpenChange: (next: boolean) => void;
}

const LIVE_WINDOW_MS = 2_000;

export function DebugDrawer({ mode, open, onOpenChange }: DebugDrawerProps) {
  const t = useTranslations("canConfig.debug");

  const flashState = useDroneCanFlashStore((s) => s.state);
  const lastFrameAt = useDroneCanBusStore((s) => s.lastFrameAt);
  // Re-evaluate the "live" indicator every second so it goes out when the
  // bus falls silent, not only when the store next changes.
  useClockTick();

  const otaActive = flashState !== "IDLE";
  const showRibbon = mode === "flash" || otaActive;
  const showByteCounter = otaActive;
  // "live" = a CAN frame arrived within the last LIVE_WINDOW_MS.
  const live = lastFrameAt !== null && Date.now() - lastFrameAt < LIVE_WINDOW_MS;

  if (!open) return null;

  return (
    <aside
      className="fixed right-0 top-0 bottom-0 z-30 w-[420px] max-w-[90vw] bg-bg-secondary border-l border-border-default flex flex-col shadow-2xl"
      data-testid="debug-drawer"
      data-mode={mode}
    >
      <header className="flex items-center justify-between px-3 py-2 border-b border-border-default">
        <div className="flex items-center gap-2">
          <Activity size={12} className="text-accent-primary" />
          <span className="text-ui font-medium text-text-primary">
            {t("title")}
          </span>
          {live && (
            <span
              className="flex items-center gap-1 text-2xs text-status-success"
              data-testid="debug-drawer-live"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-status-success animate-pulse" />
              {t("live")}
            </span>
          )}
        </div>
        <button
          onClick={() => onOpenChange(false)}
          className="flex items-center gap-1 px-2 py-1 text-2xs border border-border-default rounded hover:bg-bg-tertiary text-text-secondary"
          aria-label={t("collapse")}
          data-testid="debug-drawer-toggle-close"
        >
          <ChevronRight size={10} />
          {t("collapse")}
        </button>
      </header>

      <div className="flex-1 overflow-y-auto divide-y divide-border-default">
        {showRibbon && (
          <section className="px-2 py-2" data-testid="debug-drawer-ribbon">
            <StateMachineRibbon />
          </section>
        )}

        {showByteCounter && (
          <section data-testid="debug-drawer-byte-counter">
            <FlashByteCounter />
          </section>
        )}

        <section
          className="h-[360px] flex flex-col"
          data-testid="debug-drawer-frame-log"
        >
          <FrameLogPanel />
        </section>

        <section data-testid="debug-drawer-rpc-trace">
          <RpcTraceTable />
        </section>

        <section data-testid="debug-drawer-node-status-timeline">
          <NodeStatusTimeline />
        </section>

        <section data-testid="debug-drawer-bus-health-gauges">
          <BusHealthGauges />
        </section>
      </div>
    </aside>
  );
}
