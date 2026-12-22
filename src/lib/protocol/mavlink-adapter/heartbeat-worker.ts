/**
 * Web Worker that beats at a fixed interval (see heartbeat-timer for why it
 * runs off the main thread). The first message carries the interval; the main
 * thread terminates the worker to stop it.
 *
 * @module protocol/mavlink-adapter/heartbeat-worker
 * @license GPL-3.0-only
 */

const scope = self as unknown as {
  onmessage: ((e: { data: number }) => void) | null;
  postMessage: (msg: null) => void;
};

scope.onmessage = (e) => {
  setInterval(() => scope.postMessage(null), e.data);
};
