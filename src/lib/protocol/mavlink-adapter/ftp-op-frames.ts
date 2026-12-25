/**
 * MAVLink adapter: the state of one FTP write/list/remove op, the request
 * frames it sends and the directory reply it reads.
 *
 * @module protocol/mavlink-adapter/ftp-op-frames
 */

import { encodeFileTransferProtocol, FTP_MAX_DATA } from "../encoders";
import { FtpOpcode } from "../messages";
import type { FtpContext } from "./ftp";
import type { FtpDirEntry } from "../types/protocol";

export type FtpUploadProgress = (written: number, total: number) => void;

/** What the op is waiting to hear the answer to. */
export type FtpOpPhase =
  | "creating"
  | "writing"
  | "closing"
  | "renaming"
  | "replacing"
  | "listing"
  | "removing";

/** The upload half of an op. */
export interface FtpUploadState {
  /** Where the bytes go until the file is whole. */
  tempPath: string;
  payload: Uint8Array;
  writeOffset: number;
  onProgress?: FtpUploadProgress;
  /** True once the old file was removed to make room for the new one. */
  targetRemoved: boolean;
}

export interface FtpOpState {
  kind: "upload" | "list" | "remove";
  path: string;
  phase: FtpOpPhase;
  session: number;
  /** The sequence number the answer to the outstanding request carries. */
  seq: number;
  upload: FtpUploadState | null;
  entries: FtpDirEntry[];
  listOffset: number;
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  lastRequest: Uint8Array | null;
  /** Sends the outstanding request again. */
  resendTimer: ReturnType<typeof setTimeout> | null;
  /** Ends an op that is getting no answers. */
  stallTimer: ReturnType<typeof setTimeout> | null;
}

function requestFrame(ctx: FtpContext, st: FtpOpState, opcode: number, offset: number, data: Uint8Array): Uint8Array {
  return encodeFileTransferProtocol(
    ctx.targetSysId, ctx.targetCompId,
    st.session, opcode, st.seq, offset, data.length, data,
    ctx.sysId, ctx.compId,
  );
}

export function pathFrame(ctx: FtpContext, st: FtpOpState, opcode: number, path: string, offset = 0): Uint8Array {
  return requestFrame(ctx, st, opcode, offset, new TextEncoder().encode(path).subarray(0, FTP_MAX_DATA));
}

/** Rename carries both paths, the old one closed by a zero byte. */
export function renameData(from: string, to: string): Uint8Array {
  return new TextEncoder().encode(`${from}\0${to}`);
}

export function renameFrame(ctx: FtpContext, st: FtpOpState, from: string, to: string): Uint8Array {
  return requestFrame(ctx, st, FtpOpcode.Rename, 0, renameData(from, to));
}

export function writeFrame(ctx: FtpContext, st: FtpOpState, upload: FtpUploadState): Uint8Array {
  const chunk = upload.payload.subarray(upload.writeOffset, upload.writeOffset + FTP_MAX_DATA);
  return requestFrame(ctx, st, FtpOpcode.WriteFile, upload.writeOffset, chunk);
}

export function terminateFrame(ctx: FtpContext, st: FtpOpState): Uint8Array {
  return requestFrame(ctx, st, FtpOpcode.TerminateSession, 0, new Uint8Array(0));
}

/** Parse ListDirectory response bytes: null-terminated entries, each starting
 *  with a type char (F=file, D=dir, S=skip), files carry `\t<size>` after the
 *  name. Returns the kept entries and the server-side entry count of the reply
 *  (skip entries, `.` and `..` included), which is what the next offset adds. */
export function parseDirEntries(data: Uint8Array, count: number): { entries: FtpDirEntry[]; served: number } {
  const out: FtpDirEntry[] = [];
  let served = 0;
  let start = 0;
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (data[i] === 0) {
      if (i > start) {
        served++;
        const raw = decoder.decode(data.subarray(start, i));
        const type = raw[0];
        if (type === "F" || type === "D") {
          const rest = raw.slice(1);
          if (type === "F") {
            const tab = rest.indexOf("\t");
            const name = tab >= 0 ? rest.slice(0, tab) : rest;
            const size = tab >= 0 ? parseInt(rest.slice(tab + 1), 10) || 0 : 0;
            if (name && name !== "." && name !== "..") {
              out.push({ name, size, isDir: false });
            }
          } else {
            if (rest && rest !== "." && rest !== "..") {
              out.push({ name: rest, size: 0, isDir: true });
            }
          }
        }
        // type 'S' (skip) and anything else are not listed.
      }
      start = i + 1;
    }
  }
  return { entries: out, served };
}
