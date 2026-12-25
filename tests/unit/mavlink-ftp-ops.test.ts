/**
 * MAVLink FTP write/list/remove op-session tests. Drives the real state machine
 * with a fake transport that captures sent frames + lets the test inject the
 * FC's ACK/NAK responses, so upload chunking, directory-list accumulation, and
 * remove all exercise the actual request/response logic.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  uploadFileViaFtp,
  listDirectoryViaFtp,
  removeFileViaFtp,
  handleFtpOpAck,
  type FtpContext,
} from "@/lib/protocol/mavlink-adapter/ftp-ops";
import { decodeFileTransferProtocol, FtpOpcode, FtpError } from "@/lib/protocol/messages";

const FTP_INNER_OFFSET = 3;

/** Build a FILE_TRANSFER_PROTOCOL frame payload (as the decoder expects). */
function makeFrame(fields: {
  seq?: number;
  session?: number;
  opcode: number;
  reqOpcode?: number;
  size?: number;
  data?: Uint8Array;
}) {
  const buf = new Uint8Array(FTP_INNER_OFFSET + 12 + 239);
  const dv = new DataView(buf.buffer);
  const base = FTP_INNER_OFFSET;
  dv.setUint16(base, fields.seq ?? 0, true);
  dv.setUint8(base + 2, fields.session ?? 0);
  dv.setUint8(base + 3, fields.opcode);
  dv.setUint8(base + 4, fields.size ?? (fields.data?.length ?? 0));
  dv.setUint8(base + 5, fields.reqOpcode ?? 0);
  if (fields.data) buf.set(fields.data.subarray(0, 239), base + 12);
  return { payload: dv } as unknown as Parameters<typeof handleFtpOpAck>[1];
}

/** A fake transport + context. `sent` records each frame; the test replies. */
function makeCtx() {
  const sent: Uint8Array[] = [];
  const ctx: FtpContext = {
    transport: {
      isConnected: true,
      send: (f: Uint8Array) => sent.push(f),
    } as unknown as FtpContext["transport"],
    targetSysId: 1,
    targetCompId: 1,
    sysId: 255,
    compId: 190,
    ftpDownload: null,
    ftpOp: null,
  };
  return { ctx, sent };
}

const PATH = "APM/scripts/x.lua";
const enc = new TextEncoder();

/** What a sent frame asks for. */
function request(frame: Uint8Array) {
  const m = decodeFileTransferProtocol(new DataView(frame.buffer, frame.byteOffset + 10, 254));
  return { opcode: m.opcode, seq: m.seq, offset: m.offset, text: new TextDecoder().decode(m.data.subarray(0, m.size)) };
}
const opcodes = (sent: Uint8Array[]) => sent.map((f) => request(f).opcode);

/** The vehicle's answer to the last request sent. */
function answer(ctx: FtpContext, sent: Uint8Array[], fields: { nak?: number; session?: number; data?: Uint8Array } = {}) {
  const { opcode, seq } = request(sent.at(-1)!);
  const { nak, session, data } = fields;
  handleFtpOpAck(ctx, makeFrame({
    opcode: nak === undefined ? FtpOpcode.Ack : FtpOpcode.Nak,
    reqOpcode: opcode, seq: seq + 1, session,
    data: nak === undefined ? data : new Uint8Array([nak]),
  }));
}

/** Answer CreateFile and every WriteFile, leaving the request after them unanswered. */
function acceptWrites(ctx: FtpContext, sent: Uint8Array[], session = 0) {
  while ([FtpOpcode.CreateFile, FtpOpcode.WriteFile].some((o) => o === request(sent.at(-1)!).opcode)) answer(ctx, sent, { session });
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("MAVLink FTP upload", () => {
  it("writes a part file, closes it, and only then gives it the script's name", async () => {
    const { ctx, sent } = makeCtx();
    const seen: Array<[number, number]> = [];
    const done = uploadFileViaFtp(ctx, PATH, new Uint8Array(500), (w, t) => seen.push([w, t]));
    acceptWrites(ctx, sent, 7);
    answer(ctx, sent, { session: 7 });
    answer(ctx, sent, { session: 7 });
    await done;

    const { CreateFile, WriteFile, TerminateSession, Rename } = FtpOpcode;
    expect(opcodes(sent)).toEqual([CreateFile, WriteFile, WriteFile, WriteFile, TerminateSession, Rename]);
    expect(request(sent[0]).text).toBe(`${PATH}.part`);
    expect(sent.slice(1, 4).map((f) => request(f).offset)).toEqual([0, 239, 478]);
    expect(request(sent.at(-1)!).text).toBe(`${PATH}.part\0${PATH}`);
    expect(seen).toEqual([[0, 500], [239, 500], [478, 500], [500, 500]]);
  });

  it("closes the file on a vehicle that numbers its session 0", () => {
    const { ctx, sent } = makeCtx();
    void uploadFileViaFtp(ctx, PATH, new Uint8Array(10));
    acceptWrites(ctx, sent, 0);
    expect(request(sent.at(-1)!).opcode).toBe(FtpOpcode.TerminateSession);
  });

  it("makes room first when the vehicle will not rename onto the old script", async () => {
    const { ctx, sent } = makeCtx();
    const done = uploadFileViaFtp(ctx, PATH, new Uint8Array(10));
    acceptWrites(ctx, sent);
    answer(ctx, sent);
    answer(ctx, sent, { nak: FtpError.FailErrno });
    expect(request(sent.at(-1)!)).toMatchObject({ opcode: FtpOpcode.RemoveFile, text: PATH });
    answer(ctx, sent);
    expect(request(sent.at(-1)!).opcode).toBe(FtpOpcode.Rename);
    answer(ctx, sent);
    await expect(done).resolves.toBeUndefined();
  });

  it("keeps going past a minute while the vehicle keeps answering", async () => {
    const { ctx, sent } = makeCtx();
    const done = uploadFileViaFtp(ctx, PATH, new Uint8Array(239 * 20));
    for (let i = 0; i < 23; i++) {
      await vi.advanceTimersByTimeAsync(8000);
      answer(ctx, sent);
    }
    await expect(done).resolves.toBeUndefined();
  });

  it("gives up after 10 s without an answer, and leaves the old script alone", async () => {
    const { ctx, sent } = makeCtx();
    const outcome = uploadFileViaFtp(ctx, PATH, new Uint8Array(500)).then(() => "done", (e: Error) => e.message);
    answer(ctx, sent);
    await vi.advanceTimersByTimeAsync(9900);
    expect(ctx.ftpOp).not.toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(await outcome).toMatch(/timed out/);
    // Closed, then the part file removed; nothing touched the script itself.
    expect(sent.slice(-2).map(request)).toMatchObject([
      { opcode: FtpOpcode.TerminateSession },
      { opcode: FtpOpcode.RemoveFile, text: `${PATH}.part` },
    ]);
    expect(sent.map((f) => request(f).text)).not.toContain(PATH);
  });
});

describe("MAVLink FTP list and remove", () => {
  it("accumulates entries across replies until the end of the folder", async () => {
    const { ctx, sent } = makeCtx();
    const list = listDirectoryViaFtp(ctx, "APM/scripts");
    answer(ctx, sent, { data: enc.encode("Frangefinder.lua\t1420\0Fhello.lua\t210\0") });
    expect(request(sent.at(-1)!).offset).toBe(2);
    answer(ctx, sent, { nak: FtpError.EndOfFile });
    expect(await list).toEqual([
      { name: "rangefinder.lua", size: 1420, isDir: false },
      { name: "hello.lua", size: 210, isDir: false },
    ]);
  });

  it("counts a repeated reply once, so no entry is doubled and none is skipped", async () => {
    const { ctx, sent } = makeCtx();
    const list = listDirectoryViaFtp(ctx, "APM/scripts");
    const { seq } = request(sent[0]);
    const page = () => makeFrame({ opcode: FtpOpcode.Ack, reqOpcode: FtpOpcode.ListDirectory, seq: seq + 1, data: enc.encode("Fa.lua\t1\0") });
    handleFtpOpAck(ctx, page());
    handleFtpOpAck(ctx, page());
    expect(request(sent.at(-1)!).offset).toBe(1);
    expect(sent).toHaveLength(2);
    // A late refusal of the first request does not end the listing either.
    handleFtpOpAck(ctx, makeFrame({ opcode: FtpOpcode.Nak, seq: seq + 1, data: new Uint8Array([FtpError.Fail]) }));
    answer(ctx, sent, { nak: FtpError.EndOfFile });
    expect(await list).toEqual([{ name: "a.lua", size: 1, isDir: false }]);
  });

  it("answers a folder asked for again while it is listed with the same listing", async () => {
    const { ctx, sent } = makeCtx();
    const first = listDirectoryViaFtp(ctx, "APM/scripts");
    const second = listDirectoryViaFtp(ctx, "APM/scripts");
    expect(sent).toHaveLength(1);
    answer(ctx, sent, { nak: FtpError.EndOfFile });
    await expect(Promise.all([first, second])).resolves.toEqual([[], []]);
  });

  it("removes a file, and never numbers the next op like the last one", async () => {
    const { ctx, sent } = makeCtx();
    const removed = removeFileViaFtp(ctx, PATH);
    answer(ctx, sent);
    await expect(removed).resolves.toBeUndefined();
    void listDirectoryViaFtp(ctx, "APM/scripts");
    expect(request(sent[1]).seq).not.toBe(request(sent[0]).seq);
  });

  it("reports why a file could not be removed", async () => {
    const { ctx, sent } = makeCtx();
    const removed = removeFileViaFtp(ctx, "APM/scripts/missing.lua");
    answer(ctx, sent, { nak: FtpError.FileNotFound });
    await expect(removed).rejects.toThrow(/FileNotFound/);
  });

  it("rejects a concurrent op", async () => {
    const { ctx } = makeCtx();
    void listDirectoryViaFtp(ctx, "APM/scripts");
    await expect(removeFileViaFtp(ctx, PATH)).rejects.toThrow(/already in progress/);
  });
});
