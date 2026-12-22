/**
 * @module flight-lifecycle/analyze-worker
 * @description Web Worker that reads a finished flight's stored frames and
 * analyzes them off the main thread.
 *
 * Bundlers (webpack, turbopack, vite) inline this file as a worker chunk when
 * they see the `new Worker(new URL(...), { type: "module" })` form.
 *
 * @license GPL-3.0-only
 */

import { analyzeStoredFlight, type FlightAnalysisRequest, type FlightAnalysisResponse } from "./analyze";

self.onmessage = async (event: MessageEvent<FlightAnalysisRequest>) => {
  const post = (msg: FlightAnalysisResponse) => self.postMessage(msg);
  try {
    post({ type: "done", analysis: await analyzeStoredFlight(event.data) });
  } catch (err) {
    post({ type: "error", error: err instanceof Error ? err.message : String(err) });
  }
};
