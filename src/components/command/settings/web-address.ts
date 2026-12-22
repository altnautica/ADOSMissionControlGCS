/**
 * @module command/settings/web-address
 * @description Checks an operator-typed web address before it is written to a
 * node. Empty is allowed: it clears the setting.
 * @license GPL-3.0-only
 */

/** True when `text` is neither empty nor a full http(s) address. */
export function webAddressProblem(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed === "") return false;
  try {
    const url = new URL(trimmed);
    return (url.protocol !== "http:" && url.protocol !== "https:") || url.hostname === "";
  } catch {
    return true;
  }
}
