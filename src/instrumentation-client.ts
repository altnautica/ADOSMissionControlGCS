/**
 * Runs once before the app hydrates. Zod's object parser probes for a JIT with
 * `Function("")`; the page policy forbids it, so the probe is reported as a
 * policy violation on every load. Schemas are parsed without generated code.
 *
 * @license GPL-3.0-only
 */
import { config } from "zod/v4/core";

config({ jitless: true });
