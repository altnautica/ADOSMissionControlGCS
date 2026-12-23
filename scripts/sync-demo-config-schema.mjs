#!/usr/bin/env node
/**
 * Copies the agent's config schema into the demo, so the demo's settings pages
 * read the same ranges, choices, secrets and restart marks a real node serves.
 *
 *   node scripts/sync-demo-config-schema.mjs [path to agent-config.schema.json]
 *
 * Without a path it reads the agent checkout beside this one.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = process.argv[2] ?? join(root, "../ADOSDroneAgent/schemas/agent-config.schema.json");
const target = join(root, "src/mock/agent/config-schema.json");

const schema = JSON.parse(readFileSync(source, "utf8"));
writeFileSync(target, `${JSON.stringify(schema)}\n`);
console.log(`${target}: ${Object.keys(schema.properties ?? {}).length} sections`);
