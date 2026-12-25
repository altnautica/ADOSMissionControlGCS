#!/usr/bin/env node
/**
 * How long the browser holds a video frame before showing it, per receiver
 * buffer floor: `jitterBufferDelay / jitterBufferEmittedCount` over one run of
 * each `jitterBufferTarget`, with the freezes and the decoded frame rate beside
 * it. The number the starting rung in
 * `src/lib/video/webrtc/jitter.ts` is chosen by.
 *
 *   node scripts/measure-jitter-buffer.mjs                      # a loopback stream in one page
 *   node scripts/measure-jitter-buffer.mjs --jitter 40          # the same, each frame delayed 0-40 ms
 *   node scripts/measure-jitter-buffer.mjs --whep http://<node>:8080/whep --key <pairing key>
 *
 * --whep plays a node's own stream, one session per floor in turn, so it
 * measures the radio, the media server and the encoder that fly. The loopback
 * has none of them and says only what the browser adds by itself.
 *
 *   --seconds N    length of each run (default 12, after a 3 s warm-up)
 *   --targets a,b  floors in ms, `none` for the browser's default
 *   --channel C    a browser channel, e.g. `chrome` (an H.264 stream needs one
 *                  when the bundled Chromium has no H.264 decoder)
 *
 * License: GPL-3.0-only.
 */

import { createServer } from "node:http";
import { parseArgs } from "node:util";

import { chromium } from "playwright";

const { values: args } = parseArgs({
  options: {
    whep: { type: "string" },
    key: { type: "string" },
    jitter: { type: "string", default: "0" },
    seconds: { type: "string", default: "12" },
    targets: { type: "string", default: "none,0,100" },
    channel: { type: "string" },
  },
});

const targets = args.targets.split(",").map((t) => (t === "none" ? null : Number(t)));

/** Runs in the page: one session at `target`, measured for `seconds`. */
async function measure({ whep, key, jitterMs, seconds, target }) {
  const WARM_UP_MS = 3000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const gathered = (pc) =>
    new Promise((resolve) => {
      if (pc.iceGatheringState === "complete") resolve();
      else pc.addEventListener("icegatheringstatechange", () => pc.iceGatheringState === "complete" && resolve());
      setTimeout(resolve, 2000);
    });

  const receiver = new RTCPeerConnection();
  receiver.addTransceiver("video", { direction: "recvonly" });
  const video = document.createElement("video");
  Object.assign(video, { muted: true, autoplay: true, playsInline: true });
  document.body.append(video);
  receiver.ontrack = (e) => {
    video.srcObject = new MediaStream([e.track]);
  };
  await receiver.setLocalDescription(await receiver.createOffer());
  await gathered(receiver);

  let stop;
  if (whep) {
    const headers = key ? { "X-ADOS-Key": key } : {};
    const res = await fetch(whep, {
      method: "POST",
      headers: { "Content-Type": "application/sdp", ...headers },
      body: receiver.localDescription.sdp,
    });
    if (!res.ok) throw new Error(`WHEP ${res.status}`);
    const session = new URL(res.headers.get("Location"), whep).toString();
    await receiver.setRemoteDescription({ type: "answer", sdp: await res.text() });
    stop = () => fetch(session, { method: "DELETE", headers });
  } else {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width: 1280, height: 720 });
    const g = canvas.getContext("2d");
    let n = 0;
    const paint = setInterval(() => {
      n += 1;
      g.fillStyle = `hsl(${(n * 3) % 360} 60% 40%)`;
      g.fillRect(0, 0, 1280, 720);
      g.fillStyle = "white";
      g.fillRect((n * 12) % 1280, 200, 160, 320);
    }, 1000 / 30);
    const sender = new RTCPeerConnection({ encodedInsertableStreams: jitterMs > 0 });
    const rtp = sender.addTrack(canvas.captureStream(30).getVideoTracks()[0]);
    if (jitterMs > 0) {
      // Each encoded frame leaves late by a random part of `jitterMs`, in order.
      const { readable, writable } = rtp.createEncodedStreams();
      void readable
        .pipeThrough(
          new TransformStream({
            async transform(frame, out) {
              await sleep(Math.random() * jitterMs);
              out.enqueue(frame);
            },
          }),
        )
        .pipeTo(writable);
    }
    await sender.setRemoteDescription(receiver.localDescription);
    await sender.setLocalDescription(await sender.createAnswer());
    await gathered(sender);
    await receiver.setRemoteDescription(sender.localDescription);
    stop = () => {
      clearInterval(paint);
      sender.close();
    };
  }
  if (target !== null) for (const r of receiver.getReceivers()) r.jitterBufferTarget = target;

  const counters = async () => {
    let found = null;
    (await receiver.getStats()).forEach((s) => {
      if (s.type === "inbound-rtp" && s.kind === "video") found = s;
    });
    return found;
  };
  await sleep(WARM_UP_MS);
  const a = await counters();
  await sleep(seconds * 1000);
  const b = await counters();
  await stop();
  receiver.close();
  video.remove();
  if (!a || !b || b.jitterBufferEmittedCount <= a.jitterBufferEmittedCount) throw new Error("no video arrived");
  return {
    holdMs: ((b.jitterBufferDelay - a.jitterBufferDelay) / (b.jitterBufferEmittedCount - a.jitterBufferEmittedCount)) * 1000,
    fps: (b.framesDecoded - a.framesDecoded) / seconds,
    freezes: (b.freezeCount ?? 0) - (a.freezeCount ?? 0),
    lost: b.packetsLost - a.packetsLost,
    rtpJitterMs: b.jitter * 1000,
  };
}

// The page needs an origin: WebRTC's encoded streams and the node's CORS rule
// both refuse `about:blank`.
const server = createServer((_req, res) => res.setHeader("Content-Type", "text/html").end("<!doctype html><body>"));
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({
  channel: args.channel,
  args: ["--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"],
});
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  console.log(`${browser.version()}, ${args.whep ? "WHEP" : `loopback, +0-${args.jitter} ms per frame`}, ${args.seconds} s per floor`);
  for (const target of targets) {
    const r = await page.evaluate(measure, {
      whep: args.whep ?? null,
      key: args.key ?? null,
      jitterMs: Number(args.jitter),
      seconds: Number(args.seconds),
      target,
    });
    console.log(
      `floor ${String(target ?? "none").padStart(4)} ms: held ${r.holdMs.toFixed(1)} ms, ${r.fps.toFixed(1)} fps, ` +
        `${r.freezes} freezes, ${r.lost} lost, RTP jitter ${r.rtpJitterMs.toFixed(1)} ms`,
    );
  }
} finally {
  await browser.close();
  server.close();
}
