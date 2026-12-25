import { createServer } from "net";

/**
 * The port the embedded server listens on. Browser storage belongs to the
 * page's origin, port included, and holds the operator's nodes, missions, logs
 * and signing keys, so the app never starts on any other port.
 */
export const APP_PORT = 4000;

/** Page title of the app, which tells another copy apart from other programs. */
const APP_TITLE = "ADOS Mission Control";

/** How long the program on the port may take to show whether it is this app. */
const IDENTIFY_TIMEOUT_MS = 3000;

/** Why the port cannot be used: another copy of this app, another program, or
 *  the operating system refusing it. */
export type PortConflict = "this-app" | "other-program" | "denied";

/** Whether the server on `port` serves this app. */
async function servesThisApp(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, {
      redirect: "manual",
      signal: AbortSignal.timeout(IDENTIFY_TIMEOUT_MS),
    });
    return (await res.text()).includes(APP_TITLE);
  } catch {
    return false;
  }
}

/** What stands in the way of listening on `port`, or null when it is free. */
export async function probePort(port: number): Promise<PortConflict | null> {
  const code = await new Promise<string | null>((resolve, reject) => {
    const srv = createServer();
    srv.once("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE" || err.code === "EACCES") resolve(err.code);
      else reject(err);
    });
    srv.listen(port, "127.0.0.1", () => srv.close(() => resolve(null)));
  });
  if (code === null) return null;
  if (code === "EACCES") return "denied";
  return (await servesThisApp(port)) ? "this-app" : "other-program";
}

/**
 * Wait until `port` is free, asking the operator each time it is not.
 * `askRetry` resolves true to look again and false to give up. Returns whether
 * the port is free.
 */
export async function claimPort(
  port: number,
  askRetry: (conflict: PortConflict) => Promise<boolean>,
): Promise<boolean> {
  for (;;) {
    const conflict = await probePort(port);
    if (!conflict) return true;
    if (!(await askRetry(conflict))) return false;
  }
}
