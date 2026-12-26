/**
 * @module MetarRoute
 * @description Same-origin proxy for the aviationweather.gov METAR API. The
 * API sends no `Access-Control-Allow-Origin`, so the browser cannot read it
 * directly; the flight-record weather snapshot fetches through here.
 *
 * Only a station id is accepted, and the upstream host is fixed. The METAR
 * service limits callers by address, and every user of a deployment shares the
 * server's, so the route answers only its own pages and asks upstream once per
 * station per hold period.
 *
 * @license GPL-3.0-only
 */

import { NextRequest, NextResponse } from "next/server";
import { checkLocalOnlyRoute } from "@/lib/server/local-only-route";

export const runtime = "nodejs";

const METAR_UPSTREAM_URL = "https://aviationweather.gov/api/data/metar";
const UPSTREAM_TIMEOUT_MS = 8000;
/** ICAO location indicator (4 chars) or a 3-char US identifier. */
const STATION_ID = /^[A-Z0-9]{3,4}$/;
/** Stations report every 30-60 min. */
const REPORT_HOLD_MS = 10 * 60 * 1000;
/** A failing upstream is left alone this long before the next try. */
const FAILURE_HOLD_MS = 60 * 1000;
const MAX_HELD_STATIONS = 500;

interface MetarReply {
  status: 200 | 502;
  body: string;
}

interface HeldReply {
  reply: Promise<MetarReply>;
  /** Infinity while the lookup is open, so requests that arrive meanwhile share it. */
  expiresAt: number;
}

/** Replies by station, oldest first. */
const held = new Map<string, HeldReply>();

/** Ask the METAR service for one station. Never rejects. */
async function lookUp(station: string): Promise<MetarReply> {
  const failed = (error: string, message: string): MetarReply => ({
    status: 502,
    body: JSON.stringify({ error, message }),
  });
  try {
    const res = await fetch(`${METAR_UPSTREAM_URL}?ids=${station}&format=json&hours=2`, {
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return failed("upstream_error", `METAR service answered ${res.status}`);
    // An empty 204 (no report for the station) is an empty list.
    const text = await res.text();
    return { status: 200, body: text.trim() === "" ? "[]" : text };
  } catch (err) {
    return failed("fetch_failed", err instanceof Error ? err.message : String(err));
  }
}

function replyFor(station: string): Promise<MetarReply> {
  const known = held.get(station);
  if (known && Date.now() < known.expiresAt) return known.reply;

  const entry: HeldReply = { reply: lookUp(station), expiresAt: Infinity };
  void entry.reply.then(({ status }) => {
    entry.expiresAt = Date.now() + (status === 200 ? REPORT_HOLD_MS : FAILURE_HOLD_MS);
  });
  held.delete(station);
  held.set(station, entry);
  if (held.size > MAX_HELD_STATIONS) held.delete(held.keys().next().value!);
  return entry.reply;
}

/**
 * True for a request one of this deployment's own pages sent. Browsers mark it
 * with `Sec-Fetch-Site`, but only on HTTPS and localhost: a page opened over
 * plain HTTP on the local network sends no marker and passes the local gate.
 */
function isOwnPage(req: NextRequest): boolean {
  const site = req.headers.get("sec-fetch-site");
  return site === null ? checkLocalOnlyRoute(req) === null : site === "same-origin";
}

export async function GET(req: NextRequest) {
  if (!isOwnPage(req)) {
    return NextResponse.json(
      { error: "cross_origin", message: "Request did not come from this site" },
      { status: 403 },
    );
  }
  const ids = (req.nextUrl.searchParams.get("ids") ?? "").toUpperCase();
  if (!STATION_ID.test(ids)) {
    return NextResponse.json({ error: "bad_station", message: "ids must be one station id" }, { status: 400 });
  }
  const { status, body } = await replyFor(ids);
  return new NextResponse(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": status === 200 ? "private, max-age=600" : "no-store",
    },
  });
}
