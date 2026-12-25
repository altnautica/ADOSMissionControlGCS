import type { ChildProcess } from "child_process";

/** Delay before a server that exited is started again. */
export const SERVER_RESTART_DELAY_MS = 2000;

/** How long a stopping server gets before it is killed. */
const STOP_TIMEOUT_MS = 5000;

/**
 * Owns the embedded server's process. An exit during startup is left to the
 * caller; after {@link keepRunning} the server is started again each time it
 * exits, with no attempt cap, until {@link stop}.
 */
export class ServerSupervisor {
  private child: ChildProcess | null = null;
  private timer: NodeJS.Timeout | undefined;
  private keep = false;

  constructor(private readonly spawnChild: () => ChildProcess) {}

  start(): ChildProcess {
    const child = this.spawnChild();
    this.child = child;
    child.stdout?.on("data", (data: Buffer) => {
      console.log(`[server] ${data.toString().trim()}`);
    });
    child.stderr?.on("data", (data: Buffer) => {
      console.error(`[server] ${data.toString().trim()}`);
    });
    child.on("exit", (code) => {
      console.log(`[server] exited with code ${code}`);
      this.ended(child);
    });
    child.on("error", (err) => {
      console.error("[server]", err);
      // Without a pid the process never started, and no `exit` follows.
      if (child.pid === undefined) this.ended(child);
    });
    return child;
  }

  /** The server is up: from now on start it again whenever it exits. */
  keepRunning(): void {
    this.keep = true;
    if (!this.child) this.restartLater();
  }

  private ended(child: ChildProcess): void {
    if (this.child !== child) return;
    this.child = null;
    if (this.keep) this.restartLater();
  }

  private restartLater(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      try {
        this.start();
      } catch (err) {
        console.error("[server] did not start:", err);
        this.restartLater();
      }
    }, SERVER_RESTART_DELAY_MS);
  }

  /** End the server and start it no more. */
  async stop(): Promise<void> {
    this.keep = false;
    clearTimeout(this.timer);
    this.timer = undefined;
    const child = this.child;
    if (!child) return;
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, STOP_TIMEOUT_MS);
      child.once("exit", () => {
        clearTimeout(timeout);
        resolve();
      });
      child.kill("SIGTERM");
    });
  }
}
