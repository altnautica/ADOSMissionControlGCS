/**
 * The app's hand-written stylesheets, joined in cascade order. Tests that
 * assert on a rule read this rather than one file, so a rule may move between
 * files without a test change.
 *
 * @license GPL-3.0-only
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Every local stylesheet `globals.css` imports, except the generated tokens, then its own rules. */
export function appCss(): string {
  const dir = join(process.cwd(), "src/app");
  const globals = readFileSync(join(dir, "globals.css"), "utf8");
  const imported = [...globals.matchAll(/@import "(\.\.\/styles\/[^"]+)"/g)]
    .map((m) => m[1])
    .filter((file) => !file.includes("generated"));
  if (imported.length === 0) throw new Error("globals.css imports no local stylesheet");
  return [...imported.map((file) => readFileSync(join(dir, file), "utf8")), globals].join("\n");
}
