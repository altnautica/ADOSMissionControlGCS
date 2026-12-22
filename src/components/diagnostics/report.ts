/**
 * @module diagnostics/report
 * @description Everything the diagnostics page knows, as one JSON text to
 * attach to a report.
 * @license GPL-3.0-only
 */

import { useDiagnosticsStore } from "@/stores/diagnostics-store";

const dated = <T extends { timestamp: number }>(entry: T) => ({ ...entry, time: new Date(entry.timestamp).toISOString() });

export function diagnosticsReport(): string {
  const state = useDiagnosticsStore.getState();
  const messages = state.messageLog.toArray();

  // Counts per message type; the frames themselves would swamp the report.
  const byType: Record<string, { count: number; lastSeen: number }> = {};
  for (const { msgName, msgId, timestamp } of messages) {
    const seen = (byType[`${msgName} (${msgId})`] ??= { count: 0, lastSeen: 0 });
    seen.count++;
    seen.lastSeen = Math.max(seen.lastSeen, timestamp);
  }
  const errorCounts: Record<string, number> = {};
  for (const { type, errorCategory } of state.connectionLog) {
    if (type === "error" && errorCategory) errorCounts[errorCategory] = (errorCounts[errorCategory] ?? 0) + 1;
  }

  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    eventTimeline: state.eventTimeline.toArray().map(dated),
    messageLogSummary: { totalMessages: messages.length, byType },
    connectionLog: state.connectionLog.map(dated),
    errorCounts,
    calibrationHistory: state.calibrationHistory.map(dated),
    messageRates: [...state.messageRates.values()].map(({ msgId, msgName, hz }) => ({ msgId, msgName, hz: Math.round(hz * 10) / 10 })),
    performanceMetrics: state.performanceMetrics,
    commandQueueSnapshot: state.commandQueueSnapshot,
    ringBufferInfo: state.ringBufferInfo,
  }, null, 2);
}
