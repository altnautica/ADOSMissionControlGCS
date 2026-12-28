/**
 * What a drone's video window may ask of the desktop app: to open the sealed
 * keys of paired nodes, and nothing else. Only the main window stores keys.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it, vi } from "vitest";

type Handler = (event: unknown, value: unknown) => string | null;
const h = vi.hoisted(() => ({ handlers: new Map<string, unknown>() }));

vi.mock("electron", () => ({
  BrowserWindow: class {},
  dialog: {},
  session: {},
  ipcMain: { handle: (channel: string, handler: unknown) => h.handlers.set(channel, handler) },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "keychain",
    encryptString: (key: string) => Buffer.from(`sealed:${key}`),
    decryptString: (sealed: Buffer) => sealed.toString().slice("sealed:".length),
  },
}));

import { fromMainFrame } from "../../../electron/ipc-guard";
import { setupLocalNodeKeys } from "../../../electron/local-node-keys";

const PORT = 4123;
const APP = `http://127.0.0.1:${PORT}`;
const VIDEO = `${APP}/popout/drone-0001`;
const SEALED = Buffer.from("sealed:node-key").toString("base64");

/** An IPC message from a window's top frame, or from a frame inside it. */
function message(url: string, from: "top" | "inner" = "top") {
  const top = { url, processId: 1, routingId: 1 };
  return {
    sender: { mainFrame: top, isDestroyed: () => false },
    senderFrame: from === "top" ? top : { url, processId: 1, routingId: 2 },
  } as unknown as Parameters<typeof fromMainFrame>[0];
}

const mainMessage = message(`${APP}/`);
const main = { isDestroyed: () => false, webContents: mainMessage.sender } as unknown as Electron.BrowserWindow;
setupLocalNodeKeys(main, PORT);
const encrypt = h.handlers.get("localNodes:encrypt") as Handler;
const decrypt = h.handlers.get("localNodes:decrypt") as Handler;

describe("the paired-node key bridge", () => {
  it("seals and opens keys for the main window", () => {
    expect(encrypt(mainMessage, "node-key")).toBe(SEALED);
    expect(decrypt(mainMessage, SEALED)).toBe("node-key");
  });

  it("opens a key for a video window, and seals none", () => {
    expect(decrypt(message(VIDEO), SEALED)).toBe("node-key");
    expect(() => encrypt(message(VIDEO), "node-key")).toThrow(/unauthorized/);
  });

  it.each([
    ["a frame inside the video window", message(VIDEO, "inner")],
    ["another page of the app in a second window", message(`${APP}/simulate`)],
    ["the blank popup", message("about:blank")],
    ["the same path on another port", message("http://127.0.0.1:9999/popout/drone-0001")],
    ["the same path on another host", message(`http://192.168.1.50:${PORT}/popout/drone-0001`)],
  ])("does neither for %s", (_name, event) => {
    expect(() => decrypt(event, SEALED)).toThrow(/unauthorized/);
    expect(() => encrypt(event, "node-key")).toThrow(/unauthorized/);
  });

  it("does not take a video window for the main one, which alone owns the raw sockets", () => {
    expect(fromMainFrame(message(VIDEO), main, PORT)).toBe(false);
  });
});
