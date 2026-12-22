// @vitest-environment node
/**
 * Cesium's KTX2 transcoder fetches its WebAssembly module from an inline
 * `data:` URL; the page policy must let that fetch through or the 3D view
 * logs CSP errors and the textures it backs never decode. The production
 * policy must not allow `eval` in scripts.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";

async function directive(name: string): Promise<string[]> {
  const rules = (await nextConfig.headers?.()) ?? [];
  const csp = rules
    .flatMap((r) => r.headers)
    .find((h) => h.key === "Content-Security-Policy")?.value;
  expect(csp).toBeDefined();
  const found = csp!.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `));
  return found ? found.split(/\s+/).slice(1) : [];
}

describe("content security policy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("lets connect-src read inline data: URLs", async () => {
    expect(await directive("connect-src")).toContain("data:");
  });

  it("allows no eval in production scripts", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const scriptSrc = await directive("script-src");
    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    // Cesium's WebAssembly decoders still compile.
    expect(scriptSrc).toContain("'wasm-unsafe-eval'");
  });

  it("names the configured analytics origin and no other host", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_ANALYTICS_SCRIPT_URL", "https://stats.example.com/js/script.js");
    expect(await directive("script-src")).toContain("https://stats.example.com");
    vi.stubEnv("NEXT_PUBLIC_ANALYTICS_SCRIPT_URL", "");
    expect((await directive("script-src")).filter((v) => v.startsWith("http"))).toEqual([]);
  });

  it("keeps eval only for the development server", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await directive("script-src")).toContain("'unsafe-eval'");
  });
});
