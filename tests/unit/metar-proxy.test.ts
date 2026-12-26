// @vitest-environment node
/**
 * The METAR service sends no CORS header, so the browser reads it through the
 * same-origin `/api/metar` route, and a failing lookup logs one line, not one
 * per arm. The route answers only its own pages and holds each station's reply,
 * so the shared METAR service is not asked again for every request.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { NextRequest } from "next/server";

vi.mock("idb-keyval", () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock("@/lib/environment/nearest-airport", () => ({
  findNearestMetarStation: vi.fn(async () => ({
    airport: { icao: "VOBL", name: "Bengaluru", countryCode: "IN" },
    distanceKm: 12,
  })),
}));

import type { GET as MetarGet } from "@/app/api/metar/route";
import { getWeatherSnapshot, resetWeatherFailureLogForTest } from "@/lib/environment/weather-provider";

let fetchMock: Mock;
/** Imported per test: the route holds replies in module state. */
let GET: typeof MetarGet;

beforeEach(async () => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  resetWeatherFailureLogForTest();
  vi.resetModules();
  ({ GET } = await import("@/app/api/metar/route"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("weather snapshot fetch", () => {
  it("asks the same-origin route, never the METAR host", async () => {
    fetchMock.mockResolvedValue(new Response("[]", { status: 200 }));
    await getWeatherSnapshot(13, 77.6, Date.now());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/metar?ids=VOBL");
  });

  it("logs a failing lookup once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await getWeatherSnapshot(13, 77.6, Date.now())).toBeUndefined();
    expect(await getWeatherSnapshot(13, 77.6, Date.now())).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("/api/metar route", () => {
  it("fetches the station from the METAR service and returns its JSON", async () => {
    fetchMock.mockResolvedValue(new Response('[{"icaoId":"VOBL"}]', { status: 200 }));
    const res = await GET(new NextRequest("http://localhost/api/metar?ids=vobl"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ icaoId: "VOBL" }]);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://aviationweather.gov/api/data/metar?ids=VOBL&format=json&hours=2",
    );
  });

  it("answers an empty upstream body with an empty list", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    const res = await GET(new NextRequest("http://localhost/api/metar?ids=VOBL"));
    expect(await res.json()).toEqual([]);
  });

  it("refuses anything but one station id", async () => {
    const res = await GET(new NextRequest("http://localhost/api/metar?ids=VOBL,KJFK"));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports an upstream failure as 502", async () => {
    fetchMock.mockResolvedValue(new Response("nope", { status: 500 }));
    const res = await GET(new NextRequest("http://localhost/api/metar?ids=VOBL"));
    expect(res.status).toBe(502);
  });

  it("asks upstream once per station until the held report expires", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    fetchMock.mockImplementation(async () => new Response('[{"icaoId":"X"}]', { status: 200 }));
    const ask = (id: string) => GET(new NextRequest(`http://localhost/api/metar?ids=${id}`));

    await Promise.all([ask("VOBL"), ask("VOBL")]);
    vi.advanceTimersByTime(9 * 60_000);
    expect(await (await ask("VOBL")).json()).toEqual([{ icaoId: "X" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await ask("KJFK");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(2 * 60_000);
    await ask("VOBL");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("leaves a failing upstream alone for a minute, then tries again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    fetchMock.mockResolvedValueOnce(new Response("[]", { status: 200 }));
    const ask = () => GET(new NextRequest("http://localhost/api/metar?ids=VOBL"));

    expect((await ask()).status).toBe(502);
    expect((await ask()).status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(61_000);
    expect((await ask()).status).toBe(200);
  });

  it("drops the oldest station once it holds 500", async () => {
    fetchMock.mockImplementation(async () => new Response("[]", { status: 200 }));
    const ask = (id: string) => GET(new NextRequest(`http://localhost/api/metar?ids=${id}`));
    await ask("VOBL");
    for (let i = 0; i < 500; i++) await ask(`X${String(i).padStart(3, "0")}`);
    await ask("X499");
    expect(fetchMock).toHaveBeenCalledTimes(501);
    await ask("VOBL");
    expect(fetchMock).toHaveBeenCalledTimes(502);
  });

  it.each([
    ["a page of a public deployment", "https://gcs.example.com", "same-origin", 200],
    ["a script that sends no marker to a public deployment", "https://gcs.example.com", null, 403],
    ["another site's page", "https://gcs.example.com", "cross-site", 403],
    ["a plain-HTTP page on the local network", "http://192.168.1.50:4000", null, 200],
  ])("answers %s with the right status", async (_who, origin, site, status) => {
    if (origin.startsWith("https")) vi.stubEnv("ADOS_LOCAL_ROUTES", "off");
    fetchMock.mockResolvedValue(new Response("[]", { status: 200 }));
    const headers: Record<string, string> = site === null ? {} : { "sec-fetch-site": site };
    const res = await GET(new NextRequest(`${origin}/api/metar?ids=VOBL`, { headers }));
    expect(res.status).toBe(status);
    expect(fetchMock).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
  });
});
