/**
 * MAVLink adapter: FILE_TRANSFER_PROTOCOL write/list/remove ops.
 *
 * The read half (burst download) lives in `ftp.ts`; this module adds the
 * deliberate, operator-initiated operations (upload a file, list a directory,
 * remove a file) as a separate, simpler op-session so the burst-read state
 * machine is never entangled. Each op is a plain request/response sequence:
 *
 *   - upload:  CreateFile(temp) -> WriteFile(chunk)* -> Terminate -> Rename(temp, path)
 *   - list:    ListDirectory(path, offset)* until a NAK EndOfFile
 *   - remove:  RemoveFile(path)
 *
 * An upload goes to a temporary name and takes the real one only when it is
 * whole, so a transfer that breaks off never leaves half a script where the
 * vehicle loads one. An op has no total time limit: it ends when the vehicle
 * stops answering.
 *
 * Like the read client, this runs ENTIRELY in the GCS over the adapter's
 * transport, so it works the same whether the FC is reached DIRECTLY
 * (WebSerial/TCP/UDP) or through the companion agent's transparent MAVLink
 * pipe (ws:8765): the agent forwards the FTP frames unmodified.
 *
 * @module protocol/mavlink-adapter-ftp-ops
 */

import { FTP_MAX_DATA } from "../encoders";
import { decodeFileTransferProtocol, FtpOpcode, FtpError, ftpErrorName, type FileTransferProtocolMsg } from "../messages";
import type { MAVLinkFrame } from "../mavlink-parser";
import type { FtpContext } from "./ftp";
import type { FtpDirEntry } from "../types/protocol";
import {
  parseDirEntries, pathFrame, renameData, renameFrame, terminateFrame, writeFrame,
  type FtpOpPhase, type FtpOpState, type FtpUploadProgress, type FtpUploadState,
} from "./ftp-op-frames";

export type { FtpDirEntry, FtpContext, FtpOpState, FtpUploadProgress };

/** Silence before the outstanding request is sent again. */
const RESEND_MS = 3000;
/** Time without an answer to the outstanding request before the op fails. */
const NO_PROGRESS_MS = 10_000;
/**
 * Ends the temporary name. The scripting engine loads files by their `.lua`
 * ending, so the part file must not have it.
 */
const TEMP_SUFFIX = ".part";

function clearTimers(st: FtpOpState): void {
  clearTimeout(st.resendTimer ?? undefined);
  clearTimeout(st.stallTimer ?? undefined);
}

function armResend(ctx: FtpContext, st: FtpOpState): void {
  clearTimeout(st.resendTimer ?? undefined);
  st.resendTimer = setTimeout(() => {
    if (ctx.ftpOp !== st) return;
    if (st.lastRequest && ctx.transport?.isConnected) ctx.transport.send(st.lastRequest);
    armResend(ctx, st);
  }, RESEND_MS);
}

function advanceSeq(ctx: FtpContext, st: FtpOpState): void {
  st.seq = (st.seq + 1) & 0xffff;
  ctx.ftpOpSeq = st.seq;
}

/** Send the next request of the op and give the vehicle a fresh spell to answer it. */
function sendRequest(ctx: FtpContext, st: FtpOpState, phase: FtpOpPhase, frame: Uint8Array): void {
  st.phase = phase;
  st.lastRequest = frame;
  advanceSeq(ctx, st);
  ctx.transport?.send(frame);
  armResend(ctx, st);
  clearTimeout(st.stallTimer ?? undefined);
  st.stallTimer = setTimeout(() => {
    if (ctx.ftpOp === st) failOp(ctx, st, new Error(`FTP ${st.kind} timed out on ${st.path}`));
  }, NO_PROGRESS_MS);
}

function finishOp(ctx: FtpContext, st: FtpOpState, result: unknown): void {
  clearTimers(st);
  ctx.ftpOp = null;
  st.resolve(result);
}

/** End the op with `err`, asking the vehicle to close and drop a part file it holds. */
function failOp(ctx: FtpContext, st: FtpOpState, err: Error): void {
  clearTimers(st);
  ctx.ftpOp = null;
  if (st.upload && !st.upload.targetRemoved && st.phase !== "creating" && ctx.transport?.isConnected) {
    // Nothing waits for these: the vehicle works through its requests in order.
    if (st.phase === "writing" || st.phase === "closing") {
      ctx.transport.send(terminateFrame(ctx, st));
      advanceSeq(ctx, st);
    }
    ctx.transport.send(pathFrame(ctx, st, FtpOpcode.RemoveFile, st.upload.tempPath));
    advanceSeq(ctx, st);
  }
  st.reject(err);
}

// ── public ops ────────────────────────────────────────────────

/** Start an op; its promise settles with the op's result. */
function startOp<T>(
  ctx: FtpContext,
  kind: FtpOpState["kind"],
  path: string,
  phase: FtpOpPhase,
  upload: FtpUploadState | null,
  opcode: number,
): Promise<T> {
  if (!ctx.transport?.isConnected) throw new Error("Not connected");
  if (ctx.ftpDownload || ctx.ftpOp) throw new Error("An FTP operation is already in progress");
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  const st: FtpOpState = {
    kind, path, phase, upload,
    session: 0, seq: ctx.ftpOpSeq ?? 1, entries: [], listOffset: 0,
    resolve: resolve as (v: unknown) => void, reject,
    lastRequest: null, resendTimer: null, stallTimer: null,
  };
  ctx.ftpOp = st;
  sendRequest(ctx, st, phase, pathFrame(ctx, st, opcode, upload?.tempPath ?? path));
  return promise;
}

/** Upload `bytes` to `path` on the FC (create/overwrite). */
export async function uploadFileViaFtp(
  ctx: FtpContext,
  path: string,
  bytes: Uint8Array,
  onProgress?: FtpUploadProgress,
): Promise<void> {
  const tempPath = path + TEMP_SUFFIX;
  // The vehicle needs room for the zero byte that closes the second path.
  if (renameData(tempPath, path).length >= FTP_MAX_DATA) throw new Error(`The path ${path} is too long to upload to`);
  const upload = { tempPath, payload: bytes, writeOffset: 0, onProgress, targetRemoved: false };
  return startOp<void>(ctx, "upload", path, "creating", upload, FtpOpcode.CreateFile);
}

/** Listings on the way, so a page opened twice in a row waits for one instead of being refused. */
const listings = new WeakMap<FtpOpState, Promise<FtpDirEntry[]>>();

/** List the directory `path` on the FC. Asked again while it is being listed, the answer is the same one. */
export async function listDirectoryViaFtp(ctx: FtpContext, path: string): Promise<FtpDirEntry[]> {
  const running = ctx.ftpOp?.path === path && listings.get(ctx.ftpOp);
  if (running) return running;
  const promise = startOp<FtpDirEntry[]>(ctx, "list", path, "listing", null, FtpOpcode.ListDirectory);
  if (ctx.ftpOp) listings.set(ctx.ftpOp, promise);
  return promise;
}

/** Remove the file `path` on the FC. */
export async function removeFileViaFtp(ctx: FtpContext, path: string): Promise<void> {
  return startOp<void>(ctx, "remove", path, "removing", null, FtpOpcode.RemoveFile);
}

/** Abort any in-progress write/list/remove op (e.g. on disconnect). */
export function cancelFtpOp(ctx: FtpContext, reason: string): void {
  const st = ctx.ftpOp;
  if (!st) return;
  clearTimers(st);
  ctx.ftpOp = null;
  st.reject(new Error(reason));
}

// ── inbound ACK/NAK handler ──────────────────────────────────

/** Handle a FILE_TRANSFER_PROTOCOL ACK/NAK for the active write/list/remove op.
 *  No-op when no op is active or the frame is for a different session. */
export function handleFtpOpAck(ctx: FtpContext, frame: MAVLinkFrame): void {
  const st = ctx.ftpOp;
  if (!st) return;
  const m = decodeFileTransferProtocol(frame.payload);
  if (m.opcode !== FtpOpcode.Ack && m.opcode !== FtpOpcode.Nak) return;
  // A session is assigned during 'creating'; before that (and for the
  // session-less list/remove) accept any session, after that require a match.
  if (st.session !== 0 && m.session !== st.session) return;
  // An answer carries its request's seq + 1. A second answer to a request that
  // was sent twice, or that came over two links, would otherwise count as the
  // answer to the next one: a chunk or a page of the listing skipped.
  if (m.seq !== st.seq) return;

  const nak = m.opcode === FtpOpcode.Nak ? (m.size >= 1 ? m.data[0] : FtpError.Fail) : null;
  if (st.upload) onUploadAnswer(ctx, st, st.upload, m, nak);
  else if (st.kind === "list") onListAnswer(ctx, st, m, nak);
  else if (nak === null) finishOp(ctx, st, undefined);
  else failOp(ctx, st, nakError(st, nak));
}

function nakError(st: FtpOpState, code: number): Error {
  return new Error(`FTP ${st.kind} NAK (${ftpErrorName(code)}) on ${st.path}`);
}

function onListAnswer(ctx: FtpContext, st: FtpOpState, m: FileTransferProtocolMsg, nak: number | null): void {
  // EndOfFile is how a listing ends.
  if (nak !== null && nak !== FtpError.EndOfFile) return failOp(ctx, st, nakError(st, nak));
  // A zero-size ACK (or one carrying no complete entry) ends the listing on
  // some stacks; otherwise the walk ends only on the EOF NAK. A reply of
  // nothing but skip entries still advances the server offset and continues.
  const { entries, served } = nak === null ? parseDirEntries(m.data, Math.min(m.size, FTP_MAX_DATA)) : { entries: [], served: 0 };
  if (served === 0) return finishOp(ctx, st, st.entries);
  st.entries.push(...entries);
  st.listOffset += served;
  sendRequest(ctx, st, "listing", pathFrame(ctx, st, FtpOpcode.ListDirectory, st.path, st.listOffset));
}

function writeNext(ctx: FtpContext, st: FtpOpState, up: FtpUploadState): void {
  up.onProgress?.(up.writeOffset, up.payload.length);
  if (up.writeOffset < up.payload.length) sendRequest(ctx, st, "writing", writeFrame(ctx, st, up));
  else sendRequest(ctx, st, "closing", terminateFrame(ctx, st));
}

function onUploadAnswer(
  ctx: FtpContext,
  st: FtpOpState,
  up: FtpUploadState,
  m: FileTransferProtocolMsg,
  nak: number | null,
): void {
  const rename = () => sendRequest(ctx, st, "renaming", renameFrame(ctx, st, up.tempPath, st.path));
  switch (st.phase) {
    case "creating":
      if (nak !== null) break;
      st.session = m.session;
      return writeNext(ctx, st, up);
    case "writing":
      if (nak !== null) break;
      up.writeOffset = Math.min(up.writeOffset + FTP_MAX_DATA, up.payload.length);
      return writeNext(ctx, st, up);
    case "closing":
      // An invalid session is one that is already closed.
      if (nak !== null && nak !== FtpError.InvalidSession) break;
      return rename();
    case "renaming":
      if (nak === null) return finishOp(ctx, st, undefined);
      if (up.targetRemoved) {
        return failOp(ctx, st, new Error(`${nakError(st, nak).message}; the new file is on the vehicle as ${up.tempPath}`));
      }
      // Some file systems do not rename onto a file that exists.
      if (nak !== FtpError.Fail && nak !== FtpError.FailErrno && nak !== FtpError.FileExists) break;
      return sendRequest(ctx, st, "replacing", pathFrame(ctx, st, FtpOpcode.RemoveFile, st.path));
    case "replacing":
      if (nak !== null) break;
      up.targetRemoved = true;
      return rename();
  }
  failOp(ctx, st, nakError(st, nak ?? FtpError.Fail));
}
